import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {rm} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {createMultiRootWorkspace} from './multiRootWorkspace.js';
import {createWindowsTerminal} from './windowsTerminal.js';
import {protectProjectToolCapabilities} from './projectGrantGuard.js';
const project='project-11111111-1111-4111-8111-111111111111';
test('legacy wall-clock options never expire access; explicit revocation aborts outstanding work',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'lease-expiry-'));let now=100;
 const coding=createMultiRootWorkspace({clock:()=>now,ttlMs:1000});
 try{
  coding.grant(root,true,true,project,'A');const grant=coding.terminalGrant();
  assert.equal(grant.signal.aborted,false);now=1100;
  assert.equal(coding.status().granted,true);assert.equal(grant.signal.aborted,false);
  coding.revoke('A');assert.equal(grant.signal.aborted,true);
  assert.throws(()=>coding.authorization({folderId:'A'},{identity:{workspaceId:project}}),/grant absent/);
 }finally{coding.revoke();fs.rmSync(root,{recursive:true,force:true});}
});
test('real ConPTY sessions survive elapsed time and unrelated project grants; explicit per-root revoke verifies cleanup',{
 skip:process.platform!=='win32'||process.env.LANGVISION_TEST_CONPTY!=='1',timeout:45000
},async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'multi-terminal-')),a=path.join(root,'A'),b=path.join(root,'B');fs.mkdirSync(a);fs.mkdirSync(b);
 let now=100;const coding=createMultiRootWorkspace({clock:()=>now,ttlMs:60000}),events=[];
 const terminal=createWindowsTerminal({authorize:()=>coding.terminalGrant(),onLifecycle:(_identity,event)=>events.push(event)});
 coding.bindTools(terminal.tools);protectProjectToolCapabilities(terminal.tools,(args,context)=>coding.authorization(args,context));
 const context={identity:{workspaceId:project,conversationId:'native-leases',userMessageId:'run'}};
 async function call(name,args){const tool=terminal.tools.find(t=>t.name==='terminal.'+name);const result=await tool.execute(args,context,{approvedAt:new Date().toISOString(),expectedRevision:await tool.revision?.(args,context)});assert.equal(result.ok,true,JSON.stringify(result));return result;}
 async function closed(id){for(let i=0;i<300;i++){const event=events.find(e=>e.session_id===id&&e.reason==='grant-revoked');if(event){assert.equal(event.processTreeVerified,true);return;}await delay(20);}assert.fail('ConPTY lease revocation was not observed');}
 try{
  coding.grant(a,true,true,project,'A');coding.grant(b,true,true,project,'B');
  const first=await call('open',{folderId:'A',project_root:a,shell:'powershell'});
  const second=await call('open',{folderId:'B',project_root:b,shell:'powershell'});
  for(const [folderId,session_id] of [['A',first.session_id],['B',second.session_id]])assert.equal((await call('wait_for',{folderId,session_id,source:'output',regex:'PS ',timeout_ms:15000})).matched,true);
  coding.revoke('A');await closed(first.session_id);
  assert.equal((await call('get_screen',{folderId:'B',session_id:second.session_id})).session_id,second.session_id);
  now=60101;assert.equal(coding.status().granted,true);coding.revoke('B');await closed(second.session_id);
  coding.grant(a,true,true,project,'A');const third=await call('open',{folderId:'A',project_root:a,shell:'powershell'});
  assert.equal((await call('wait_for',{folderId:'A',session_id:third.session_id,source:'output',regex:'PS ',timeout_ms:15000})).matched,true);
  coding.grant(b,true,true,'project-22222222-2222-4222-8222-222222222222','B');
  assert.equal((await call('get_screen',{folderId:'A',session_id:third.session_id})).session_id,third.session_id);
  assert.equal(coding.status().roots.length,2);coding.revoke('A');await closed(third.session_id);
 }finally{coding.revoke();await terminal.shutdown();assert.ok(path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep));await rm(root,{recursive:true,force:true,maxRetries:20,retryDelay:200});}
});

test('real NTFS aliases, junction swaps and regrants invalidate approval fingerprints without touching a sibling root',{
 skip:process.platform!=='win32',timeout:15000
},()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'native-root-boundary-')),a=path.join(root,'A'),b=path.join(root,'B'),original=path.join(root,'original-A');
 assert.ok([a,b,original].every(value=>path.resolve(value).startsWith(path.resolve(root)+path.sep)));
 fs.mkdirSync(a);fs.mkdirSync(b);fs.writeFileSync(path.join(a,'safe.txt'),'original');fs.writeFileSync(path.join(b,'secret.txt'),'sibling');
 const events=[],coding=createMultiRootWorkspace({onLeaseEvent:event=>events.push(event)}),context={identity:{workspaceId:project}};
 const read=coding.tools.find(t=>t.name==='workspace.read'),edit=coding.tools.find(t=>t.name==='workspace.edit');
 try{
  coding.grant(a,true,false,project,'A',{duration:'session'});coding.grant(b,false,false,project,'B',{duration:'session'});
  const signal=coding.verificationSignal({folderId:'A'},context),input={folderId:'A',operation:'write',path:'safe.txt',contents:'must not write'};
  const revision=edit.revision(input,context);
  fs.symlinkSync(b,path.join(a,'junction'),'junction');fs.linkSync(path.join(b,'secret.txt'),path.join(a,'alias.txt'));
  for(const relative of ['junction/secret.txt','alias.txt','../B/secret.txt','safe.txt:stream','safe.txt.','SAFE.TXT '])assert.throws(()=>read.execute({folderId:'A',path:relative},context),/unsafe|outside|reserved/);
  fs.unlinkSync(path.join(a,'alias.txt'));
  for(const absolute of ['\\\\localhost\\share','\\\\?\\'+a])assert.throws(()=>coding.grant(absolute,true,false,project,'A'),/local absolute/);
  assert.equal(signal.aborted,false,'Invalid replacement request must preserve the valid lease');
  coding.revoke('A');assert.equal(signal.aborted,true);coding.grant(a,true,false,project,'A',{duration:'session'});
  assert.throws(()=>edit.execute(input,context,{approvedAt:new Date().toISOString(),expectedRevision:revision}),/current approval/);
  assert.equal(fs.readFileSync(path.join(a,'safe.txt'),'utf8'),'original');
  const swappedSignal=coding.verificationSignal({folderId:'A'},context);
  fs.renameSync(a,original);fs.symlinkSync(b,a,'junction');
  const status=coding.status();assert.equal(status.roots.length,1);assert.equal(swappedSignal.aborted,true);
  assert.equal(events.at(-1).reason,'invalid-root');assert.throws(()=>read.execute({folderId:'A',path:'secret.txt'},context),/root changed/);
  assert.equal(read.execute({folderId:'B',path:'secret.txt'},context).contents,'sibling');assert.equal(fs.readFileSync(path.join(b,'secret.txt'),'utf8'),'sibling');
 }finally{
  coding.revoke();
  // Remove only fixture junction entries first; never recursively traverse them.
  if(fs.lstatSync(a,{throwIfNoEntry:false})?.isSymbolicLink())fs.unlinkSync(a);
  const nested=path.join(original,'junction');if(fs.lstatSync(nested,{throwIfNoEntry:false})?.isSymbolicLink())fs.unlinkSync(nested);
  fs.rmSync(root,{recursive:true,force:true});
 }
});
