import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeModelMessages} from './primitiveNativeProtocol.js';
test('the final checkpoint identifies the next file after an approved write, beyond historical tool snapshots',()=>{
  const request={workflow:{nodes:[],edges:[]},node:{id:'reason',settings:{}},input:'Implement',
    transcript:[{role:'assistant',tool_calls:[{id:'a',type:'function',function:{name:'code.execute',arguments:'{}'}}]},{role:'tool',tool_call_id:'a',content:'historical source.py active'}],
    codeChanges:[{id:'source',title:'Source',path:'source.py',status:'completed',evidenceReference:'write-source'},{id:'test',title:'Tests',path:'test.py',status:'active'}],
    taskEvidence:[{requestId:'write-source',name:'workspace.edit',path:'source.py'}]};
  const messages=nativeModelMessages(request),checkpoint=JSON.parse(messages.at(-1).content);
  assert.equal(messages.at(-1).role,'user');
  assert.equal(messages.at(-2).role,'tool');
  assert.equal(checkpoint.currentCodeChange.path,'test.py');
  assert.equal(checkpoint.codeChangeSnapshot[0].status,'completed');
  assert.equal(checkpoint.availableTaskEvidence[0].path,'source.py');
});
test('live receipts do not invalidate the stable input prefix or bypass a curated Code Mode return',()=>{
 const request={workflow:{nodes:[],edges:[]},node:{id:'reason',settings:{}},input:'Task',context:{project:'current'},transcript:[{role:'tool',content:JSON.stringify({receipts:[{requestId:'read-1',name:'workspace.read'}],output:{hash:'abc'}})}],latestObservation:{requestId:'read-1',name:'workspace.read',result:{contents:'large raw source deliberately omitted'}},progress:{tasks:[{id:'a',status:'active'}]}};
 const before=nativeModelMessages(request);
 const after=nativeModelMessages({...request,progress:{tasks:[{id:'a',status:'completed'}]},latestObservation:{...request.latestObservation,result:{contents:'new raw body'}}});
 assert.equal(before[1].content,after[1].content);
 assert.doesNotMatch(JSON.stringify(before),/large raw source deliberately omitted/);
 assert.equal(JSON.parse(after.at(-1).content).currentChecklist[0].status,'completed');
 const fresh=nativeModelMessages({...request,transcript:[]});assert.equal(JSON.parse(fresh[1].content).latestSuccessfulToolResult.requestId,'read-1');
});
