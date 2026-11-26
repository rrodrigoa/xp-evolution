import test from 'node:test';
import assert from 'node:assert/strict';
import {appendResults} from './primitiveNativeExecution.js';
test('Code Mode model transcript preserves deliberate bounded console output without injecting full leaf results',()=>{
 const native={origin:'reason',sessions:{reason:{transcript:[]}},pending:[{id:'call',name:'code.execute'}],observations:[]};
 appendResults(native,[{name:'code.execute',requestId:'call',success:true,result:{logs:['selected snippet'],observations:[{name:'workspace.read',requestId:'leaf',success:true,result:{contents:'full leaf body must stay out'}}]}}]);
 const wire=JSON.parse(native.sessions.reason.transcript[0].content);
 assert.deepEqual(wire.logs,['selected snippet']);assert.equal(wire.receipts[0].requestId,'leaf');
 assert.ok(!JSON.stringify(wire).includes('full leaf body'));
 assert.equal(native.observations[0].result.contents,'full leaf body must stay out');
});
