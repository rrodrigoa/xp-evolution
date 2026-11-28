import assert from 'node:assert/strict';
import express from 'express';
import Database from 'better-sqlite3';
// Optional module override is used only by the independent negative-control runner.
export async function verifyUiProjectDispatch(moduleUrl=new URL('../server/uiAcceptance.js',import.meta.url)){
 const {createUiAcceptance}=await import(moduleUrl.href);
 const db=new Database(':memory:');
 const project='project-11111111-1111-4111-8111-111111111111';
 const conversation={id:'dispatch-conversation',workspaceId:project,state:'idle',messages:[]};
 const service=createUiAcceptance({db,agent:{turnControllers:new Map(),submit(){assert.fail('Hidden submission');}},conversations:{get:()=>conversation,create:()=>conversation}});
 const app=express();app.use(express.json());app.use(service.router);
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const base='http://127.0.0.1:'+server.address().port,controllers=[];
 let assertions=0;const equal=(...args)=>{assertions++;assert.equal(...args);};
 const post=async(route,body)=>{const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});equal(r.ok,true);return r.json();};
 async function connect(id,workspaceId){
  const controller=new AbortController();controllers.push(controller);
  const response=await fetch(base+'/ui/events?sessionId='+id,{signal:controller.signal});
  const reader=response.body.getReader();await reader.read();
  await post('/ui/state',{sessionId:id,workspaceId,visible:true,loading:false});return reader;
 }
 try{
  await connect('unrelated-first','default');
  const run=await post('/runs',{workspaceId:project,prompt:'Develop and test the game'});
  let command=db.prepare('SELECT * FROM xp_ui_commands WHERE run_id=?').get(run.id);
  equal(command.status,'queued','Unrelated visible tab must not switch projects and revoke the new grant');
  const reader=await connect('matching-project',project);
  command=db.prepare('SELECT * FROM xp_ui_commands WHERE run_id=?').get(run.id);
  equal(command.session_id,'matching-project');equal(command.status,'dispatched');
  const event=new TextDecoder().decode((await reader.read()).value);equal(event.includes(command.id),true);
  await post('/ui/ack',{sessionId:'matching-project',commandId:command.id,conversationId:conversation.id,ok:true});
  // A running matching conversation must still receive Stop.
  await post('/ui/state',{sessionId:'matching-project',workspaceId:project,conversationId:conversation.id,visible:true,loading:true});
  // Create a queued show command while loading; it must wait, never use the other tab.
  await post('/runs/'+run.id+'/show',{});
  equal(db.prepare("SELECT status FROM xp_ui_commands WHERE kind='show'").get().status,'queued');
  return {caseId:'ui-project-dispatch',passed:true,assertions};
 }finally{for(const controller of controllers)controller.abort();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close();}
}
