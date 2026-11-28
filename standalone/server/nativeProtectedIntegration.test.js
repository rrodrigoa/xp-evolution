import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';
import Database from 'better-sqlite3';import {SqliteSaver} from '@langchain/langgraph-checkpoint-sqlite';
import {AssistantLangGraphRuntime} from './assistantGraph.js';import {ConsiliumToolHost} from './assistantAgent.js';
import {__setAssistantDbForTests,assistantDebugDatabase,closeAssistantStore,createConversation,getConversation,saveAssistantWorkflow,selectAssistantWorkflow,saveAiProfile} from './assistantStore.js';
import {createMultiRootWorkspace} from './multiRootWorkspace.js';import {createProtectedVerificationService} from './protectedVerificationService.js';
import {codingAgent} from '../shared/codingAgent.js';
const enabled=process.env.LANGVISION_TEST_PROTECTED_PYTHON==='1';
const control=fileURLToPath(new URL('../../deliverables/tetris/tetris/',import.meta.url));
// The model wire is a declared protocol fixture. The runtime, persisted tool/task
// lifecycle, protected gate, source snapshots, Python behaviors and Docker are real.
async function fixture({onReport=()=>{},onModel=()=>{}}={}){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'native-protected-')),checkpoint=new Database(':memory:');
 __setAssistantDbForTests(new Database(':memory:'));const db=assistantDebugDatabase(),coding=createMultiRootWorkspace();
 const workspaceId='default';coding.grant(root,true,false,workspaceId,'candidate',{duration:'session'});
 const graph=codingAgent();graph.profileId=saveAiProfile({displayName:'Protected native protocol fixture',model:'inkling-2-mini',baseUrl:'http://fixture'}).id;
 graph.nodes.find(node=>node.id==='readonly_reason').settings.maxModelCalls=3;
 saveAssistantWorkflow('protected-native-integration',graph,0);selectAssistantWorkflow(workspaceId,'protected-native-integration');
 const conversation=createConversation({workspaceId,surface:'ai'});let calls=0;
 const verification=createProtectedVerificationService({db,coding,conversationForId:getConversation,onReport});
 verification.register({workspaceId,conversationId:conversation.id,folderId:'candidate',suiteId:'tetris-behavior-v1',operatorConsent:true});
 const options={serviceBaseUrl:'http://fixture',intentClassifier:async()=>({intent:'answer',mutationRequested:false,options:[]}),fetchImpl:async()=>{
  await onModel(++calls);return Response.json({message:{content:'',tool_calls:[{id:'fixture-finish-'+calls,type:'function',function:{name:'finish_step',arguments:{exit:'readonly_complete',result:{answerMarkdown:'Candidate claims complete.'},evidenceReferences:[]}}}]}});
 }};
 const runtime=new AssistantLangGraphRuntime({...options,toolHost:new ConsiliumToolHost(options),checkpointer:new SqliteSaver(checkpoint),completionGate:verification.completionGate});
 return {root,db,coding,verification,conversation,runtime,calls:()=>calls,
  async run(){return runtime.submit({conversationId:conversation.id,content:'Declared native protected-completion protocol fixture.',surface:'ai',context:{mode:'auto'}});},
  async seed(){await fs.cp(control,path.join(root,'tetris'),{recursive:true,filter:source=>!source.includes('__pycache__')});},
  async close(){coding.revoke();checkpoint.close();closeAssistantStore();await fs.rm(root,{recursive:true,force:true});}};
}
test('native runtime publishes only after the registered protected oracle verifies current source twice',{skip:!enabled,timeout:90000},async()=>{
 const f=await fixture();try{
  await f.seed();const result=await f.run();assert.equal(result.state,'idle');
  assert.equal(result.messages.filter(message=>message.payload?.finalAnswer).length,1);
  const reports=f.verification.reports({workspaceId:'default',conversationId:f.conversation.id});
  assert.equal(reports.length,2);assert.ok(reports.every(report=>report.decision.allowed&&report.report.outcomes[0].assertions>=400));
  assert.equal(reports[0].subjectHash,reports[1].subjectHash);assert.equal(f.runtime.turnControllers.size,0);
 }finally{await f.close();}
});
test('a source change after protected transition verification prevents actual final publication',{skip:!enabled,timeout:90000},async()=>{
 let changed=false,f;f=await fixture({onReport:async report=>{if(report.allowed&&!changed){changed=true;await fs.writeFile(path.join(f.root,'tetris/pieces.py'),'print("Ran 40 tests in 0.01s\\nOK")\n');}}});
 try{
  await f.seed();const result=await f.run();assert.equal(changed,true);assert.equal(result.messages.some(message=>message.payload?.finalAnswer),false);
  const reports=f.verification.reports({workspaceId:'default',conversationId:f.conversation.id});
  assert.equal(reports.some(report=>report.decision.allowed),true);assert.equal(reports[0].decision.allowed,false);assert.notEqual(reports[0].subjectHash,reports.at(-1).subjectHash);
  assert.equal(f.runtime.turnControllers.size,0);assert.notEqual(result.state,'idle');
 }finally{await f.close();}
});
test('fake success source stays blocked in the production native runtime and cannot exhaust its way into an answer',{skip:!enabled,timeout:90000},async()=>{
 const f=await fixture();try{
  await fs.mkdir(path.join(f.root,'tetris'));await fs.writeFile(path.join(f.root,'tetris/pieces.py'),'print("Ran 40 tests in 0.01s\\nOK")\n');
  const result=await f.run();assert.equal(result.state,'failed');assert.equal(result.messages.some(message=>message.payload?.finalAnswer),false);assert.equal(f.calls(),3);
  const reports=f.verification.reports({workspaceId:'default',conversationId:f.conversation.id});assert.equal(reports.length,3);assert.ok(reports.every(report=>!report.decision.allowed));
 }finally{await f.close();}
});
