// Creates one disclosed protocol fixture in the copied database, never in operator data.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {SqliteSaver} from '@langchain/langgraph-checkpoint-sqlite';
const [source,database]=process.argv.slice(2),root=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
for(const target of [source,database])assert.ok(path.resolve(target).startsWith(path.join(root,'.integration')+path.sep));
process.env.CHRONOSQL_WORKSPACE_DB=path.resolve(database);delete process.env.CHRONOSQL_ASSISTANT_CHECKPOINT_DB;
const load=relative=>import(pathToFileURL(path.join(source,'standalone',relative)).href);
const store=await load('server/assistantStore.js');
const {createCodingWorkspace}=await load('server/codingWorkspace.js');
const {ASSISTANT_CAPABILITIES}=await load('server/assistantCapabilities.js');
const {createPrimitiveAdapters,savePrimitiveRun}=await load('server/primitiveAgentAdapters.js');
const {compilePrimitiveAgent}=await load('server/primitiveAgentRuntime.js');
const {ConsiliumToolHost}=await load('server/assistantAgent.js');
const {codingAgent}=await load('shared/codingAgent.js');
const {compactCodingDefinition}=await load('shared/compactCodingAgent.js');
const candidate=path.join(path.dirname(database),'pending-candidate');fs.mkdirSync(candidate,{recursive:true});
const coding=createCodingWorkspace();coding.grant(candidate,true,false,'default');ASSISTANT_CAPABILITIES.push(...coding.tools);
const definition=compactCodingDefinition(codingAgent());definition.name='Migration pending approval protocol fixture';
definition.nodes.find(n=>n.id==='reason').settings.requirePlan=false;
const conversation=store.createConversation({workspaceId:'default',title:'Migration pending approval fixture'});
const request='Protocol fixture: preserve this pending directory-creation review without executing it.';
const message=store.addMessage(conversation.id,'user',request,'ai');
const turn=store.createAssistantTurn({conversationId:conversation.id,userMessageId:message.id,originalRequest:request,tasks:[]});
savePrimitiveRun(message.id,conversation.id,definition);
const adapters=createPrimitiveAdapters({definition,toolHost:new ConsiliumToolHost({})});
adapters.model=async()=>{const call={id:'migration-pending-action',name:'code.execute',arguments:{code:'const a=tools.action(0);return await tools.call(a.name,a.input);',authorizedCalls:[{name:'workspace.edit',arguments:{operation:'mkdir',path:'not-executed'}}]}};return {requests:[call],message:{role:'assistant',content:'',tool_calls:[{id:call.id,type:'function',function:{name:call.name,arguments:call.arguments}}]}};};
const checkpointer=SqliteSaver.fromConnString(store.assistantCheckpointDbPath());
try{
 const graph=compilePrimitiveAgent(definition,adapters,{checkpointer});
 const result=await graph.invoke({entry:{request,workspace:{mode:'code'}},variables:{},steps:0,identity:{workspaceId:'default',conversationId:conversation.id,userMessageId:message.id,turnId:turn.id,surface:'ai'}},{configurable:{thread_id:message.id},recursionLimit:100});
 assert.ok(result.__interrupt__?.length,'A real LangGraph approval checkpoint is required');
 const pending=store.getConversation(conversation.id).clarification;assert.equal(pending.status,'pending');
 assert.equal(fs.existsSync(path.join(candidate,'not-executed')),false);
 console.log(JSON.stringify({conversationId:conversation.id,executionId:message.id,clarificationId:pending.id,candidate,checkpoint:store.assistantCheckpointDbPath(),modelExecuted:false,mutationExecuted:false}));
}finally{coding.revoke();}
