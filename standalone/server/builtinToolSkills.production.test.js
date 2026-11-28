import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {createBuiltinSkillStore,readPinnedBuiltinSkills} from './builtinToolSkills.js';
test('an empty execution pin remains empty after tools become available',()=>{
 const db=new Database(':memory:');let tools=[];
 try{const store=createBuiltinSkillStore(db,()=>tools);assert.deepEqual(store.snapshot('before'),[]);tools=[{name:'workspace.read',risk:'read',schema:{type:'object'}}];assert.deepEqual(store.snapshot('before'),[]);assert.equal(store.snapshot('after').length,1);assert.equal(db.prepare('SELECT skill_count FROM lv_builtin_skill_run_manifest WHERE execution_id=?').get('before').skill_count,0);}finally{db.close();}
});
test('a corrupted persisted skill body is rejected before being exposed as a valid pin',()=>{
 const db=new Database(':memory:');try{
  const store=createBuiltinSkillStore(db,()=>[{name:'workspace.read',schema:{type:'object'}}]);const [pin]=store.snapshot('run');
  db.prepare('UPDATE lv_builtin_skill_run_pin SET body_json=? WHERE execution_id=?').run(JSON.stringify({...pin,body:'tampered'}),'run');
  assert.throws(()=>readPinnedBuiltinSkills(db,'run',['workspace.read']),/integrity failure/);
 }finally{db.close();}
});

test('production SQLite migration, backup and reopen preserve immutable execution pins and revision CAS',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'builtin-production-'));
 const filename=path.join(directory,'workspace.sqlite'),backup=path.join(directory,'backup.sqlite');
 const capabilities=()=>[{name:'workspace.read',risk:'read',schema:{type:'object',required:['path'],properties:{path:{type:'string'}}}}];
 let db=new Database(filename);
 try{
  db.exec('CREATE TABLE existing_operator_data(id TEXT PRIMARY KEY,value TEXT); INSERT INTO existing_operator_data VALUES(\'preserved\',\'operator work\');');
  let store=createBuiltinSkillStore(db,capabilities),factory=store.get('builtin.workspace.read');
  const original=store.snapshot('execution-A');
  const draft=store.save(factory.id,{body:'Reviewed revision',reason:'Correct result fields',expectedRevision:0,expectedFactoryHash:factory.factoryHash});
  assert.equal(draft.activeRevision,0);
  assert.throws(()=>store.save(factory.id,{body:'stale',reason:'stale',expectedRevision:0,expectedFactoryHash:factory.factoryHash}),/changed/);
  store.activate(factory.id,{revision:1,expectedFactoryHash:factory.factoryHash,expectedActiveRevision:0});
  assert.throws(()=>store.activate(factory.id,{revision:0,expectedFactoryHash:factory.factoryHash,expectedActiveRevision:0}),/changed/);
  const updated=store.snapshot('execution-B');assert.notEqual(original[0].hash,updated[0].hash);
  await db.backup(backup);db.close();db=new Database(filename);store=createBuiltinSkillStore(db,capabilities);
  assert.deepEqual(store.snapshot('execution-A'),original);assert.deepEqual(store.snapshot('execution-B'),updated);
  assert.deepEqual(readPinnedBuiltinSkills(db,'execution-B',[]),[]);
  assert.deepEqual(readPinnedBuiltinSkills(db,'execution-B',['workspace.read']),updated);
  assert.equal(db.prepare('SELECT value FROM existing_operator_data').get().value,'operator work');
  const restored=new Database(backup);try{assert.deepEqual(createBuiltinSkillStore(restored,capabilities).snapshot('execution-A'),original);assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{restored.close();}
 }finally{db.close();fs.rmSync(directory,{recursive:true,force:true});}
});
