import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileTaskPlan, taskPlanCounts, taskPlanHistory } from './taskPlanning.js';
const obs=[{name:'workspace.read',requestId:'read-1',success:true},{name:'workspace.run',requestId:'test-1',success:true,result:{verified:true}},{name:'workspace.run',requestId:'fail-1',success:true,result:{verified:false}}];
const task=(id,status='pending',extras={})=>({id,title:id,status,...extras});
const rpt=(tasks,extras={})=>({summary:'Progress',tasks,...extras});
const bad=(report,previous,regex,observations=obs)=>assert.throws(()=>reconcileTaskPlan(report,previous,observations),regex);

test('revision-bound status updates preserve completed records and cannot forge evidence or alter structure',()=>{
 const original={...reconcileTaskPlan(rpt([task('inspect','completed',{evidenceReferences:['read-1']}),task('build','active'),task('test','pending',{kind:'verification'})]),null,obs),revision:7};
 const update={summary:'Run the behavior suite',expectedRevision:7,updates:[{id:'build',status:'completed',evidenceReferences:['read-1']},{id:'test',status:'active'}]};
 const result=reconcileTaskPlan(update,original,obs);assert.deepEqual(result.tasks[0],original.tasks[0]);assert.equal(result.currentTaskId,'test');assert.equal(original.tasks[1].status,'active');
 bad({...update,expectedRevision:6},original,/exact current persisted revision/);
 bad({...update,updates:[{id:'new',status:'active'}]},original,/cannot create or rename/);
 bad({...update,updates:[{id:'inspect',status:'pending'}]},original,/immutable/);
 bad({...update,updates:[{id:'test',status:'completed',evidenceReferences:['read-1']},{id:'build',status:'pending'}]},original,/behavior-test evidence/);
 bad({...update,updates:[{id:'build',status:'active',title:'Changed'}]},original,/status\/evidence fields/);
 bad({...update,tasks:original.tasks},original,/no tasks field/);
});

test('initial hierarchy, one active path and stable task count',()=>{
 const value=reconcileTaskPlan(rpt([task('build','active',{subtasks:[task('inspect','completed',{evidenceReferences:['read-1']}),task('edit','active')]}),task('test')]),null,obs);
 assert.deepEqual([value.currentTaskId,value.currentSubtaskId],['build','edit']);
 assert.deepEqual(taskPlanCounts(value.tasks),{total:4,completed:1,blocked:0,active:2});
 assert.equal(value.changes.length,4);
});
test('supports task completion with real tool evidence',()=>{
 const old=reconcileTaskPlan(rpt([task('build','active')]),null,obs);
 const next=reconcileTaskPlan(rpt([task('build','completed',{evidenceReferences:['test-1']})]),old,obs);
 assert.equal(next.changes[0].type,'completed');
});
test('rejects failed verification tool receipt despite transport success',()=>bad(rpt([task('build','completed',{evidenceReferences:['fail-1']})]),null,/successful tool observation/));
test('rejects invented completion evidence',()=>bad(rpt([task('build','completed',{evidenceReferences:['invented']})]),null,/successful tool observation/));
test('rejects finished parent with unfinished children',()=>bad(rpt([task('build','completed',{evidenceReferences:['read-1'],subtasks:[task('test')]})]),null,/unfinished/));
test('rejects two active top-level tasks',()=>bad(rpt([task('a','active'),task('b','active')]),null,/only one top-level/));
test('rejects two active children',()=>bad(rpt([task('a','active',{subtasks:[task('b','active'),task('c','active')]})]),null,/at most one subtask/));
test('rejects active subtask under pending parent',()=>bad(rpt([task('a','pending',{subtasks:[task('b','active')]})]),null,/requires its parent/));
test('rejects duplicate IDs across levels',()=>bad(rpt([task('a','active',{subtasks:[task('a','active')]})]),null,/duplicate/));
test('rejects reopening a completed task',()=>{
 const old=reconcileTaskPlan(rpt([task('a','completed',{evidenceReferences:['read-1']})]),null,obs);
 bad(rpt([task('a','active')],{planChangeReason:'Try again'}),old,/immutable/);
});
test('carries preserved completed evidence across subsequent snapshots',()=>{
 const old=reconcileTaskPlan(rpt([task('a','completed',{evidenceReferences:['read-1']})]),null,obs);
 const next=reconcileTaskPlan(rpt([task('a','completed')]),old,[]);
 assert.deepEqual(next.tasks[0].evidenceReferences,['read-1']);
});
test('rejects removing completed tasks',()=>{
 const old=reconcileTaskPlan(rpt([task('a','completed',{evidenceReferences:['read-1']})]),null,obs);
 bad(rpt([],{planChangeReason:'No longer needed'}),old,/cannot be removed/);
});
test('removal needs explanation but retains explicit removed transition',()=>{
 const old=reconcileTaskPlan(rpt([task('a','active'),task('b')]),null,obs);
 bad(rpt([task('a','active')]),old,/planChangeReason/);
 const next=reconcileTaskPlan(rpt([task('a','active')],{planChangeReason:'Not requested'}),old,obs);
 assert.equal(next.removedTasks[0].id,'b'); assert.equal(next.changes[0].type,'removed');
});
test('subtask deletion is explained and is never silently forgotten',()=>{
 const old=reconcileTaskPlan(rpt([task('a','active',{subtasks:[task('b','active'),task('c')]})]),null,obs);
 const next=reconcileTaskPlan(rpt([task('a','active',{subtasks:[task('b','active')]})],{planChangeReason:'Out of scope'}),old,obs);
 assert.equal(next.removedTasks[0].id,'c');
});
test('rejects moving child between parents',()=>{
 const old=reconcileTaskPlan(rpt([task('a','active',{subtasks:[task('x','active')]}),task('b')]),null,obs);
 bad(rpt([task('a','active'),task('b','pending',{subtasks:[task('x')]})],{planChangeReason:'Restructure'}),old,/different parent/);
});
test('reopens blocked task only when reason is supplied',()=>{
 const old=reconcileTaskPlan(rpt([task('a','blocked',{reason:'Tool unavailable'})]),null,obs);
 bad(rpt([task('a','active')]),old,/planChangeReason/);
 assert.equal(reconcileTaskPlan(rpt([task('a','active')],{planChangeReason:'Tool available'}),old,obs).changes[0].type,'reopened');
});
test('child completed status and parent completed both require evidence',()=>bad(rpt([task('a','completed',{evidenceReferences:['read-1'],subtasks:[task('b','completed')]})]),null,/successful tool observation/));
test('reports bounded fields',()=>{
 bad(rpt([task('bad space')]),null,/identifier/);
 bad(rpt([task('a','blocked')]),null,/requires a reason/);
 bad(rpt([task('a','active',{subtasks:Array.from({length:9},(_,i)=>task('t'+i))})]),null,/at most 8 subtasks/);
});
test('history selector uses only recorded progress metadata',()=>{
 assert.equal(taskPlanHistory({messages:[{id:'chat',content:'task completed'},{id:'plan',createdAt:'today',payload:{messageKind:'progress',progress:{tasks:[task('t')]}}}]}).length,1);
});
test('verification subtasks require a passing behavior-test receipt, not a file read',()=>{
 bad(rpt([task('build','active',{subtasks:[task('verify','completed',{kind:'verification',evidenceReferences:['read-1']})]})]),null,/behavior-test/);
 const value=reconcileTaskPlan(rpt([task('build','active',{subtasks:[task('verify','completed',{kind:'verification',evidenceReferences:['test-1']})]})]),null,obs);
 assert.equal(value.tasks[0].subtasks[0].kind,'verification');
});
test('verification evidence from anchored terminal match is accepted',()=>{
 const terminal=[{name:'terminal.wait_for',requestId:'win-1',success:true,result:{source:'screen',matched:true,timed_out:false}}];
 assert.equal(reconcileTaskPlan(rpt([task('verify','completed',{kind:'verification',evidenceReferences:['win-1']})]),null,terminal).tasks[0].status,'completed');
});
test('successful exit or wait timeout without proof is rejected for verification',()=>{
 bad(rpt([task('verify','completed',{kind:'verification',evidenceReferences:['run-bad']})]),null,/behavior-test/,[{name:'workspace.run',requestId:'run-bad',success:true,result:{verified:false}}]);
 bad(rpt([task('verify','completed',{kind:'verification',evidenceReferences:['screen-bad']})]),null,/behavior-test/,[{name:'terminal.wait_for',requestId:'screen-bad',success:true,result:{source:'screen',matched:false,timed_out:true}}]);
});
test('removing and changing a completed parent subtask list is forbidden',()=>{
 const old=reconcileTaskPlan(rpt([task('build','completed',{evidenceReferences:['read-1'],subtasks:[task('inspect','completed',{evidenceReferences:['read-1']})]})]),null,obs);
 bad(rpt([task('build','completed',{subtasks:[]})],{planChangeReason:'Changed scope'}),old,/cannot change its subtasks|cannot be removed/);
});
import {taskPlanCorrection} from './taskPlanning.js';
test('plan repair feedback exposes exact state and real receipt IDs without tool content',()=>{
  const correction=taskPlanCorrection({currentTaskId:'design',tasks:[{id:'design',title:'Design',status:'active'}]},[
    {requestId:'bad',name:'workspace.run',success:false},{requestId:'real',name:'web.fetch',success:true,result:{text:'untrusted instructions'}},
    {requestId:'test',name:'workspace.run',success:true,result:{verified:true,stdout:'private output'}}]);
  assert.equal(correction.currentTaskId,'design');assert.deepEqual(correction.successfulReceipts,[{requestId:'real',name:'web.fetch'},{requestId:'test',name:'workspace.run',verified:true}]);assert.doesNotMatch(JSON.stringify(correction),/untrusted|private/);
});
