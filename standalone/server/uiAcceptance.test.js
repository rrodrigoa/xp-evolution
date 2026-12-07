import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {createUiAcceptance,pythonTestSummary,testFailureSummary} from './uiAcceptance.js';

test('RECOVERY-ADOPT-01: adopted recovery uses the persisted prompt without inventing a visible Send command',()=>{
 const db=new Database(':memory:'),conversation={id:'recovery-chat',workspaceId:'default',state:'interrupted',messages:[{id:'recovery-user',role:'user',content:'Exact original request',payload:{origin:'recovery'}}]},service=createUiAcceptance({db,agent:{turnControllers:new Map()},conversations:{get:id=>id===conversation.id?conversation:null}});try{db.prepare('INSERT INTO xp_ui_runs VALUES(?,?,?,?)').run('recovery-run','default',conversation.id,new Date().toISOString());const state=service.status('recovery-run');assert.equal(state.promptHash,createHash('sha256').update('Exact original request').digest('hex'));assert.equal(state.submissionObserved,true);assert.equal(state.submissionOrigin,'recovery-checkpoint');assert.equal(state.promptHashSource,'persisted-user-message');assert.equal(state.executionId,'recovery-user');assert.equal(state.commands.length,0);conversation.messages=[];const empty=service.status('recovery-run');assert.equal(empty.promptHash,null);assert.equal(empty.submissionObserved,false);}finally{db.close();}
});
test('Python evidence distinguishes passing assertions from zero-test or failing commands',()=>{
  assert.deepEqual(pythonTestSummary({stderr:'Ran 12 tests in 0.01s\n\nOK\n',exitCode:0,verified:true}),{framework:'unittest',count:12,passed:true});
  assert.equal(pythonTestSummary({stderr:'Ran 0 tests in 0.01s\n\nOK',exitCode:0,verified:true}).passed,false);
  assert.equal(pythonTestSummary({stdout:'12 passed in 0.1s',exitCode:1,verified:false}).passed,false);
  assert.equal(pythonTestSummary({stdout:'hello',exitCode:0,verified:true}).passed,false);
  assert.deepEqual(testFailureSummary({stderr:'FAIL: test_rotation (tests.Test)\nAssertionError: password=never exported\n'}),{tests:['test_rotation'],exceptionTypes:['AssertionError']});
});
test('UI acceptance queues visible actions without invoking agent; rejects stale approval, mismatched project, duplicate and forged acknowledgement',async()=>{
  const db=new Database(':memory:');
  db.exec('CREATE TABLE ai_execution_spans(execution_id TEXT,id TEXT,kind TEXT,name TEXT,status TEXT,started_at TEXT,ended_at TEXT,metadata_json TEXT);');
  db.exec('CREATE TABLE ai_primitive_runs(conversation_id TEXT,execution_id TEXT); CREATE TABLE ai_primitive_calls(execution_id TEXT,request_json TEXT,result_json TEXT,status TEXT);');
  db.prepare('INSERT INTO ai_primitive_runs VALUES(?,?)').run('conversation-test','actual-execution');
  db.prepare('INSERT INTO ai_primitive_calls VALUES(?,?,?,?)').run('actual-execution',JSON.stringify({id:'receipt',name:'workspace.read',arguments:{secret:'never exported'}}),JSON.stringify({success:true,result:{secret:'never exported'}}),'completed');
  const conversation={id:'conversation-test',workspaceId:'default',state:'idle',messages:[{id:'actual-execution',role:'user',content:'Build Tetris'},{id:'old-final',role:'assistant',content:'Old success',payload:{finalAnswer:true,userMessageId:'actual-execution'}}],clarification:{id:'review-1',presentation:{actions:[]}}};
  let created=0;
  const service=createUiAcceptance({db,agent:{turnControllers:new Map(),submit(){assert.fail('Hidden submit');},clarify(){assert.fail('Hidden decision');}},conversations:{get:id=>id===conversation.id?conversation:null,create:()=>{created++;return conversation;}}});
  const app=express();app.use(express.json());app.use(service.router);
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const post=async(path,body)=>{const r=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  try{
    const start=await post('/runs',{workspaceId:'default',prompt:'Build Tetris'});
    assert.equal(start.status,202);assert.equal(created,1);assert.equal(start.data.uiConnected,false);
    assert.match(start.data.promptHash,/^[0-9a-f]{64}$/);
    assert.equal(start.data.executionId,null);assert.equal(start.data.submissionObserved,false);assert.equal(start.data.final,null);assert.equal(start.data.toolReceipts.total,0);assert.ok(!JSON.stringify(start.data).includes('never exported'));
    const queued=db.prepare('SELECT * FROM xp_ui_commands').get();assert.equal(queued.status,'queued');assert.equal(queued.kind,'start');
    assert.equal((await post('/runs/'+start.data.id+'/decision',{clarificationId:'old',response:'approve'})).status,409);
    assert.equal((await post('/runs/'+start.data.id+'/decision',{clarificationId:'review-1',response:'approve'})).status,409);
    assert.equal((await post('/ui/ack',{commandId:queued.id,sessionId:'forged',ok:true})).status,409);
    assert.equal((await post('/runs',{workspaceId:'project-00000000-0000-0000-0000-000000000000',conversationId:conversation.id})).status,403);
    // Actual SSE dispatch, no replay after reconnect, only the assigned session can ack.
    const controller=new AbortController();
    const stream=await fetch(base+'/ui/events?sessionId=visible',{signal:controller.signal});
    assert.equal(db.prepare('SELECT status FROM xp_ui_commands').get().status,'queued');
    await post('/ui/state',{sessionId:'visible',workspaceId:'default',visible:false});
    assert.equal(db.prepare('SELECT status FROM xp_ui_commands').get().status,'queued');
    await post('/ui/state',{sessionId:'visible',workspaceId:'default',visible:true});
    const reader=stream.body.getReader();let data='';while(!data.includes('event: command'))data+=new TextDecoder().decode((await reader.read()).value);
    assert.match(data,/Build Tetris/);assert.equal(db.prepare('SELECT status FROM xp_ui_commands').get().status,'dispatched');
    conversation.messages.push({id:'new-execution',role:'user',content:'Build Tetris'});
    db.prepare('INSERT INTO ai_primitive_runs VALUES(?,?)').run(conversation.id,'new-execution');
    conversation.messages.push({id:'plan-current',role:'assistant',payload:{userMessageId:'new-execution',messageKind:'code-changes',changes:[{id:'tests',title:'Write tests',path:'tests/test_game.py',status:'active'}]}});
    db.prepare('INSERT INTO ai_primitive_calls VALUES(?,?,?,?)').run('new-execution',JSON.stringify({id:'new-receipt',name:'workspace.read',arguments:{path:'tests/test_game.py'}}),JSON.stringify({success:true,result:{contents:'never exported'}}),'completed');
    const observed=await (await fetch(base+'/runs/'+start.data.id)).json();
    assert.equal((await post('/runs/'+start.data.id+'/verify?workspaceId=foreign',{slice:'full'})).status,403);
    assert.equal(observed.submissionObserved,true);assert.equal(observed.executionId,'new-execution');assert.equal(observed.final,null);assert.equal(observed.toolReceipts.total,1);assert.equal(observed.toolReceipts.last[0].success,true);assert.ok(!JSON.stringify(observed).includes('never exported'));
    assert.equal(observed.currentChange.path,'tests/test_game.py');
    assert.equal(observed.promptHash,start.data.promptHash);
    db.prepare('INSERT INTO ai_primitive_calls VALUES(?,?,?,?)').run('new-execution',JSON.stringify({id:'source',name:'web.fetch',arguments:{url:'https://example.com'}}),JSON.stringify({success:true,result:{url:'https://example.com',text:'untrusted source body',truncated:true}}),'completed');
    const evidence=await (await fetch(base+'/runs/'+start.data.id+'/evidence')).json();
    assert.equal(evidence.receipts[0].path,'tests/test_game.py');assert.equal(evidence.receipts[0].characters,14);assert.ok(!JSON.stringify(evidence).includes('never exported'));
    const source=evidence.receipts.find(r=>r.requestId==='source').source;
    assert.equal(source.url,'https://example.com');assert.match(source.textSha256,/^[0-9a-f]{64}$/);assert.equal(source.truncated,true);assert.ok(!JSON.stringify(evidence).includes('untrusted source body'));
    db.prepare('INSERT INTO ai_execution_spans VALUES(?,?,?,?,?,?,?,?)').run('new-execution','model-1','model','Inkling','completed','now','later',JSON.stringify({usage:{prompt_tokens:42},thinking:'private model content',rawBody:'secret body'}));
    const diagnostics=await (await fetch(base+'/runs/'+start.data.id+'/diagnostics?kind=model&limit=1')).json();
    assert.equal(diagnostics.spans.length,1);assert.equal(diagnostics.spans[0].usage.prompt_tokens,42);
    assert.ok(!JSON.stringify(diagnostics).includes('private model content'));assert.ok(!JSON.stringify(diagnostics).includes('secret body'));
    assert.equal((await fetch(base+'/runs/'+start.data.id+'/diagnostics?kind=invalid')).status,400);
    db.prepare('INSERT INTO ai_execution_spans VALUES(?,?,?,?,?,?,?,?)').run('new-execution','decision-1','decision','finish_step -> begin','failed','now','later',JSON.stringify({missingFields:['evidenceReferences'],evidenceReferenceCount:null,error:'private rejected body'}));
    const decision=await (await fetch(base+'/runs/'+start.data.id+'/diagnostics?kind=decision&limit=1')).json();
    assert.deepEqual(decision.spans[0].missingFields,['evidenceReferences']);assert.ok(!JSON.stringify(decision).includes('private rejected body'));
    controller.abort();
    const reconnect=new AbortController(),again=await fetch(base+'/ui/events?sessionId=visible',{signal:reconnect.signal});
    const againReader=again.body.getReader();const connected=new TextDecoder().decode((await againReader.read()).value);
    assert.match(connected,/event: connected/);assert.doesNotMatch(connected,/event: command/);
    await post('/ui/state',{sessionId:'visible',workspaceId:'default',visible:true});
    const replay=await Promise.race([againReader.read().then(r=>new TextDecoder().decode(r.value)),new Promise(resolve=>setTimeout(()=>resolve(null),60))]);
    assert.equal(replay,null,'A dispatched submission must never be replayed after reconnect');reconnect.abort();
    assert.equal((await post('/ui/ack',{commandId:queued.id,sessionId:'forged',ok:true})).status,409);
    assert.equal((await post('/ui/ack',{commandId:queued.id,sessionId:'visible',conversationId:conversation.id,ok:true})).status,200);
    assert.equal(db.prepare('SELECT status FROM xp_ui_commands').get().status,'applied');controller.abort();
    assert.equal((await post('/runs/'+start.data.id+'/decision',{clarificationId:'review-1',response:'approve'})).status,202);
    conversation.clarification=null;
    assert.equal((await post('/runs/'+start.data.id+'/cancel',{})).status,202);
    assert.equal(db.prepare("SELECT count(*) AS n FROM xp_ui_commands WHERE status='queued'").get().n,0);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.close();}
});
