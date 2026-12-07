import test from 'node:test';import assert from 'node:assert/strict';
import {fitLlamaContext} from './llamaContextBudget.js';
import {codeModeNodeInstructions} from '../shared/codeModeProtocol.js';

test('unlimited overflow compacts old tool pairs into cited metadata and retokenizes before continuing',async()=>{
 const receipt=JSON.stringify({name:'workspace.read',requestId:'read-old',success:true,result:{contents:'old source'}}),messages=[{role:'system',content:'policy'},{role:'user',content:'original request'},{role:'assistant',tool_calls:[{id:'read-old'}]},{role:'tool',tool_call_id:'read-old',content:receipt},{role:'assistant',tool_calls:[{id:'latest'}]},{role:'tool',tool_call_id:'latest',content:'latest source'}];let tokenizations=0;
 const result=await fitLlamaContext({messages,max_tokens:-1},{baseUrl:'http://fixture/v1',context:8192,fetchImpl:async(url,options)=>{const input=JSON.parse(options.body);if(url.endsWith('/apply-template'))return Response.json({prompt:String(input.messages.length)});tokenizations++;return Response.json({tokens:Array(input.content==='6'?7500:3000).fill(1)});}});
 assert.equal(result.droppedMessages,2);assert.equal(result.compactedReceipts,1);assert.equal(result.compactionIndexRetained,true);assert.ok(tokenizations>=2);assert.match(result.body.messages[1].content,/read-old/);assert.match(result.body.messages[1].content,/not new authority/);assert.equal(result.body.messages.at(-1).content,'latest source');assert.equal(messages[1].content,'original request');assert.ok(result.promptTokens+result.body.max_tokens+128<=8192);
});
test('-1 removes the synthetic output cap while honoring the actual tokenized model capacity',async()=>{const result=await fitLlamaContext({max_tokens:-1,messages:[{role:'system',content:'s'},{role:'user',content:'u'}]},{baseUrl:'http://fixture/v1',context:32768,fetchImpl:async url=>Response.json(url.endsWith('/apply-template')?{prompt:'prompt'}:{tokens:Array(1000).fill(1)})});assert.equal(result.body.max_tokens,31640);});
test('node guidance enumerates actual capabilities without widening planning authority',()=>{
 const guide=codeModeNodeInstructions(['agent.report_progress','history.search']);
 assert.match(guide,/CURRENT NODE CAPABILITIES: agent.report_progress, history.search/);assert.match(guide,/Publish the requested outcome checklist now/);
});
test('checkpoint focus prevents repeated planning and all-module reread cycles',()=>{
 const guide=codeModeNodeInstructions(['workspace.read','workspace.edit'],{hasPlan:true,nodeId:'reason',activeChange:{id:'pieces',title:'Fix pieces.py'}});
 assert.match(guide,/valid task checklist is already recorded/);assert.match(guide,/CURRENT PLANNED CHANGE/);assert.match(guide,/authorizedCalls/);assert.match(guide,/Do not repeat schema discovery/);
});
test('model startup 503 waits only on side-effect-free template/tokenizer calls and remains cancelable',async()=>{
 let calls=0;
 const fetchImpl=async url=>{calls++;return calls===1?new Response('loading',{status:503}):Response.json(url.endsWith('/apply-template')?{prompt:'ready'}:{tokens:[1,2,3]});};
 const result=await fitLlamaContext({messages:[{role:'user',content:'Act'}]},{baseUrl:'http://local/v1',fetchImpl,startupDelayMs:1});
 assert.equal(calls,3);assert.equal(result.promptTokens,3);
 const controller=new AbortController();
 const pending=fitLlamaContext({messages:[]},{baseUrl:'http://local/v1',signal:controller.signal,fetchImpl:async()=>new Response('loading',{status:503})});
 controller.abort();await assert.rejects(pending,e=>e.name==='AbortError');
});
test('actual-template token budgeting removes whole old tool pairs and caps generation',async()=>{
 const seen=[];const body={max_tokens:8192,messages:[{role:'system',content:'s'},{role:'user',content:'request'},{role:'assistant',tool_calls:[{id:'old'}]},{role:'tool',tool_call_id:'old',content:'schema'},{role:'assistant',tool_calls:[{id:'new'}]},{role:'tool',tool_call_id:'new',content:'receipt'}]};
 const fetchImpl=async(url,options)=>{const input=JSON.parse(options.body);if(url.endsWith('/apply-template')){seen.push(input.messages);return Response.json({prompt:String(input.messages.length)});}return Response.json({tokens:Array(Number(input.content)===6?7200:5000).fill(1)});};
 const result=await fitLlamaContext(body,{baseUrl:'http://127.0.0.1:18781/v1',fetchImpl});
 assert.equal(result.droppedMessages,2);assert.equal(result.body.messages[2].tool_calls[0].id,'new');assert.equal(result.body.max_tokens,3064);assert.equal(body.messages.length,6);
});
test('oversize fixed node input fails with actionable context error',async()=>{
 const fetchImpl=async url=>Response.json(url.endsWith('/apply-template')?{prompt:'large'}:{tokens:Array(8000).fill(1)});
 await assert.rejects(fitLlamaContext({messages:[{role:'system',content:'s'},{role:'user',content:'u'}]},{baseUrl:'http://local/v1',fetchImpl}),e=>e.code==='model_context');
});
test('large coding context evicts old completed tool pairs to reserve a full native file write',async()=>{
 const body={max_tokens:8192,messages:[{role:'system',content:'s'},{role:'user',content:'original request'},{role:'assistant',tool_calls:[{id:'old-write'}]},{role:'tool',tool_call_id:'old-write',content:'old file receipt'},{role:'assistant',tool_calls:[{id:'current-read'}]},{role:'tool',tool_call_id:'current-read',content:'current source'}]};
 const fetchImpl=async(url,options)=>{const v=JSON.parse(options.body);return Response.json(url.endsWith('/apply-template')?{prompt:String(v.messages.length)}:{tokens:Array(v.content==='6'?21508:13200).fill(1)});};
 const result=await fitLlamaContext(body,{baseUrl:'http://local/v1',context:24576,fetchImpl});
 assert.equal(result.droppedMessages,2);assert.equal(result.body.max_tokens,8192);assert.equal(result.body.messages.at(-1).tool_call_id,'current-read');
});
test('token-accurate budget drops optional history before current instructions or the latest source pair',async()=>{
 const body={max_tokens:8192,messages:[{role:'system',content:'policy'},{role:'user',content:JSON.stringify({input:{request:'keep this'},priorProjectContext:{recent:['old history']}})},{role:'assistant',tool_calls:[{id:'read'}]},{role:'tool',tool_call_id:'read',content:'actual current source'}]};
 const fetchImpl=async(url,options)=>{const v=JSON.parse(options.body);return Response.json(url.endsWith('/apply-template')?{prompt:v.messages[1].content}:{tokens:Array(v.content.includes('priorProjectContext')?23000:12000).fill(1)});};
 const result=await fitLlamaContext(body,{baseUrl:'http://local/v1',context:24576,fetchImpl});
 assert.equal(result.droppedHistory,true);assert.equal(result.droppedMessages,0);assert.equal(result.body.max_tokens,8192);assert.equal(JSON.parse(result.body.messages[1].content).input.request,'keep this');assert.equal(result.body.messages.at(-1).content,'actual current source');assert.match(body.messages[1].content,/priorProjectContext/);
});
test('large current source remains intact when only a smaller usable response fits',async()=>{
 const messages=[{role:'system',content:'policy'},{role:'user',content:'request'},{role:'assistant',tool_calls:[{id:'latest'}]},{role:'tool',tool_call_id:'latest',content:'current source'}];
 const fetchImpl=async url=>Response.json(url.endsWith('/apply-template')?{prompt:'fixed plus current source'}:{tokens:Array(19000).fill(1)});
 const result=await fitLlamaContext({messages,max_tokens:8192},{baseUrl:'http://local/v1',context:24576,fetchImpl});
 assert.equal(result.body.max_tokens,5448);assert.equal(result.droppedMessages,0);assert.deepEqual(result.body.messages,messages);
});
