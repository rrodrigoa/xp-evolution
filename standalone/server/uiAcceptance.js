import {randomUUID,createHash} from 'node:crypto';
import {Router} from 'express';
import {createConversation,getConversation} from './assistantStore.js';
import {codeModeSource} from '../shared/codeModeProtocol.js';
import {conversationModelUsage} from './assistantSpans.js';
import {workspaceRunEvidence} from './workspaceRunEvidence.js';
import {adoptedPromptIdentity} from './acceptancePromptIdentity.js';
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status})};
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x);
function programMetadata(args){try{const source=codeModeSource(args);return {characters:source.length,sourceKind:args.template?'host-template':'provided-code',sha256:createHash('sha256').update(source).digest('hex')};}catch{return {characters:null,sourceKind:'unavailable',sha256:null};}}
export function pythonTestSummary(result){
  const {testEvidence}=workspaceRunEvidence(result);
  return {framework:testEvidence.framework,count:testEvidence.count,passed:result?.verified===true&&testEvidence.status==='reported-passed'};
}
export function testFailureSummary(result){
 const text=String(result?.stdout??'')+'\n'+String(result?.stderr??'');
 return {tests:[...text.matchAll(/^(?:FAIL|ERROR): ([A-Za-z_][\w.]*)\b/gm)].slice(0,12).map(m=>m[1]),
  exceptionTypes:[...new Set([...text.matchAll(/^([A-Za-z_][\w.]*(?:Error|Exception)):/gm)].map(m=>m[1]))].slice(0,8)};
}
export function createUiAcceptance({db,agent,verification=null,recovery=null,conversations={create:createConversation,get:getConversation}}){
  const getConversation=conversations.get,createConversation=conversations.create;
  db.exec(`CREATE TABLE IF NOT EXISTS xp_ui_runs(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,conversation_id TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS xp_ui_commands(id TEXT PRIMARY KEY,run_id TEXT NOT NULL,kind TEXT NOT NULL,payload_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued',session_id TEXT,ack_json TEXT,created_at TEXT NOT NULL);`);
  const clients=new Map();
  const latestUser=conversationId=>{
    try{return db.prepare("SELECT message_id AS id,content,created_at AS createdAt FROM ai_messages WHERE conversation_id=? AND role='user' ORDER BY sequence DESC LIMIT 1").get(conversationId)??null;}catch{return getConversation(conversationId)?.messages.findLast(m=>m.role==='user')??null;}
  };
  const run=id=>{const row=db.prepare('SELECT * FROM xp_ui_runs WHERE id=?').get(id);if(!row)fail('Run not found.',404);return row;};
  function flush(){
    // One visible driver at a time, including across tabs and projects.
    if([...clients.values()].some(c=>c.busy))return;
    const available=[...clients.values()].filter(c=>!c.busy&&c.state?.visible===true&&Date.now()-Date.parse(c.state.at)<5000);
    for(const command of db.prepare("SELECT * FROM xp_ui_commands WHERE status='queued' ORDER BY rowid").all()){
      const payload=JSON.parse(command.payload_json);
      // Wait for the operator's matching visible project. Never hijack an
      // unrelated project's active page or in-flight work.
      const matching=available.filter(c=>c.state.workspaceId===payload.workspaceId&&(!c.state.loading||command.kind==='cancel'&&c.state.conversationId===payload.conversationId));
      const client=matching.find(c=>c.state.conversationId===payload.conversationId)??matching[0];
      if(!client)continue;
      client.busy=true;
      db.prepare("UPDATE xp_ui_commands SET status='dispatched',session_id=? WHERE id=? AND status='queued'").run(client.id,command.id);
      client.res.write(`event: command\ndata: ${JSON.stringify({id:command.id,runId:command.run_id,kind:command.kind,...JSON.parse(command.payload_json)})}\n\n`);
      break; // One command globally; wait for its acknowledgement before another.
    }
  }
  function enqueue(id,kind,payload){
    if(db.prepare("SELECT count(*) AS n FROM xp_ui_commands WHERE status='queued'").get().n>=32)fail('UI command queue is full.',429);
    const row=run(id);
    if(db.prepare("SELECT 1 FROM xp_ui_commands c JOIN xp_ui_runs r ON r.id=c.run_id WHERE r.conversation_id=? AND c.status IN ('queued','dispatched')").get(row.conversation_id))fail('A UI command is already pending for this conversation.');
    const commandId='command-'+randomUUID();
    if(kind==='start')payload={...payload,baselineUserMessageId:latestUser(row.conversation_id)?.id??null};
    db.prepare('INSERT INTO xp_ui_commands(id,run_id,kind,payload_json,created_at) VALUES(?,?,?,?,?)').run(commandId,id,kind,JSON.stringify(payload),new Date().toISOString());flush();return commandId;
  }
  function status(id){
    const row=run(id),conversation=getConversation(row.conversation_id);
    if(!conversation||conversation.workspaceId!==row.workspace_id)fail('Run conversation is unavailable.',404);
    let execution=conversation.messages.findLast(m=>m.role==='user')?.id;
    try{execution=db.prepare('SELECT execution_id FROM ai_primitive_runs WHERE conversation_id=? ORDER BY rowid DESC LIMIT 1').get(row.conversation_id)?.execution_id??execution;}catch{}
    const user=latestUser(row.conversation_id);
    const start=db.prepare("SELECT payload_json,created_at FROM xp_ui_commands WHERE run_id=? AND kind='start' ORDER BY rowid DESC LIMIT 1").get(id);
    let submissionObserved=true,promptHash=null,submissionOrigin='unavailable';
    if(start){const payload=JSON.parse(start.payload_json);promptHash=createHash('sha256').update(payload.prompt).digest('hex');submissionObserved=Boolean(user&&user.content?.trim()===payload.prompt?.trim()&&
      (Object.hasOwn(payload,'baselineUserMessageId')?user.id!==payload.baselineUserMessageId:user.createdAt>=start.created_at));}
    else{const persistedUser=conversation.messages.find(message=>message.id===user?.id),adopted=adoptedPromptIdentity(user,persistedUser?.payload?.origin);submissionObserved=adopted.submissionObserved;promptHash=adopted.promptHash;submissionOrigin=adopted.submissionOrigin;}
    if(!submissionObserved)execution=null;
    else if(user)execution=user.id;
    let receipts=[],counts={total:0,failed:0};try{
      counts=db.prepare("SELECT count(*) AS total,COALESCE(sum(status='failed'),0) AS failed FROM ai_primitive_calls WHERE execution_id=?").get(execution??'');
      receipts=db.prepare("SELECT json_extract(request_json,'$.id') AS requestId,json_extract(request_json,'$.name') AS name,status,json_extract(result_json,'$.success') AS success,substr(json_extract(result_json,'$.error'),1,500) AS error FROM ai_primitive_calls WHERE execution_id=? ORDER BY rowid DESC LIMIT 4").all(execution??'').map(r=>({requestId:r.requestId,name:r.name,status:r.status,...(r.success!==null?{success:Boolean(r.success)}:{}),...(r.error?{error:r.error}:{})}));
    }catch{}
    const commands=db.prepare('SELECT id,kind,status,session_id,ack_json FROM xp_ui_commands WHERE run_id=? ORDER BY rowid DESC LIMIT 3').all(id).map(c=>({id:c.id,kind:c.kind,status:c.status,uiSessionId:c.session_id,ack:c.ack_json?JSON.parse(c.ack_json):null}));
    const final=execution?conversation.messages.findLast(m=>m.payload?.userMessageId===execution&&(m.payload?.finalAnswer||(['failed','canceled'].includes(conversation.state)&&m.payload?.error&&m.payload?.messageKind!=='code-mode'))):null;
    const changes=execution?conversation.messages.findLast(m=>m.payload?.userMessageId===execution&&m.payload?.messageKind==='code-changes')?.payload?.changes:[];
    const activeChange=changes?.find(c=>c.status==='active');
    return {id,workspaceId:row.workspace_id,conversationId:row.conversation_id,state:conversation.state,running:agent.turnControllers.has(row.conversation_id),executionId:execution??null,
      node:agent.activeNode?.(row.conversation_id)??null,model:agent.activity?.(row.conversation_id)?{active:true}:null,
      uiConnected:clients.size>0,submissionObserved,promptHash,submissionOrigin:start?'visible-ui-request':submissionOrigin,promptHashSource:start?'queued-visible-prompt':user?'persisted-user-message':'unavailable',commands,toolReceipts:{...counts,last:receipts},
      currentChange:activeChange?{id:activeChange.id,title:activeChange.title,path:activeChange.path}:null,
      approval:conversation.clarification?{id:conversation.clarification.id,kind:conversation.clarification.presentation?.kind,actions:conversation.clarification.presentation?.actions?.map(a=>({name:a.name,requestId:a.requestId,capabilities:a.preview?.authorizedCalls?.map(c=>({name:c.name,...(c.name==='workspace.edit'?{operation:c.arguments.operation,path:c.arguments.path}:{})}))}))??[]}:null,
      final:final?{error:Boolean(final.payload?.error),text:String(final.content).slice(0,2400)}:null};
  }
  const router=Router(),wrap=fn=>async(req,res)=>{try{await fn(req,res)}catch(e){res.status(e.status??422).json({error:e.message})}};
  router.get('/ui/sessions',(_req,res)=>res.json({sessions:[...clients.values()].map(c=>({id:c.id,busy:c.busy,state:c.state??null}))}));
  router.get('/ui/events',wrap((req,res)=>{
    const id=req.query.sessionId;if(!validId(id))fail('Valid UI session ID required.',400);
    res.set({'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});res.flushHeaders();
    // Dispatched commands are never replayed on reconnect: submission may have executed.
    const client={id,res,busy:false,state:null};clients.set(id,client);
    res.write(`event: connected\ndata: ${JSON.stringify({sessionId:id})}\n\n`);flush();
    const timer=setInterval(()=>res.write(': heartbeat\n\n'),15000);
    req.on('close',()=>{clearInterval(timer);if(clients.get(id)===client)clients.delete(id)});
  }));
  router.post('/ui/state',wrap((req,res)=>{
    const client=clients.get(req.body?.sessionId);if(!client)fail('UI session disconnected.');
    const {workspaceId,conversationId,view,loading,visible}=req.body;
    client.state={workspaceId,conversationId,view:String(view??'').slice(0,60),loading:Boolean(loading),visible:visible===true,at:new Date().toISOString()};res.json({ok:true});flush();
  }));
  router.post('/ui/ack',wrap((req,res)=>{
    const {commandId,sessionId,ok,error,conversationId,phase}=req.body??{};
    const command=db.prepare('SELECT * FROM xp_ui_commands WHERE id=?').get(commandId);
    if(!command||command.session_id!==sessionId||command.status!=='dispatched')fail('UI acknowledgement does not match the dispatched command.');
    const row=run(command.run_id);if(conversationId&&conversationId!==row.conversation_id)fail('UI acknowledgement belongs to a different conversation.');
    db.prepare('UPDATE xp_ui_commands SET status=?,ack_json=? WHERE id=?').run(ok===true?'applied':'failed',JSON.stringify({ok:ok===true,phase:String(phase??'').slice(0,80),error:error?String(error).slice(0,600):null,at:new Date().toISOString()}),commandId);
    const client=clients.get(sessionId);if(client)client.busy=false;res.json({ok:true});flush();
  }));
  router.post('/runs',wrap((req,res)=>{
    const {workspaceId,conversationId,prompt:rawPrompt}=req.body??{};
    const prompt=typeof rawPrompt==='string'?rawPrompt.replace(/\r\n?/g,'\n'):rawPrompt;
    if(typeof workspaceId!=='string'||!/^(default|project-[0-9a-f-]{36})$/.test(workspaceId))fail('Valid project ID required.',400);
    if(prompt!==undefined&&(typeof prompt!=='string'||!prompt.trim()||prompt.length>32000))fail('Prompt must contain 1–32000 characters.',400);
    let conversation=conversationId?getConversation(conversationId):null;
    if(conversationId&&(!conversation||conversation.workspaceId!==workspaceId))fail('Conversation project mismatch.',403);
    if(!conversation){if(!prompt)fail('A new run needs a prompt.',400);conversation=createConversation({workspaceId,surface:'ai',title:prompt.slice(0,80)});}
    if(prompt&&agent.turnControllers.has(conversation.id))fail('Conversation is already running.');
    if(req.body.protectedVerification){
      if(!verification)fail('Protected verification is unavailable.',503);
      const {suiteId,folderId,operatorConsent}=req.body.protectedVerification;
      verification.register({workspaceId,conversationId:conversation.id,suiteId,folderId,operatorConsent});
    }
    const id='acceptance-'+randomUUID();db.prepare('INSERT INTO xp_ui_runs VALUES(?,?,?,?)').run(id,workspaceId,conversation.id,new Date().toISOString());
    enqueue(id,prompt?'start':'show',{workspaceId,conversationId:conversation.id,...(prompt?{prompt}: {})});
    res.status(202).json(status(id));
  }));
  router.get('/runs/:id',wrap((req,res)=>res.json(status(req.params.id))));
  router.get('/runs/:id/diagnostics',wrap((req,res)=>{
    const snapshot=status(req.params.id);
    const kind=req.query.kind??'all',limit=Math.max(1,Math.min(64,Math.floor(Number(req.query.limit)||16)));
    if(!['all','model','tool','preparation','decision','failure'].includes(kind))fail('Unknown diagnostic kind.',400);
    const spans=db.prepare("SELECT id,kind,name,status,started_at,ended_at,metadata_json FROM ai_execution_spans WHERE execution_id=? AND (?='all' OR kind=? OR (?='failure' AND status='failed')) ORDER BY rowid DESC LIMIT ?").all(snapshot.executionId??'',kind,kind,kind,limit).map(s=>{
      const m=JSON.parse(s.metadata_json);return {id:s.id,kind:s.kind,name:s.name,status:s.status,startedAt:s.started_at,endedAt:s.ended_at,
        ...Object.fromEntries(['usage','finishReason','contextBudget','sampling','toolCallCount','contentChars','thinkingChars','durationMs','httpStatus','model','context','checkpoint','missingFields','evidenceReferenceCount','edgeId','nextNodeId'].filter(k=>m[k]!==undefined).map(k=>[k,m[k]]))};});
    res.json({executionId:snapshot.executionId,spans,toolReceipts:snapshot.toolReceipts});
  }));
  router.get('/runs/:id/evidence',wrap((req,res)=>{
    const snapshot=status(req.params.id),conversation=getConversation(snapshot.conversationId);
    const rows=db.prepare('SELECT request_json,result_json,status FROM ai_primitive_calls WHERE execution_id=? ORDER BY rowid LIMIT 2000').all(snapshot.executionId??'');
    let tasks=[];
    const receipts=rows.map(row=>{const q=JSON.parse(row.request_json),r=JSON.parse(row.result_json??'null');if(q.name==='agent.report_progress'&&r?.success)tasks=r.result?.tasks??tasks;return {requestId:q.id,name:q.name,status:row.status,success:r?.success,
      ...(q.name==='workspace.edit'?{operation:q.arguments.operation,path:q.arguments.path,sha256:r?.result?.sha256}:{}),
      ...(q.name==='workspace.read'?{path:q.arguments?.path,characters:typeof r?.result?.contents==='string'?r.result.contents.length:0}:{}),
      ...(q.name==='workspace.search'?{matches:r?.result?.matches?.length??0}:{}),
      ...(q.name==='code.execute'?{program:{...programMetadata(q.arguments),authorizedTools:(q.arguments?.authorizedCalls??[]).map(c=>c.name),outputType:Array.isArray(r?.result?.output)?'array':typeof r?.result?.output,...(Array.isArray(r?.result?.output)?{outputItems:r.result.output.length}:{})}}:{}),
      ...(q.name==='workspace.run'?{verified:r?.result?.verified===true,exitCode:r?.result?.exitCode,testSummary:pythonTestSummary(r?.result),...(!r?.success||r?.result?.verified===false?{testFailures:testFailureSummary(r?.result)}:{})}:{}),
      ...(r?.success&&q.name==='web.fetch'&&typeof r.result?.text==='string'?{source:{url:r.result.url,characters:r.result.text.length,textSha256:createHash('sha256').update(r.result.text).digest('hex'),truncated:r.result.truncated===true}}:{}),
      ...(r?.error?{error:String(r.error).slice(0,500)}:{})};});
    res.json({executionId:snapshot.executionId,receipts,tasks,truncated:rows.length===2000});
  }));
  router.post('/runs/:id/message',wrap((req,res)=>{
    const row=run(req.params.id),prompt=req.body?.prompt;
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>32000)fail('Prompt must contain 1–32000 characters.',400);
    if(agent.turnControllers.has(row.conversation_id))fail('Conversation is already running.');
    enqueue(row.id,'start',{workspaceId:row.workspace_id,conversationId:row.conversation_id,prompt:prompt.replace(/\r\n?/g,'\n')});res.status(202).json(status(row.id));
  }));
  router.get('/runs/:id/approval',wrap((req,res)=>{const row=run(req.params.id);res.json({approval:getConversation(row.conversation_id)?.clarification??null});}));
  router.get('/runs/:id/usage',wrap((req,res)=>{const row=run(req.params.id);res.json(conversationModelUsage(row.workspace_id,row.conversation_id));}));
  router.get('/runs/:id/progress',wrap((req,res)=>{const row=run(req.params.id);if(!recovery)fail('Recovery supervision is unavailable.',503);res.json(recovery.conversationProgress(row.workspace_id,row.conversation_id));}));
  router.post('/runs/:id/verify',wrap(async(req,res)=>{const row=run(req.params.id);if(req.query.workspaceId!==undefined&&req.query.workspaceId!==row.workspace_id)fail('Acceptance run belongs to another project.',403);if(!verification)fail('Protected verification is unavailable.',503);if(Object.keys(req.body??{}).some(key=>key!=='slice'))fail('Only a registered slice may be selected.',400);res.json(await verification.verifySlice({workspaceId:row.workspace_id,conversationId:row.conversation_id},req.body.slice));}));
  router.post('/runs/:id/decision',wrap((req,res)=>{
    const row=run(req.params.id),conversation=getConversation(row.conversation_id),{clarificationId,response}=req.body??{};
    if(conversation?.clarification?.id!==clarificationId)fail('Approval changed; review the current card before responding.');
    if(!['approve','deny'].includes(response))fail('Decision must be approve or deny.',400);
    enqueue(row.id,'decision',{workspaceId:row.workspace_id,conversationId:row.conversation_id,clarificationId,response});res.status(202).json(status(row.id));
  }));
  router.post('/runs/:id/cancel',wrap((req,res)=>{
    const row=run(req.params.id);
    db.prepare("UPDATE xp_ui_commands SET status='canceled' WHERE run_id=? AND status='queued'").run(row.id);
    if(agent.turnControllers.has(row.conversation_id)||getConversation(row.conversation_id)?.clarification)enqueue(row.id,'cancel',{workspaceId:row.workspace_id,conversationId:row.conversation_id});
    res.status(202).json(status(row.id));
  }));
  router.post('/runs/:id/show',wrap((req,res)=>{const row=run(req.params.id);enqueue(row.id,'show',{workspaceId:row.workspace_id,conversationId:row.conversation_id});res.status(202).json(status(row.id));}));
  router.post('/runs/:id/checkpoint',wrap((req,res)=>{const row=run(req.params.id);if(!recovery)fail('Checkpoint service unavailable.',503);const detail=recovery.inspect(row.workspace_id,req.body?.checkpointId);if(!recovery.belongsToConversation(row.workspace_id,row.conversation_id,detail.id))fail('Checkpoint belongs to another conversation.',403);enqueue(row.id,'checkpoint',{workspaceId:row.workspace_id,conversationId:row.conversation_id,checkpointId:detail.id});res.status(202).json(status(row.id));}));
  return {router,status};
}
