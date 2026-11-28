import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {createExecutionIntelligenceStore} from './executionIntelligenceStore.js';
const event={eventId:'e1',runId:'r1',kind:'tool',timestamp:'2026-11-26T00:00:00Z',outcome:'failed'};
const run=runId=>({runId,taskId:runId,graphHash:'a'.repeat(64),modelHash:null,inferenceSettings:{},runtimeVersion:process.version,workspaceSnapshot:null,startedAt:null,status:'fixture',budget:null});
test('actual SQLite: idempotence, conflicts, workspace isolation and store reinitialization',()=>{
  const db=new DatabaseSync(':memory:');try{const store=createExecutionIntelligenceStore(db);const identity={workspaceId:'a',author:'codex'};store.record('ExecutionRun',run('r1'),identity);const a=store.record('ExecutionEvent',event,identity);assert.deepEqual(store.record('ExecutionEvent',event,identity),a);assert.throws(()=>store.record('ExecutionEvent',{...event,outcome:'ok'},identity),/different content/);assert.equal(store.get('b','ExecutionEvent','e1'),null);assert.equal(store.list('a',{runId:'r1',kind:'ExecutionEvent'}).length,1);assert.equal(store.list('a',{runId:'r2'}).length,0);assert.equal(createExecutionIntelligenceStore(db).list('a').length,2);}finally{db.close();}
});

test('references reject nonexistent runs, cross-project and cross-execution diagnosis evidence',()=>{
 const db=new DatabaseSync(':memory:');try{
  const store=createExecutionIntelligenceStore(db),a={workspaceId:'a',author:'codex'},b={workspaceId:'b',author:'codex'};
  assert.throws(()=>store.record('ExecutionEvent',event,a),/ExecutionRun reference/);
  for(const identity of [a,b])for(const id of ['r1','r2'])store.record('ExecutionRun',run(id),identity);
  store.record('ExecutionEvent',event,a);store.record('ExecutionEvent',{...event,eventId:'e2',runId:'r2'},a);
  const failure={caseId:'failure',runId:'r1',symptom:'failed',expected:'pass',actual:'failed',severity:'unknown',evidenceRefs:['e1'],failureSignature:'b'.repeat(64),status:'observed'};
  assert.throws(()=>store.record('FailureCase',failure,b),/ExecutionEvent reference/);
  store.record('FailureCase',failure,a);
  const diagnosis={diagnosisId:'d1',caseId:'failure',author:'codex',taxonomy:'unknown/mixed',hypotheses:['contract','runtime'],evidenceRefs:['e2'],counterEvidenceRefs:[],revision:1,status:'proposed'};
  assert.throws(()=>store.record('Diagnosis',diagnosis,a),/another execution/);
  assert.equal(store.record('Diagnosis',{...diagnosis,evidenceRefs:['e1']},a).record.caseId,'failure');
 }finally{db.close();}
});

test('project purge retains hash tombstones, blocks late callbacks and isolates other projects; history clear permits fresh run IDs',()=>{
 const db=new DatabaseSync(':memory:');try{
  const store=createExecutionIntelligenceStore(db),a={workspaceId:'a',author:'runtime'},b={workspaceId:'b',author:'runtime'};
  for(const identity of [a,b])store.record('ExecutionRun',run('r1'),identity);
  const original=store.record('ExecutionEvent',event,a);assert.equal(store.purge('a').removed,2);
  assert.equal(store.list('a').length,0);assert.equal(store.tombstone('a','ExecutionEvent','e1').sha256,original.sha256);
  assert.throws(()=>store.record('ExecutionEvent',event,a),/purged/);assert.throws(()=>store.record('ExecutionRun',run('new'),a),/purged/);
  assert.equal(store.get('b','ExecutionRun','r1').record.runId,'r1');
  assert.equal(store.purge('b',{reason:'history-cleared'}).removed,1);
  assert.throws(()=>store.record('ExecutionRun',run('r1'),b),/purged/);
  assert.equal(store.record('ExecutionRun',run('r2'),b).record.runId,'r2');
  assert.equal(createExecutionIntelligenceStore(db).list('a').length,0);
 }finally{db.close();}
});
test('tool evidence must match actual native receipt and span; immutable retry survives source retention',()=>{
 const db=new DatabaseSync(':memory:');try{
  const store=createExecutionIntelligenceStore(db),identity={workspaceId:'a',author:'runtime'};
  store.record('ExecutionRun',run('r1'),identity);
  const tool={...event,kind:'tool-outcome',toolName:'workspace.read',sourceReceipt:'native-read'};
  assert.throws(()=>store.record('ExecutionEvent',tool,identity),/actual native receipt/);
  db.exec('CREATE TABLE ai_primitive_calls(execution_id TEXT,request_id TEXT,request_json TEXT,result_json TEXT);CREATE TABLE ai_execution_spans(id TEXT,execution_id TEXT);');
  db.prepare('INSERT INTO ai_primitive_calls VALUES(?,?,?,?)').run('r1','native-read',JSON.stringify({name:'workspace.read'}),JSON.stringify({success:false,error:'missing file'}));
  assert.throws(()=>store.record('ExecutionEvent',{...tool,outcome:'completed'},identity),/contradicts/);
  db.prepare('INSERT INTO ai_execution_spans VALUES(?,?)').run('foreign','r2');
  assert.throws(()=>store.record('ExecutionEvent',{...tool,sourceSpan:'foreign'},identity),/another execution/);
  const original=store.record('ExecutionEvent',tool,identity);db.exec('DELETE FROM ai_primitive_calls');
  assert.deepEqual(store.record('ExecutionEvent',tool,identity),original);
 }finally{db.close();}
});

test('bounded cursor queries preserve every record without duplicates and filter original host time, graph, tool and author',()=>{
 const db=new DatabaseSync(':memory:');try{
  const store=createExecutionIntelligenceStore(db),identity={workspaceId:'a',author:'runtime'};store.record('ExecutionRun',run('r1'),identity);
  for(let i=0;i<8;i++)store.record('ExecutionEvent',{...event,eventId:'large-'+i,kind:'fixture-event',nodeId:'reason',toolName:'workspace.read',detail:'x'.repeat(120000)},identity);
  let cursor=null;const found=[];
  do{const page=store.queryPage('a',{kind:'ExecutionEvent',graphHash:'a'.repeat(64),toolName:'workspace.read',author:'runtime',nodeId:'reason',cursor,byteLimit:262144});
   assert.ok(page.estimatedBytes<=262144);assert.equal(page.timeBasis,'host-recorded-at');found.push(...page.records.map(record=>record.recordId));cursor=page.nextCursor;
  }while(cursor!==null);
  assert.equal(found.length,8);assert.equal(new Set(found).size,8);
  assert.equal(store.queryPage('b').records.length,0);assert.equal(store.queryPage('a',{graphHash:'b'.repeat(64)}).records.length,0);
  assert.equal(store.queryPage('a',{to:'2000-01-01T00:00:00Z'}).records.length,0);
  assert.throws(()=>store.queryPage('a',{cursor:0}),/bounded/);assert.throws(()=>store.queryPage('a',{graphHash:'fake'}),/digest/);
 }finally{db.close();}
});
