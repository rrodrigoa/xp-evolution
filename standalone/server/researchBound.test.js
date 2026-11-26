import test from 'node:test';import assert from 'node:assert/strict';
import {boundedResearchBody} from './researchMcp.js';
test('public text research returns an explicitly truncated bounded prefix and stops downloading',async()=>{
  let reads=0,closed=false;
  async function* source(){try{for(let i=0;i<100;i++){reads++;yield Buffer.from('abcd');}}finally{closed=true;}}
  const value=await boundedResearchBody(source(),{limit:10,allowTruncate:true});
  assert.equal(value.body.toString(),'abcdabcdab');assert.equal(value.truncated,true);assert.equal(reads,3);assert.equal(closed,true);
});
test('browser executable resources remain strict and exact-size text is not falsely marked truncated',async()=>{
  const source=async function*(){yield Buffer.from('abcd');yield Buffer.from('efgh');};
  await assert.rejects(boundedResearchBody(source(),{limit:6}),/exceeded/);
  const value=await boundedResearchBody(source(),{limit:8,allowTruncate:true});assert.equal(value.body.toString(),'abcdefgh');assert.equal(value.truncated,false);
});
