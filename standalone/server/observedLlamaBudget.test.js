import test from 'node:test';import assert from 'node:assert/strict';
import {budgetFromLlamaProperties,observeLlamaBudget} from './observedLlamaBudget.js';
import {INKLING_ENDPOINT,INKLING_MODEL,INKLING_PATH} from './inferenceConfig.js';
import {memoryBudget} from './conversationMemory.js';
import {deriveHarnessBudget,constrainHarnessBudget} from './harnessContextBudget.js';
const profile={model:INKLING_MODEL,baseUrl:INKLING_ENDPOINT,numCtx:1048576};
test('small observed slots shrink every channel and a resumed run cannot grow its pinned limits',()=>{
 const small=deriveHarnessBudget({allocatedContext:2048}),normal=deriveHarnessBudget({allocatedContext:32768}),large=deriveHarnessBudget({allocatedContext:1048576});
 for(const key of ['memoryTokens','toolResultBytes','observationBytes','skillTokens'])assert.ok(small[key]<normal[key]);
 assert.equal(large.skillTokens,12000);assert.equal(normal.toolResultBytes,65536);
 assert.deepEqual(constrainHarnessBudget(normal,large),normal);
 assert.equal(constrainHarnessBudget(normal,small).effective,2048);assert.equal(constrainHarnessBudget(normal,small).skillTokens,small.skillTokens);
 assert.equal(constrainHarnessBudget({effective:-1},{}).effective,32768);
});
test('budget uses observed per-slot context exactly once and refuses wrong-model or missing allocation evidence',()=>{
 const props={model_path:INKLING_PATH,total_slots:2,default_generation_settings:{n_ctx:8192},build_info:'test build'};
 const budget=budgetFromLlamaProperties(profile,props);assert.equal(budget.verified,true);assert.equal(budget.effective,8192);assert.equal(budget.slots,2);assert.equal(budget.requestedContext,1048576);
 assert.ok(memoryBudget({...profile,numCtx:budget.effective,harnessBudget:budget},{},{contextTokens:65536}).memoryCap<=budget.memoryTokens);
 for(const invalid of [{},{...props,model_path:'other.gguf'},{...props,default_generation_settings:{n_ctx:NaN}},{...props,total_slots:0}]){const limited=budgetFromLlamaProperties(profile,invalid);assert.equal(limited.verified,false);assert.equal(limited.allocatedPerSlot,null);assert.ok(limited.effective<=32768);}
});
test('offline, oversized and redirected allocation responses cannot increase budgets; cancellation propagates',async()=>{
 const offline=await observeLlamaBudget(profile,{fetchImpl:async()=>{throw Error('offline');}});assert.equal(offline.verified,false);
 const large=await observeLlamaBudget(profile,{fetchImpl:async()=>new Response('x'.repeat(262145))});assert.equal(large.verified,false);
 let called=false;await observeLlamaBudget({...profile,baseUrl:'https://example.com'},{fetchImpl:async()=>{called=true;}});assert.equal(called,false);
 const abort=new AbortController();abort.abort();await assert.rejects(observeLlamaBudget(profile,{signal:abort.signal,fetchImpl:async()=>{abort.signal.throwIfAborted();}}),/abort/i);
});
