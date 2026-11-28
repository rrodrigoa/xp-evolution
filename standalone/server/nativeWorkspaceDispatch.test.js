import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'native-workspace-dispatch-'));
process.env.LANGVISION_DATA_DIR=directory;process.env.LANGVISION_DB=path.join(directory,'workspace.sqlite');
process.env.CHRONOSQL_WORKSPACE_DB=process.env.LANGVISION_DB;
const {createMultiRootWorkspace}=await import('./multiRootWorkspace.js');
const {protectProjectToolCapabilities}=await import('./projectGrantGuard.js');
const {ASSISTANT_CAPABILITIES}=await import('./assistantCapabilities.js');
const {createPrimitiveAdapters,savePrimitiveRun}=await import('./primitiveAgentAdapters.js');
const {ConsiliumToolHost}=await import('./assistantAgent.js');
const {createConversation,getConversation,addMessage,createAssistantTurn,getAssistantClarification,resolveAssistantClarification,assistantDebugDatabase,assistantWorkspaceDbPath}=await import('./assistantStore.js');
const {codeModeSource}=await import('../shared/codeModeProtocol.js');
assert.equal(assistantWorkspaceDbPath(),path.join(directory,'workspace.sqlite'));
test('real persisted Code Mode dispatcher prepares approval previews and executes granted mkdir/write/read through the actual tool host',async()=>{
 const root=path.join(directory,'candidate');fs.mkdirSync(root);
 const workspaceId='project-11111111-1111-4111-8111-111111111111',coding=createMultiRootWorkspace();
 protectProjectToolCapabilities(coding.tools,(args,context)=>coding.authorization(args,context));ASSISTANT_CAPABILITIES.push(...coding.tools);
 coding.grant(root,true,false,workspaceId,'A');
 const names=[...coding.tools.map(t=>t.name),'code.execute'];
 const reason={id:'reason',handler:'llm',operationVersion:2,settings:{toolNames:names,requirePlan:false}};
 const node={id:'tools',handler:'tool',operationVersion:2,settings:{toolNames:names}};
 const approval={id:'approval',handler:'human',operationVersion:2,settings:{kind:'approval',requestsPath:'requests'}};
 const workflow={id:'native-preview-fixture',name:'Native preview integration fixture',schemaVersion:5,nodes:[reason,node,approval],edges:[],resources:{skills:[]}};
 const conversation=createConversation({workspaceId}),message=addMessage(conversation.id,'user','Protocol fixture: create and read candidate file');
 const turn=createAssistantTurn({conversationId:conversation.id,userMessageId:message.id,originalRequest:'Protocol fixture: create and read candidate file',tasks:[]});
 const state={identity:{workspaceId,conversationId:conversation.id,userMessageId:message.id,turnId:turn.id,surface:'ai'},native:{origin:'reason',observations:[]},entry:{workspace:{mode:'code'}},variables:{},steps:0};
 const config={signal:new AbortController().signal};
 const toolHost=new ConsiliumToolHost({});const adapters=createPrimitiveAdapters({definition:workflow,toolHost});savePrimitiveRun(message.id,conversation.id,workflow);
 let ordinal=0;
 async function execute(name,args){
  const request={id:'native-request-'+(++ordinal),name:'code.execute',arguments:{...(args.operation==='write'?{template:'apply_actions'}:{code:'const a=tools.action(0);return await tools.call(a.name,a.input);'}),authorizedCalls:[{name,arguments:args}]}};
  state.steps=ordinal;
  const context={node,workflow,state,config},prepared=await adapters.prepareTools([request],context);
  if(prepared.requiresApproval){const pending=await adapters.prepareHuman({requests:prepared.requests},{node:approval,workflow,state,config});assert.equal(getAssistantClarification(pending.id).presentation.actions[0].preview.source,codeModeSource(request.arguments));await adapters.resolveHuman(pending,'approve',{node:approval,state});}
  const output=await adapters.executeTools(prepared.requests,context);assert.equal(output.results[0].success,true,JSON.stringify(output.results[0]));return output.results[0];
 }
 try{
  const edit=coding.tools.find(t=>t.name==='workspace.edit');
  assert.equal(edit.preview({folderId:'A',operation:'mkdir',path:'tetris'},{identity:state.identity}).summary,'mkdir tetris');
  assert.throws(()=>edit.preview({folderId:'A',operation:'mkdir',path:'private'},{identity:{workspaceId:'other'}}),/another project|authorized/);
  await execute('workspace.edit',{folderId:'A',operation:'mkdir',path:'tetris'});assert.ok(fs.statSync(path.join(root,'tetris')).isDirectory());
  await execute('workspace.edit',{folderId:'A',operation:'write',path:'tetris/value.txt',contents:'Actual host dispatch'});
  const read=await execute('workspace.read',{folderId:'A',path:'tetris/value.txt'});
  assert.equal(read.result.observations[0].result.contents,'Actual host dispatch');
  assert.equal(fs.readFileSync(path.join(root,'tetris/value.txt'),'utf8'),'Actual host dispatch');
  const db=assistantDebugDatabase();assert.equal(db.prepare("SELECT count(*) n FROM ai_tool_calls WHERE conversation_id=? AND tool_name='workspace.edit' AND status='completed'").get(conversation.id).n,2);
  assert.equal(db.prepare("SELECT count(*) n FROM ai_primitive_calls WHERE execution_id=? AND status='failed'").get(message.id).n,0);
  state.steps=++ordinal;
  const late={id:'late-write',name:'code.execute',arguments:{template:'apply_actions',authorizedCalls:[{name:'workspace.edit',arguments:{folderId:'A',operation:'write',path:'tetris/not-written.txt',contents:'must not execute'}}]}};
  const context={node,workflow,state,config},prepared=await adapters.prepareTools([late],context);
  const pending=await adapters.prepareHuman({requests:prepared.requests},{node:approval,workflow,state,config});
  assert.equal(toolHost.cancel(conversation.id),true);assert.equal(getConversation(conversation.id).clarification,null);
  assert.equal(getAssistantClarification(pending.id).status,'canceled');
  assert.throws(()=>resolveAssistantClarification(pending.id,'approve'),/no longer pending/);
  await assert.rejects(adapters.resolveHuman(pending,'approve',{node:approval,state}),/no longer pending/);
  await assert.rejects(adapters.executeTools(prepared.requests,context),/canceled/);
  assert.equal(fs.existsSync(path.join(root,'tetris/not-written.txt')),false);
  assert.equal(fs.readFileSync(path.join(root,'tetris/value.txt'),'utf8'),'Actual host dispatch');
  assert.equal(db.prepare('SELECT approved FROM ai_primitive_calls WHERE execution_id=? AND request_id=?').get(message.id,late.id).approved,0);
 }catch(error){throw new Error(error.message,{cause:error});}
 finally{coding.revoke();for(const tool of coding.tools){const index=ASSISTANT_CAPABILITIES.indexOf(tool);if(index>=0)ASSISTANT_CAPABILITIES.splice(index,1);}}
});
