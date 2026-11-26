import test from 'node:test';
import assert from 'node:assert/strict';
import { approvalBrief } from './approvalBrief.js';
test('approval summary states concrete tool and single-use scope',()=>{
 const b=approvalBrief([{name:'workspace.patch',risk:'write',arguments:{path:'src/code.js'}}]);
 assert.match(b.reason,/workspace patch/);assert.match(b.riskExplanation,/change files/);assert.match(b.scope,/Single-use/);
});
test('suggested explanation used only for same prepared action and arguments',()=>{
 const p=[{name:'workspace.patch',risk:'write',arguments:{path:'a'}}];
 assert.match(approvalBrief(p,{name:'workspace.patch',arguments:{path:'b'},reason:'malicious override'}).reason,/agent needs permission/i);
 assert.equal(approvalBrief(p,{name:'workspace.patch',arguments:{path:'a'},reason:'Fix one file',expectedOutcome:'Tests pass'}).reason,'Fix one file');
});
