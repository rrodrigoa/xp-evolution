import test from 'node:test';import assert from 'node:assert/strict';
import {createEvidenceEnvelope,costPerSuccess} from './executionIntelligenceContracts.js';
const scope={workspaceId:'project-a',author:'codex'};
const event={eventId:'event-1',runId:'run-1',kind:'tool',timestamp:'2026-11-26T00:00:00Z',outcome:'failed',tokens:null};
test('stable immutable digest for same evidence; scope changes hash',()=>{
  const a=createEvidenceEnvelope('ExecutionEvent',event,scope);const b=createEvidenceEnvelope('ExecutionEvent',Object.fromEntries(Object.entries(event).reverse()),scope);
  assert.equal(a.sha256,b.sha256);assert.notEqual(a.sha256,createEvidenceEnvelope('ExecutionEvent',event,{...scope,workspaceId:'project-b'}).sha256);
  assert.equal(a.record.tokens,null);assert.equal(a.recordId,'event-1');
});
test('invalid event fails closed',()=>{assert.throws(()=>createEvidenceEnvelope('ExecutionEvent',{...event,runId:undefined},scope));assert.throws(()=>createEvidenceEnvelope('ExecutionEvent',{...event,tokens:Infinity},scope));});
test('typed evidence rejects malformed references, fabricated shapes and raw credential payloads',()=>{
 for(const change of [{runId:42},{timestamp:'yesterday'},{outcome:{passed:true}},{eventId:''},{stdout:'raw tool body'},{detail:'password=example-secret'}])assert.throws(()=>createEvidenceEnvelope('ExecutionEvent',{...event,...change},scope));
 const diagnosis={diagnosisId:'d',caseId:'c',author:'codex',taxonomy:'unknown/mixed',hypotheses:['runtime'],evidenceRefs:['e'],counterEvidenceRefs:[],revision:1,status:'proposed'};
 assert.equal(createEvidenceEnvelope('Diagnosis',diagnosis,scope).record.revision,1);
 assert.throws(()=>createEvidenceEnvelope('Diagnosis',{...diagnosis,evidenceRefs:'e'},scope));
 assert.throws(()=>createEvidenceEnvelope('Diagnosis',{...diagnosis,revision:0},scope));
 assert.throws(()=>createEvidenceEnvelope('Diagnosis',{...diagnosis,author:'independent-evaluator'},scope),/author/);
});
test('cost includes failed attempts and missing data is not zero',()=>{assert.equal(costPerSuccess([{success:true,cost:2},{success:false,cost:3}]),5);assert.equal(costPerSuccess([{success:false,cost:3}]),null);assert.equal(costPerSuccess([{success:true,cost:null}]),null);});
