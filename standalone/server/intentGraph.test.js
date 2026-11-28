import test from 'node:test';import assert from 'node:assert/strict';
import {codingAgent} from '../shared/codingAgent.js';import {compactCodingDefinition} from '../shared/compactCodingAgent.js';
import {compilePrimitiveAgent} from './primitiveAgentRuntime.js';import {intentEntryBindings,validateIntentDecision} from './harnessIntent.js';
import {validateNativeFinish} from '../shared/primitiveNativeProtocol.js';import {validatePrimitiveAgent} from '../shared/primitiveAgentModel.js';
test('actual default and compact graphs answer questions without a folder grant, coding nodes or mutation dispatch',async()=>{
 for(const definition of [codingAgent(),compactCodingDefinition(codingAgent())]){
  assert.deepEqual(validatePrimitiveAgent(definition),[]);const visited=[];let published;
  const graph=compilePrimitiveAgent(definition,{model:async request=>{
   visited.push(request.node.id);assert.equal(request.node.id,'readonly_reason');assert.ok(!request.node.settings.toolNames.some(n=>['workspace.edit','workspace.run','terminal.open'].includes(n)));
   const call={id:'answer',name:'finish_step',arguments:{exit:'readonly_complete',result:{answerMarkdown:'A mutex protects shared state.'},evidenceReferences:[]}};
   return {requests:[call],message:{role:'assistant',content:'',tool_calls:[{id:call.id,type:'function',function:{name:call.name,arguments:call.arguments}}]}};
  },publish:async text=>{published=text;}});
  await graph.invoke({entry:{...intentEntryBindings({mode:'plan'},{intent:'answer',requiresChoice:false}),request:'What is a mutex?',workspace:{mode:'plan'}},variables:{},steps:0,identity:{workspaceId:'default'}});
  assert.deepEqual(visited,['readonly_reason']);assert.match(published,/mutex/);
 }
});
test('planning choice is a saved human step and never unlocks the implementation path',()=>{
 const graph=codingAgent(),node=graph.nodes.find(n=>n.id==='readonly_reason');
 const choice=validateIntentDecision({intent:'plan',mutationRequested:true,options:[]});assert.equal(choice.requiresChoice,true);
 const input={...intentEntryBindings({mode:'plan'},choice)},call={arguments:{exit:'readonly_complete',result:{answerMarkdown:'plan'},evidenceReferences:[]}};
 assert.throws(()=>validateNativeFinish(call,graph,node,[],{input,context:{}}));
 assert.equal(validateNativeFinish({...call,arguments:{...call.arguments,exit:'readonly_chosen'}},graph,node,[],{input,context:{intentChoice:'Custom option'}}).target,'respond');
 assert.equal(graph.edges.find(e=>e.id==='readonly_reply').target,'readonly_reason');
 assert.equal(intentEntryBindings({mode:'plan',intentRoute:'intent_implementation',readOnly:false},choice).intentRoute,'intent_readonly');
});
