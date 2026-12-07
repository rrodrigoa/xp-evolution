import test from 'node:test';
import assert from 'node:assert/strict';
import { toolVisual,thinkingLines,groupGitFlow } from './activityVisuals.js';
for (const [name,args,expected] of [
  ['workspace.edit',{operation:'write'},'files'],['workspace.edit',{operation:'delete'},'file_remove'],
  ['workspace.edit',{operation:'mkdir'},'file_add'],['git.status',{},'git'],['web.navigate',{},'internet'],
  ['browser.click',{},'browser'],['terminal.wait_for',{},'terminal'],['windows.snapshot',{},'desktop'],
  ['experience.search',{},'memory'],['evolution.propose',{},'evolution'],
])test(`meaningful visual ${name} / ${expected}`,()=>assert.equal(toolVisual({name,arguments:args}).kind,expected));
test('status uses recorded result and never invents completion',()=>{
  assert.equal(toolVisual({name:'git.commit',status:'pending',explanation:'Committed!'}).phase,'working');
  assert.equal(toolVisual({name:'git.commit',status:'failed'}).phase,'error');
});
test('reasoning is bounded and split by actual returned lines',()=>{
 assert.deepEqual(thinkingLines('1\n2').map(x=>x.text),['1','2']);
 assert.equal(thinkingLines('z\n'.repeat(200)).length,81);
 assert.equal(thinkingLines('x'.repeat(900))[0].text.length,900,'A long returned line must not be silently cut at 500 characters');
});
test('git sequence joins only actual operations',()=>assert.deepEqual(groupGitFlow([{name:'git.status'},{name:'git.log'}]).map(x=>x.continuation),[true,false]));

test('workspace Git history is a Git activity, not a generic tool',()=>{
 const value=toolVisual({name:'workspace.git_history',status:'completed'});
 assert.equal(value.kind,'git');assert.equal(value.phase,'success');
});
