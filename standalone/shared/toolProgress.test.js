import test from 'node:test';import assert from 'node:assert/strict';
import {toolProgressKeys} from './toolProgress.js';
test('empty programs, schema discovery and summary-only planning do not reset the progress budget',()=>{
  for(const result of [{name:'code.execute',success:true,result:{durationMs:10,output:{ok:true},observations:[]}},{name:'code.search',success:true,result:{matches:['workspace.edit']}},{name:'agent.report_progress',success:true,result:{summary:'Working'}}])assert.deepEqual(toolProgressKeys(result),[]);
});
test('Code Mode uses distinct actual leaf observations, ignoring parent timing and receipt IDs',()=>{
  const leaf={name:'workspace.read',success:true,result:{contents:'original'}};
  const program=(durationMs,requestId,result=leaf)=>({name:'code.execute',success:true,result:{durationMs,output:{requestId},observations:[{...result,requestId}]}});
  assert.deepEqual(toolProgressKeys(program(1,'one')),toolProgressKeys(program(99,'two')));
  assert.notDeepEqual(toolProgressKeys(program(1,'one')),toolProgressKeys(program(1,'one',{...leaf,result:{contents:'changed'}})));
  assert.deepEqual(toolProgressKeys({name:'code.execute',success:false,result:{partial:true,observations:[leaf]}}),toolProgressKeys(program(1,'one')));
});
test('a first valid plan advances the phase once; renaming or repeating it cannot extend the budget',()=>{
  const plan=title=>({name:'agent.report_changes',success:true,result:{changes:[{id:'a',title,status:'active'}]}});
  assert.deepEqual(toolProgressKeys(plan('First')),['phase:code-plan']);
  assert.deepEqual(toolProgressKeys(plan('Renamed')),toolProgressKeys(plan('First')));
  assert.deepEqual(toolProgressKeys({...plan('Bad'),success:false}),[]);
});
test('rerunning the same command against the same snapshot cannot gain progress from changing timing output',()=>{
 const run=(progressFingerprint,stderr)=>({name:'workspace.run',success:true,progressFingerprint,result:{verified:true,stderr}});
 assert.deepEqual(toolProgressKeys(run('same-snapshot','Ran 40 tests in 0.01s')),toolProgressKeys(run('same-snapshot','Ran 40 tests in 0.02s')));
 assert.notDeepEqual(toolProgressKeys(run('new-snapshot','OK')),toolProgressKeys(run('same-snapshot','OK')));
});
