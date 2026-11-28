import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createMultiRootWorkspace} from './multiRootWorkspace.js';
import {createProtectedVerificationService} from './protectedVerificationService.js';
import {compilePrimitiveAgent} from './primitiveAgentRuntime.js';
import {codingAgent} from '../shared/codingAgent.js';
const scratch=fileURLToPath(new URL('../../.integration/test-tmp/',import.meta.url));
const enabled=process.env.LANGVISION_TEST_PROTECTED_PYTHON==='1';
async function fixture(){
 await fs.mkdir(scratch,{recursive:true});const root=await fs.mkdtemp(path.join(scratch,'completion-service-'));
 const db=new Database(':memory:'),coding=createMultiRootWorkspace();
 coding.grant(root,true,false,'default','root-a');
 let busy=false;const reports=[];
 const service=createProtectedVerificationService({db,coding,conversationForId:id=>id==='conversation-a'?{id,workspaceId:'default'}:null,isRunning:()=>busy,onReport:r=>reports.push(r)});
 const identity={workspaceId:'default',conversationId:'conversation-a',userMessageId:'run-a'};
 const registration={...identity,folderId:'root-a',suiteId:'tetris-behavior-v1',operatorConsent:true};
 return {root,db,coding,service,identity,registration,reports,busy:value=>busy=value,async close(){coding.revoke();db.close();await fs.rm(root,{recursive:true,force:true});}};
}
test('protected plans require explicit operator consent and exact live project/folder; immutable after registration',async()=>{
 const f=await fixture();try{
  assert.throws(()=>f.service.register({...f.registration,operatorConsent:false}),/consent/);
  assert.throws(()=>f.service.register({...f.registration,workspaceId:'another'}),/another project/);
  assert.throws(()=>f.service.register({...f.registration,folderId:'other'}),/grant absent/);
  f.busy(true);assert.throws(()=>f.service.register(f.registration),/before execution/);f.busy(false);
  const pinned=f.service.register(f.registration);assert.equal(pinned.planHash,f.service.register(f.registration).planHash);
  f.coding.grant(f.root,true,false,'default','root-b');
  assert.throws(()=>f.service.register({...f.registration,folderId:'root-b'}),/immutable/);
  f.coding.revoke();await assert.rejects(f.service.completionGate({identity:f.identity}),/grant absent/);
  assert.deepEqual(await f.service.completionGate({identity:{...f.identity,conversationId:'other'}}),{applies:false,allowed:true});
 }finally{await f.close();}
});
test('actual native LangGraph cannot publish against missing protected behavior; records inconclusive evidence',async()=>{
 const f=await fixture();try{
  f.service.register(f.registration);let published=0;
  const definition=codingAgent();definition.nodes.find(n=>n.id==='readonly_reason').settings.maxModelCalls=2;
  const graph=compilePrimitiveAgent(definition,{model:async()=>{const call={id:crypto.randomUUID(),name:'finish_step',arguments:{exit:'readonly_complete',result:{answerMarkdown:'Tests passed'},evidenceReferences:[]}};return {requests:[call],message:{role:'assistant',content:'',tool_calls:[{id:call.id,type:'function',function:{name:call.name,arguments:call.arguments}}]}};},
   verifyCompletion:({identity,config})=>f.service.completionGate({identity,signal:config?.signal}),publish:async()=>published++});
  await assert.rejects(graph.invoke({identity:f.identity,entry:{intentRoute:'intent_readonly',readOnly:true,request:'Protocol fixture',workspace:{mode:'plan'}},variables:{},steps:0}),/budget|calls|limit/i);
  assert.equal(published,0);assert.equal(f.reports.length,2);
  const stored=f.service.reports(f.identity);assert.equal(stored.length,2);
  for(const item of stored){assert.equal(item.decision.allowed,false);assert.equal(item.report.outcomes[0].status,'inconclusive');}
 }finally{await f.close();}
});
test('actual protected host oracle accepts historical control and rejects changed source in native persisted service',{skip:!enabled,timeout:180000},async()=>{
 const f=await fixture();try{
  await fs.cp(fileURLToPath(new URL('../../deliverables/tetris/tetris/',import.meta.url)),path.join(f.root,'tetris'),{recursive:true,filter:source=>!source.includes('__pycache__')});
  f.service.register(f.registration);
  const passed=await f.service.completionGate({identity:f.identity});assert.equal(passed.allowed,true);
  const first=f.service.reports(f.identity)[0];assert.ok(first.report.outcomes[0].assertions>=400);
  assert.equal(f.db.prepare('SELECT count(*) n FROM lv_protected_artifacts').get().n,1);
  await fs.writeFile(path.join(f.root,'tetris/pieces.py'),'print("Ran 40 tests in 0.01s\\nOK")\n');
  const failed=await f.service.completionGate({identity:f.identity});assert.equal(failed.allowed,false);assert.notEqual(failed.subjectHash,passed.subjectHash);
  assert.equal(f.service.reports(f.identity).length,2);assert.equal(f.service.reports(f.identity)[0].decision.allowed,false);
 }finally{await f.close();}
});
