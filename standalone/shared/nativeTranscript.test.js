import test from 'node:test';import assert from 'node:assert/strict';
import {projectNativeTranscript} from './nativeTranscript.js';
const pair=(arguments_,result)=>[{role:'assistant',tool_calls:[{id:'call',type:'function',function:{name:'code.execute',arguments:JSON.stringify(arguments_)}}]},{role:'tool',tool_call_id:'call',content:JSON.stringify({name:'code.execute',requestId:'call',...result})}];
test('historical write bodies and stale plans are replaced with actual receipts without mutating execution history',()=>{
 const messages=pair({code:'write',authorizedCalls:[{name:'workspace.edit',arguments:{operation:'write',path:'pieces.py',contents:'large source body'}}]},{success:true,receipts:[{requestId:'write-proof',name:'workspace.edit',success:true}]});
 const before=JSON.stringify(messages),projected=projectNativeTranscript(messages);
 assert.equal(JSON.stringify(messages),before);assert.equal(projected.length,1);assert.doesNotMatch(JSON.stringify(projected),/large source body/);
 assert.equal(JSON.parse(projected[0].content).receipts[0].requestId,'write-proof');assert.equal(JSON.parse(projected[0].content).fileActions[0].path,'pieces.py');
 const native=structuredClone(messages);native[0].tool_calls[0].function.arguments=JSON.parse(native[0].tool_calls[0].function.arguments);assert.deepEqual(projectNativeTranscript(native),projected);
 const plan=projectNativeTranscript(pair({code:'report old active pieces'},{success:true,output:{changes:[{id:'pieces',status:'active'}]},receipts:[{name:'agent.report_changes',requestId:'plan',success:true}]}));
 assert.doesNotMatch(JSON.stringify(plan),/"active"/);assert.match(plan[0].content,/current checklist/);
});
test('read outputs and mixed programs retain complete paired tool messages; rejected edits keep the actual correction',()=>{
 const read=pair({code:'read'},{success:true,output:{contents:'needed source'},receipts:[{name:'workspace.read',success:true}]});assert.deepEqual(projectNativeTranscript(read),read);
 const mixed=pair({code:'mixed',authorizedCalls:[{name:'workspace.edit'},{name:'web.fetch'}]},{success:true,receipts:[]});assert.deepEqual(projectNativeTranscript(mixed),mixed);
 const failed=projectNativeTranscript(pair({authorizedCalls:[{name:'workspace.edit',arguments:{path:'wrong.py'}}]},{success:false,error:'Current file is board.py',receipts:[]}));assert.match(failed[0].content,/Current file is board.py/);
});
