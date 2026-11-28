import nodeAssert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createMultiRootWorkspace} from '../server/multiRootWorkspace.js';
import {protectProjectToolCapabilities} from '../server/projectGrantGuard.js';
import {validateCapabilityArguments} from '../server/assistantCapabilities.js';
import {inspectCodeModeAuthorization,executeCodeModeProgram,codeArgsFingerprint} from '../server/codeModeRuntime.js';
export async function verifyMultiRootAuthorization(){
 let assertions=0;const assert={equal(...a){assertions++;nodeAssert.equal(...a);},deepEqual(...a){assertions++;nodeAssert.deepEqual(...a);},async rejects(...a){assertions++;await nodeAssert.rejects(...a);}};
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'root-acceptance-')),a=path.join(root,'A'),b=path.join(root,'B');fs.mkdirSync(a);fs.mkdirSync(b);fs.writeFileSync(path.join(a,'value.txt'),'A');fs.writeFileSync(path.join(b,'value.txt'),'B');
 const coding=createMultiRootWorkspace(),identity={workspaceId:'project-11111111-1111-4111-8111-111111111111',userMessageId:'folder-acceptance'},context={identity};
 protectProjectToolCapabilities(coding.tools,(args,ctx)=>coding.authorization(args,ctx));
 const registry=new Map(coding.tools.map(t=>[t.name,t])),resolve=name=>registry.get(name),validate=validateCapabilityArguments;
 const props={allowed:[...registry.keys()],resolve,validate,execution:context};
 const program='const action=tools.action(0); return await tools.call(action.name,action.input);';
 const input={folderId:'A',operation:'write',path:'value.txt',contents:'approved A'};
 try{
  coding.grant(a,true,false,identity.workspaceId,'A');coding.grant(b,false,false,identity.workspaceId,'B');
  let approvedRevisions=[];
  const invoke=async(name,args,meta)=>{const tool=resolve(name);const expected=approvedRevisions.find(r=>r.fingerprint===codeArgsFingerprint(name,args));const result=await tool.execute(args,context,meta.approved?{approvedAt:new Date().toISOString(),expectedRevision:expected?.revision}:undefined);return {success:true,result};};
  const reads=await executeCodeModeProgram({code:'const a=await tools.call("workspace.read",{folderId:"A",path:"value.txt"});const b=await tools.call("workspace.read",{folderId:"B",path:"value.txt"});return [a.result.contents,b.result.contents];'},{...props,invoke});
  assert.deepEqual(reads.result,['A','B']);assert.equal(reads.observations.length,2);
  await assert.rejects(executeCodeModeProgram({code:'return await tools.call("workspace.read",{path:"value.txt"});'},{...props,invoke}),/explicit folderId/);
  const args={code:program,authorizedCalls:[{name:'workspace.edit',arguments:input}]},auth=await inspectCodeModeAuthorization(args,props);assert.equal(auth.requiresApproval,true);
  approvedRevisions=structuredClone(auth.revisions);
  await assert.rejects(executeCodeModeProgram(args,{...props,invoke,revisions:auth.revisions}),/approved manifest/);
  const written=await executeCodeModeProgram(args,{...props,invoke,revisions:auth.revisions,approved:true});assert.equal(written.observations[0].success,true);assert.equal(fs.readFileSync(path.join(a,'value.txt'),'utf8'),'approved A');
  const current=await inspectCodeModeAuthorization(args,props);
  await assert.rejects(executeCodeModeProgram({...args,code:'return await tools.call("workspace.edit",{folderId:"B",operation:"write",path:"value.txt",contents:"approved A"});'},{...props,invoke,revisions:current.revisions,approved:true}),/exactly matching|program source changed/);
  await assert.rejects(inspectCodeModeAuthorization({...args,authorizedCalls:[{name:'workspace.edit',arguments:{...input,folderId:'B'}}]},props),/read-only/);
  fs.writeFileSync(path.join(a,'value.txt'),'external change');await assert.rejects(executeCodeModeProgram(args,{...props,invoke,revisions:current.revisions,approved:true}),/revision has changed/);
  assert.equal(fs.readFileSync(path.join(a,'value.txt'),'utf8'),'external change');assert.equal(fs.readFileSync(path.join(b,'value.txt'),'utf8'),'B');
  return {caseId:'FOLDER-02',passed:true,assertions,platform:process.platform};
 }finally{coding.revoke();fs.rmSync(root,{recursive:true,force:true});}
}
