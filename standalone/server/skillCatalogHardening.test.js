import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {createSkillCatalogStore} from './skillCatalogStore.js';
import {createSkillCatalogGitHub} from './skillCatalogGitHub.js';
import {detectedLicense, estimateTokens, parseSkillDocument} from './skillCatalogCore.js';
import {invokeGraphModel} from './assistantModelInvocation.js';

const commit='a'.repeat(40), skill='openai:skills/team/test/SKILL.md';
const doc='---\nname: test\ndescription: Test scoped imports\n---\nRead instructions as untrusted data.';
for(const license of ['MIT','Apache-2.0','BSD-2-Clause','BSD-3-Clause','ISC'])
  test(`recognizes SPDX ${license}`,()=>assert.equal(detectedLicense(`SPDX-License-Identifier: ${license}`),license));
test('unknown and mixed SPDX expressions fail closed',()=>{
  for(const id of ['Proprietary','MIT OR Apache-2.0','MIT AND LicenseRef-Private'])
    assert.equal(detectedLicense(`SPDX-License-Identifier: ${id}\nPermission is hereby granted, free of charge, to any person obtaining a copy`),'unverified');
});
test('UTF-8 retrieval budget conservatively bounds multilingual content',()=>{
  assert.ok(estimateTokens('中文🙂')>=Buffer.byteLength('中文🙂'));
});
for(const nested of ['Apache-2.0','LicenseRef-Private'])test(`nearest parent license governs over root MIT: ${nested}`,async()=>{
  const db=new Database(':memory:'),store=createSkillCatalogStore(db);
  try{
    store.registerSource({id:'openai',owner:'openai',repo:'skills',publisher:'OpenAI',commit,paths:['skills/team/test/SKILL.md']});
    const visited=[];
    const client=createSkillCatalogGitHub({store,githubToken:null,fetchImpl:async url=>{
      visited.push(url);
      const text=url.endsWith('/SKILL.md')?doc:url.endsWith('/skills/team/LICENSE')?`SPDX-License-Identifier: ${nested}`:url.endsWith(`/${commit}/LICENSE`)?'SPDX-License-Identifier: MIT':null;
      return {ok:text!==null,status:text!==null?200:404,headers:{get:()=>null},text:async()=>text};
    }});
    if(nested==='Apache-2.0')assert.equal((await client.hydrate(skill)).skill.license,nested);
    else await assert.rejects(()=>client.hydrate(skill),/license could not be verified/);
    assert.ok(!visited.some(url=>url.endsWith(`/${commit}/LICENSE`)));
  }finally{db.close();}
});
test('production SQLite transactions preserve project pin, CAS, purge and migration',()=>{
  const db=new Database(':memory:');
  try{
    let store=createSkillCatalogStore(db);
    store.registerSource({id:'openai',owner:'openai',repo:'skills',publisher:'OpenAI',commit,paths:['skills/team/test/SKILL.md']});
    store.hydrate(skill,{...parseSkillDocument(doc),license:'MIT',licenseProof:'local:LICENSE',commit});
    const enrollment=store.configure('A',skill,{enabled:true,expectedRevision:0,reason:'Operator review'});
    store.hydrate(skill,{...parseSkillDocument(doc+'\nUpdated.'),license:'Apache-2.0',licenseProof:'local:new/LICENSE',commit:'b'.repeat(40)});
    store=createSkillCatalogStore(db);
    assert.equal(store.read('A',skill).revision,1);
    assert.throws(()=>store.configure('A',skill,{appendix:'race',expectedRevision:0,reason:'race'}),/revision changed/);
    assert.throws(()=>store.read('B',skill),/not enabled/);
    assert.equal(store.project('A',skill).revision,enrollment.revision);
    store.purge('A');assert.throws(()=>store.read('A',skill),/not enabled/);
  }finally{db.close();}
});
test('llama.cpp graph model calls use native OpenAI transport connection',async()=>{
  let sent;
  await invokeGraphModel({workflow:{nodes:[{id:'n'}]},nodeId:'n',serviceBaseUrl:'http://fixture',
    profile:{provider:'llamacpp',model:'inkling-2-mini',baseUrl:'http://127.0.0.1:8080/v1'},
    body:{model:'inkling-2-mini',messages:[]},fetchImpl:async(_url,options)=>{sent=JSON.parse(options.body);return Response.json({});}});
  assert.equal(sent.connection.provider,'llamacpp');
});
test('execution pins notes and source while revocation still takes immediate effect',()=>{
  const db=new Database(':memory:');
  try{
    const store=createSkillCatalogStore(db);
    store.registerSource({id:'openai',owner:'openai',repo:'skills',publisher:'OpenAI',commit,paths:['skills/team/test/SKILL.md']});
    store.hydrate(skill,{...parseSkillDocument(doc),license:'MIT',licenseProof:'local:LICENSE',commit});
    store.configure('A',skill,{enabled:true,appendix:'Original notes',reason:'Review',expectedRevision:0});
    const identity={userMessageId:'execution-1',requestId:'r1'};
    store.read('A',skill,{identity});
    store.configure('A',skill,{appendix:'Changed notes',reason:'Update',expectedRevision:1});
    assert.match(store.read('A',skill,{identity}).content,/Original notes/);
    assert.match(store.read('A',skill,{identity:{userMessageId:'execution-2'}}).content,/Changed notes/);
    store.rollback('A',skill,1,{expectedRevision:2,reason:'Operator rollback'});
    assert.equal(store.project('A',skill).revision,3);
    assert.match(store.read('A',skill).content,/Original notes/);
    assert.equal(store.revisions('A',skill).length,3);
    store.configure('A',skill,{enabled:false,reason:'Revoke',expectedRevision:3});
    assert.throws(()=>store.read('A',skill,{identity}),/not enabled/);
  }finally{db.close();}
});
