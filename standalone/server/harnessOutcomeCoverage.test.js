import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {createHarnessFailureObserver} from './harnessFailureObserver.js';
test('actual source/contract manifests and parsed GGUF fields persist as typed immutable run metadata',async()=>{
 const {runtimeSourceManifest,toolContractManifest}=await import('./runtimeSourceManifest.js');
 const db=new Database(':memory:');try{
  const observer=createHarnessFailureObserver({db,validate:()=>[]}),source=await runtimeSourceManifest();
  assert.ok(source.files.length>50);assert.match(source.sha256,/^[a-f0-9]{64}$/);
  const modelArtifact={sha256:'a'.repeat(64),size:123,metadata:{version:3,fields:{'general.architecture':'inkling2_loop'}}};
  const tools=toolContractManifest([{name:'workspace.read',version:1,risk:'read',schema:{type:'object'}}]);
  observer.recordRun({workspaceId:'p',runId:'manifest-run',workflow:{definition:{schemaVersion:5}},profile:{model:'inkling-2-mini'},modelArtifact,sourceManifest:source,toolManifest:tools});
  const run=observer.ledger.get('p','ExecutionRun','manifest-run').record;
  assert.equal(run.modelHash,modelArtifact.sha256);assert.equal(run.sourceManifest.sha256,source.sha256);assert.equal(run.toolManifest[0].name,'workspace.read');
  assert.equal(run.inferenceSettings.seed,42);assert.equal(run.workspaceSnapshot,null);
 }finally{db.close();}
});
test('native SQLite outcome backfill retains early receipts past diagnosis window and retries are immutable',async()=>{
 const db=new Database(':memory:');
 try{
  const observer=createHarnessFailureObserver({db,validate:()=>[]});
  db.exec('CREATE TABLE ai_primitive_calls(execution_id TEXT,request_id TEXT,request_json TEXT,result_json TEXT,status TEXT)');
  const insert=db.prepare('INSERT INTO ai_primitive_calls VALUES(?,?,?,?,?)');
  for(let i=0;i<120;i++)insert.run('long-run','request-'+i,JSON.stringify({name:'workspace.read',arguments:{private:'do not export'}}),JSON.stringify({success:i%2===0,result:{contents:'secret source body'},errorCode:i===119?'EXECUTION_CANCELED':i%2===0?null:'READ_FAILURE'}),i===119?'canceled':i%2===0?'completed':'failed');
  const opts={workspaceId:'p',runId:'long-run',workflow:{definition:{nodes:[],edges:[],resources:{skills:[]}}},outcome:'answered'};
  await observer.observe(opts);
  let events=observer.ledger.list('p',{kind:'ExecutionEvent',runId:'long-run',limit:1000});
  assert.equal(events.length,121);assert.equal(events.filter(e=>e.record.kind==='tool-outcome').length,120);
  assert.equal(events.filter(e=>e.record.kind==='tool-outcome'&&e.record.outcome==='failed').length,59);
  assert.equal(events.filter(e=>e.record.kind==='tool-outcome'&&e.record.outcome==='canceled').length,1);
  const page=observer.ledger.queryPage('p',{kind:'ExecutionEvent',runId:'long-run',limit:20});
  assert.equal(page.records.length,20);assert.ok(page.nextCursor>0);assert.equal(page.truncated,true);
  const next=observer.ledger.queryPage('p',{kind:'ExecutionEvent',runId:'long-run',limit:20,cursor:page.nextCursor});
  assert.equal(next.records.length,20);assert.ok(!next.records.some(record=>page.records.some(previous=>previous.recordId===record.recordId)));
  assert.ok(!JSON.stringify(events).includes('secret source body'));assert.ok(!JSON.stringify(events).includes('do not export'));
  assert.equal(observer.ledger.list('other',{limit:1000}).length,0);
  await observer.observe(opts);assert.equal(observer.ledger.list('p',{limit:1000}).length,122);
  const reconstructed=observer.ledger.get('p','ExecutionRun','long-run').record;
  assert.equal(reconstructed.startedAt,null);assert.equal(reconstructed.modelHash,null);assert.equal(reconstructed.inferenceSettings.seed,null);assert.equal(reconstructed.manifestStatus,'reconstructed-from-outcome-only');
  const before=observer.recordToolOutcome({workspaceId:'p',runId:'long-run',requestId:'request-0',toolName:'workspace.read',success:true});
  assert.equal(before.sha256,events.find(e=>e.record.sourceReceipt==='request-0').sha256);
  assert.throws(()=>observer.recordToolOutcome({workspaceId:'p',runId:'long-run',requestId:'request-0',toolName:'workspace.read',success:false}),/Conflicting/);
 }finally{db.close();}
});
