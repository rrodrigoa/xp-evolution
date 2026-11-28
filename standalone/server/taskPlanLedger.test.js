import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import NativeDatabase from 'better-sqlite3';
import {ensureTaskPlanTables,saveTaskPlanSnapshot,listTaskPlanEvents,latestTaskPlan} from './taskPlanLedger.js';
function fixture(native=false){
 const raw=native?new NativeDatabase(':memory:'):new DatabaseSync(':memory:');
 const db={exec:s=>raw.exec(s),prepare:s=>raw.prepare(s),pragma:s=>raw.prepare('PRAGMA '+s).all(),transaction:fn=>(...args)=>{
   raw.exec('BEGIN IMMEDIATE');try{const result=fn(...args);raw.exec('COMMIT');return result;}catch(e){raw.exec('ROLLBACK');throw e;}
 }};
 db.exec(`CREATE TABLE ai_turns(turn_id TEXT PRIMARY KEY,current_task_id TEXT,updated_at TEXT);
 CREATE TABLE ai_turn_tasks(task_id TEXT PRIMARY KEY,turn_id TEXT,ordinal INTEGER,title TEXT,surface TEXT,expected_tools_json TEXT,status TEXT,error TEXT,created_at TEXT,updated_at TEXT,UNIQUE(turn_id,ordinal));
 INSERT INTO ai_turns(turn_id) VALUES('t1');`);
 return {db,close:()=>raw.close()};
}
const t=(id,status='pending',extra={})=>({id,title:id,status,...extra});
const report=(tasks,extra={})=>({summary:'Progress',tasks,...extra});
const evidence=[{name:'workspace.read',requestId:'read-1',success:true}];

test('native SQLite narrow updates use committed revision CAS and preserve immutable snapshot/evidence',()=>{
 const {db,close}=fixture(true);try{
  const first=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'initial',report:report([t('inspect','completed',{evidenceReferences:['read-1']}),t('build','active')]),observations:evidence});
  const patch={summary:'Implemented current slice',expectedRevision:1,updates:[{id:'build',status:'completed',evidenceReferences:['read-1']}]};
  const updated=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'patch',report:patch,previous:first,observations:evidence});
  assert.equal(updated.revision,2);assert.deepEqual(updated.tasks[0],first.tasks[0]);
  assert.equal(saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'patch',report:patch,observations:evidence}).replayed,true);
  assert.throws(()=>saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'stale-patch',report:patch,observations:evidence}),/exact current persisted revision/);
  assert.equal(latestTaskPlan(db,'t1').revision,2);
  assert.equal(db.prepare('SELECT count(*) n FROM lv_task_plan_snapshots WHERE turn_id=?').get('t1').n,2);
 }finally{close();}
});
test('migrates existing table without dropping historical rows',()=>{const {db,close}=fixture();db.prepare("INSERT INTO ai_turn_tasks(task_id,turn_id,ordinal,title,surface,expected_tools_json,status,created_at,updated_at) VALUES('old','t1',1,'Old','ai','[]','completed','today','today')").run();ensureTaskPlanTables(db);ensureTaskPlanTables(db);assert.equal(db.prepare("SELECT status FROM ai_turn_tasks WHERE task_id='old'").get().status,'completed');close();});
test('persists initial hierarchy and stable identity',()=>{const {db,close}=fixture();const a=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'req1',report:report([t('a','active',{subtasks:[t('x','active'),t('y')]}),t('b')]),observations:evidence});assert.equal(a.revision,1);const row=db.prepare("SELECT subtasks_json FROM ai_turn_tasks WHERE task_id='t1-outcome-a'").get();assert.equal(JSON.parse(row.subtasks_json).length,2);assert.equal(db.prepare("SELECT current_subtask_id FROM ai_turns WHERE turn_id='t1'").get().current_subtask_id,'x');assert.equal(listTaskPlanEvents(db,'t1').length,4);close();});
test('transactional revision, reordering and deletion with recorded explanation',()=>{const {db,close}=fixture();const a=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r1',report:report([t('a','active'),t('b')])});const b=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r2',report:report([t('c','active'),t('a')],{planChangeReason:'New evidence changes priority'}),previous:a});assert.equal(b.revision,2);assert.equal(db.prepare("SELECT ordinal FROM ai_turn_tasks WHERE task_id='t1-outcome-a'").get().ordinal,2);assert.equal(db.prepare("SELECT status FROM ai_turn_tasks WHERE task_id='t1-outcome-b'").get().status,'removed');assert.equal(listTaskPlanEvents(db,'t1').filter(e=>e.type==='removed').length,1);close();});
test('invalid evidence rolls back state and preserves revision number',()=>{const {db,close}=fixture();const a=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r1',report:report([t('a','active')])});assert.throws(()=>saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r2',report:report([t('a','completed',{evidenceReferences:['not-real']})]),previous:a}),/successful tool observation/);assert.equal(latestTaskPlan(db,'t1').revision,1);assert.equal(db.prepare("SELECT status FROM ai_turn_tasks WHERE task_id='t1-outcome-a'").get().status,'active');close();});
test('idempotent replay and fingerprint protection',()=>{const {db,close}=fixture();const input=report([t('a','active')]);const a=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r1',report:input});const replay=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r1',report:input,previous:a});assert.equal(replay.replayed,true);assert.equal(replay.revision,1);assert.throws(()=>saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r1',report:report([t('b')])}),/cannot be reused/);close();});
test('stale checkpoint rejects conflicting update',()=>{const {db,close}=fixture();const a=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r1',report:report([t('a','active')])});const b=saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r2',report:report([t('a','completed',{evidenceReferences:['read-1']})]),observations:evidence,previous:a});assert.equal(b.revision,2);assert.throws(()=>saveTaskPlanSnapshot(db,{turnId:'t1',requestId:'r3',report:report([t('a','active')]),previous:a}),/Stale task snapshot/);close();});
