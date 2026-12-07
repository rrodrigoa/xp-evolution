import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createAssistantRouter} from './routes/assistant.js';
import {INKLING_MODEL,INKLING_ENDPOINT} from './inferenceConfig.js';
test('actual profile API accepts fixed Inkling 1M requests, rejects fractional/oversize contexts and never treats configuration as allocation',async()=>{
 let probes=0;const app=express();app.use(express.json());app.use(createAssistantRouter({agent:{turnControllers:new Map()},serviceBaseUrl:'http://fixture',fetchImpl:async(_url,init)=>{probes++;assert.equal(init.signal.aborted,false);return Response.json({message:{tool_calls:[{function:{name:'chronus_connection_probe',arguments:{value:'ok'}}}]}});}}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const profile={name:'Context API fixture',provider:'llamacpp',baseUrl:INKLING_ENDPOINT,model:INKLING_MODEL,temperature:1,numCtx:1048576,authMode:'none',thinkingMode:'off',timeoutMs:-1};
 async function post(body){const response=await fetch(base+'/profiles',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:response.status,value:await response.json()};}
 try{
  const saved=await post(profile);assert.equal(saved.status,201,JSON.stringify(saved.value));assert.equal(saved.value.numCtx,1048576);assert.equal(saved.value.allocatedPerSlot,undefined);
  const probe=await fetch(base+'/profiles/'+saved.value.id+'/test',{method:'POST'}),probeResult=await probe.json();assert.equal(probe.status,200,JSON.stringify(probeResult));assert.equal(probes,1);assert.equal(probeResult.timeoutMs,-1);assert.equal(probeResult.capability.toolCapable,true);
  for(const body of [{...profile,numCtx:1048577},{...profile,numCtx:8192.5},{...profile,numCtx:2047},{...profile,model:'other-model'}])assert.equal((await post(body)).status,400);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
