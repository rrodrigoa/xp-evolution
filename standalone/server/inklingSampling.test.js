import test from 'node:test';import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {__setAssistantDbForTests,provisionLocalCodingAgent,getAiProfile,saveAiProfile,closeAssistantStore,assistantDebugDatabase} from './assistantStore.js';
import {inklingSampling} from './modelGateway.js';
test('Inkling sampling is model/provider scoped and honors sampling opt-out',()=>{
 assert.deepEqual(inklingSampling({provider:'llamacpp'},'inkling-2-mini'),{temperature:1,top_p:1,top_k:0,min_p:0});
 assert.deepEqual(inklingSampling({provider:'llamacpp',sendSampling:false},'inkling-2-mini'),{});
 assert.deepEqual(inklingSampling({provider:'openai-compatible'},'inkling-2-mini'),{});
 assert.deepEqual(inklingSampling({provider:'llamacpp'},'other'),{});
});
test('sampling migration fixes only factory Inkling profiles once and retains explicit operator overrides',()=>{
 __setAssistantDbForTests(new Database(':memory:'));
 try{
  provisionLocalCodingAgent({});
  const factory=getAiProfile('langvision-default-code');assert.equal(factory.temperature,1);
  saveAiProfile({...factory,temperature:0});
  saveAiProfile({...factory,id:'custom-inkling',displayName:'Custom',temperature:0});
  assistantDebugDatabase().prepare("DELETE FROM ai_system_agents WHERE role='xp-inkling-sampling-v1'").run();
  provisionLocalCodingAgent({});assert.equal(getAiProfile(factory.id).temperature,1);assert.equal(getAiProfile('custom-inkling').temperature,0);
  saveAiProfile({...getAiProfile(factory.id),temperature:0});provisionLocalCodingAgent({});assert.equal(getAiProfile(factory.id).temperature,0);
 }finally{closeAssistantStore();}
});
