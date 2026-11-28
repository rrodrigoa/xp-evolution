import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {createMultiRootWorkspace} from './multiRootWorkspace.js';
const project='project-11111111-1111-4111-8111-111111111111',ctx={identity:{workspaceId:project}};

test('explicit session grant survives elapsed hours; timed lease still expires and scoped project switch cannot revoke another project',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'grant-duration-')),a=path.join(root,'a'),b=path.join(root,'b');fs.mkdirSync(a);fs.mkdirSync(b);fs.writeFileSync(path.join(b,'value.txt'),'Session lease');
 let now=10;const events=[],coding=createMultiRootWorkspace({clock:()=>now,ttlMs:100,onLeaseEvent:event=>events.push(event)});
 try{
  coding.grant(a,false,false,project,'timed',{duration:'1h'});
  const timed=coding.verificationSignal({folderId:'timed'},ctx);
  coding.grant(b,true,false,project,'session',{duration:'session'});
  const session=coding.verificationSignal({folderId:'session'},ctx),read=coding.tools.find(tool=>tool.name==='workspace.read');
  now+=2*60*60*1000;assert.equal(coding.status().roots.length,1);assert.equal(timed.aborted,true);assert.equal(session.aborted,false);
  assert.equal(coding.status().duration,'session');assert.equal(coding.status().expiresAt,null);
  coding.revokeProject('default');assert.equal(read.execute({folderId:'session',path:'value.txt'},ctx).contents,'Session lease');
  assert.throws(()=>coding.grant(b,true,false,project,'session',{duration:'forever'}),/one-hour or service-session/);assert.equal(session.aborted,false);
  assert.throws(()=>coding.grant(b,true,false,'invalid-project','session',{duration:'session'}),/Invalid project ID/);assert.equal(session.aborted,false);
  assert.equal(events.find(event=>event.reason==='expired').duration,'1h');
  coding.revokeProject(project);assert.equal(session.aborted,true);assert.equal(coding.status().granted,false);
  assert.equal(createMultiRootWorkspace().status().granted,false,'Service-session grant must not survive a new host instance');
 }finally{coding.revoke();fs.rmSync(root,{recursive:true,force:true});}
});
test('asynchronous native adapters keep folder scopes separate and reject replacement roots before executing',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'multi-scope-')),a=path.join(root,'a'),b=path.join(root,'b');fs.mkdirSync(a);fs.mkdirSync(b);const coding=createMultiRootWorkspace();
 let calls=0;const [adapter]=coding.bindTools([{name:'terminal.fixture',schema:{type:'object',properties:{}},execute:async()=>{await new Promise(r=>setTimeout(r,5));calls++;return coding.status().root;}}]);
 try{
  coding.grant(a,true,true,project,'A');coding.grant(b,false,false,project,'B');
  assert.deepEqual(await Promise.all([adapter.execute({folderId:'A'},ctx),adapter.execute({folderId:'B'},ctx)]),[a,b]);
  const previous=path.join(root,'original-a');assert.ok([a,previous].every(p=>path.resolve(p).startsWith(path.resolve(root)+path.sep)));
  fs.renameSync(a,previous);fs.mkdirSync(a);
  const status=coding.status();assert.equal(status.roots.length,1);assert.equal(status.recentRevocations[0].reason,'invalid-root');
  assert.throws(()=>adapter.execute({folderId:'A'},ctx),/changed or expired/);assert.equal(calls,2);assert.equal(coding.status().roots.length,1);
 }finally{coding.revoke();fs.rmSync(root,{recursive:true,force:true});}
});
test('real workspace roots require explicit selection, isolate write rights, and revoke exact lease revisions',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'multi-root-')),a=path.join(root,'a'),b=path.join(root,'b');fs.mkdirSync(a);fs.mkdirSync(b);fs.writeFileSync(path.join(a,'value.txt'),'A');fs.writeFileSync(path.join(b,'value.txt'),'B');const coding=createMultiRootWorkspace();
 try{
  coding.grant(a,true,false,project,'A');coding.grant(b,false,false,project,'B');
  const read=coding.tools.find(t=>t.name==='workspace.read'),edit=coding.tools.find(t=>t.name==='workspace.edit');
  assert.throws(()=>read.execute({path:'value.txt'},ctx),/explicit folderId/);
  assert.equal(read.execute({folderId:'A',path:'value.txt'},ctx).contents,'A');assert.equal(read.execute({folderId:'B',path:'value.txt'},ctx).contents,'B');
  assert.throws(()=>edit.revision({folderId:'B',operation:'write',path:'value.txt',contents:'changed'},ctx),/read-only/);
  assert.throws(()=>read.execute({folderId:'A',path:'value.txt'},{identity:{workspaceId:'other'}}),/another project/);
  const input={folderId:'A',operation:'write',path:'value.txt',contents:'updated'},revision=edit.revision(input,ctx);
  coding.grant(a,true,false,project,'A');assert.notEqual(edit.revision(input,ctx),revision);
  coding.revoke('A');assert.equal(read.execute({path:'value.txt'},ctx).contents,'B');assert.equal(fs.readFileSync(path.join(a,'value.txt'),'utf8'),'A');
  coding.revoke();assert.equal(coding.status().granted,false);
 }finally{coding.revoke();fs.rmSync(root,{recursive:true,force:true});}
});
