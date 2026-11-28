import test from 'node:test';import assert from 'node:assert/strict';
import {projectObservation,projectObservationMessages} from './nativeObservationProjection.js';
test('model projection respects the observed byte limit while the authoritative receipt remains unchanged',()=>{
 const receipt={requestId:'actual-request',name:'code.execute',success:false,error:'x'.repeat(5000),output:'源'.repeat(12000),receipts:Array.from({length:32},(_,i)=>({requestId:'child-'+i,name:'workspace.read',success:true}))};
 const before=JSON.stringify(receipt),projected=projectObservation(receipt,768);
 assert.ok(Buffer.byteLength(JSON.stringify(projected))<=768);assert.equal(projected.requestId,receipt.requestId);assert.equal(projected.success,false);assert.equal(projected.contextOmission.durableReceiptUnchanged,true);assert.ok(projected.contextOmission.omittedReceiptCount>0);assert.equal(JSON.stringify(receipt),before);
 const messages=[{role:'assistant',content:'unchanged'},{role:'tool',tool_call_id:'native',content:before}];
 const model=projectObservationMessages(messages,768);assert.equal(model[1].tool_call_id,'native');assert.equal(messages[1].content,before);assert.ok(Buffer.byteLength(model[1].content)<=768);
 const short={name:'workspace.read',requestId:'short',success:true,result:{contents:'small'}};assert.equal(projectObservation(short,768),short);
});
