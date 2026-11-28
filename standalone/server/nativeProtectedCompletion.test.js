import test from 'node:test';
import assert from 'node:assert/strict';
import {codingAgent} from '../shared/codingAgent.js';
import {compilePrimitiveAgent} from './primitiveAgentRuntime.js';
const input={entry:{intentRoute:'intent_readonly',readOnly:true,request:'Protocol fixture',workspace:{mode:'plan'}},variables:{},steps:0,identity:{workspaceId:'default',userMessageId:'protected-fixture'}};
const answer=()=>{const call={id:crypto.randomUUID(),name:'finish_step',arguments:{exit:'readonly_complete',result:{answerMarkdown:'Candidate answer'},evidenceReferences:[]}};return {requests:[call],message:{role:'assistant',content:'',tool_calls:[{id:call.id,type:'function',function:{name:call.name,arguments:call.arguments}}]}};};
test('existing LangGraph native loop rejects a protected completion and gives bounded repair feedback before publishing',async()=>{
 let calls=0,checks=0,published=0;const definition=codingAgent();
 const graph=compilePrimitiveAgent(definition,{
  model:async request=>{calls++;if(calls===2)assert.match(JSON.stringify(request.transcript),/Protected host verification rejected completion/);return answer();},
  verifyCompletion:async()=>({applies:true,allowed:++checks>1,reason:'current subject lacks independently verified behavior'}),
  publish:async()=>{published++;}
 });
 const result=await graph.invoke(structuredClone(input));
 assert.equal(calls,2);assert.equal(checks,2);assert.equal(published,1);assert.equal(result.native.callTotals.readonly_reason,2);
});
test('repeated protected failures cannot reset the native model budget or publish success',async()=>{
 const definition=codingAgent();definition.nodes.find(n=>n.id==='readonly_reason').settings.maxModelCalls=2;
 let published=0,checks=0;
 const graph=compilePrimitiveAgent(definition,{model:async()=>answer(),verifyCompletion:async()=>{checks++;return {applies:true,allowed:false,reason:'failed'};},publish:async()=>{published++;}});
 await assert.rejects(graph.invoke(structuredClone(input)),/budget|calls|limit|failed/i);
 assert.equal(published,0);assert.equal(checks,2);
});
