import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeNativeModelResponse} from './nativeModelAdapter.js';

test('incomplete provider responses cannot yield executable calls even when the returned arguments parse',()=>{
 const message={content:'',tool_calls:[{id:'captured-shape-fixture',function:{name:'code.execute',arguments:JSON.stringify({template:'apply_actions',authorizedCalls:[{name:'workspace.edit',arguments:{operation:'write',path:'test.py',contents:'partial'}}]})}}]};
 for(const key of ['finishReason','doneReason','done_reason'])assert.throws(()=>normalizeNativeModelResponse({message,[key]:'length'}),/No returned action was executed/);
 assert.equal(normalizeNativeModelResponse({message,finishReason:'tool_calls'}).requests[0].arguments.template,'apply_actions');
});
