import test from 'node:test';
import assert from 'node:assert/strict';
import {appendResults} from './primitiveNativeExecution.js';
test('an actual applied file edit begins a fresh model slice without refilling absolute budgets or losing evidence',()=>{
 const changes=[{id:'pieces',path:'pieces.py',status:'active'},{id:'board',path:'board.py',status:'pending'}];
 const applied=[{...changes[0],status:'completed',evidenceReference:'write-pieces'},{...changes[1],status:'active'}];
 const native={origin:'reason',callTotals:{reason:17},sessions:{reason:{calls:17,input:'Original task',transcript:[{role:'user',content:'Old source and planning data'}]}},codeChanges:changes,pending:[{id:'parent',name:'code.execute'}],observations:[]};
 appendResults(native,[{name:'code.execute',requestId:'parent',success:true,result:{observations:[{name:'workspace.edit',requestId:'write-pieces',success:true,result:{path:'pieces.py'},appliedCodeChanges:applied}]}}]);
 const checkpoint=JSON.parse(native.sessions.reason.transcript[0].content);
 assert.equal(checkpoint.nextFile,'board.py');assert.equal(checkpoint.writeRequestId,'write-pieces');assert.equal(native.callTotals.reason,17);assert.equal(native.sessions.reason.calls,17);assert.equal(native.sessions.reason.input,'Original task');assert.equal(native.observations[0].requestId,'write-pieces');assert.doesNotMatch(JSON.stringify(native.sessions.reason.transcript),/Old source/);
});
test('failed or directory-only preparation cannot create a fresh file slice',()=>{
 const native={origin:'reason',sessions:{reason:{transcript:[{role:'user',content:'keep'}]}},codeChanges:[{id:'file',path:'file.py',status:'active'}],pending:[{id:'parent',name:'code.execute'}],observations:[]};
 appendResults(native,[{name:'code.execute',requestId:'parent',success:false,error:'failed',result:{observations:[{name:'workspace.edit',requestId:'mkdir',success:true,result:{operation:'mkdir',path:'package'}}]}}]);
 assert.equal(native.sessions.reason.transcript[0].content,'keep');assert.equal(native.codeChanges[0].status,'active');
});
test('Code Mode model transcript preserves deliberate bounded console output without injecting full leaf results',()=>{
 const native={origin:'reason',sessions:{reason:{transcript:[]}},pending:[{id:'call',name:'code.execute'}],observations:[]};
 appendResults(native,[{name:'code.execute',requestId:'call',success:true,result:{logs:['selected snippet'],observations:[{name:'workspace.read',requestId:'leaf',success:true,result:{contents:'full leaf body must stay out'}}]}}]);
 const wire=JSON.parse(native.sessions.reason.transcript[0].content);
 assert.deepEqual(wire.logs,['selected snippet']);assert.equal(wire.receipts[0].requestId,'leaf');
 assert.ok(!JSON.stringify(wire).includes('full leaf body'));
 assert.equal(native.observations[0].result.contents,'full leaf body must stay out');
});
