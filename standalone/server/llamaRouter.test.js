import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import { EventEmitter } from 'node:events';
import {validateLlamaConfig,llamaServerArgs,createLlamaServerManager,rejectManagedModelChangeWhileBusy} from './llamaServerManager.js';
const makeRoot = () => fs.mkdtempSync(path.join(os.tmpdir(),'langvision-llamarouter-'));
const cfg=(dir)=>({mode:'router',modelsDir:dir});
test('router uses one model maximum and reserves device memory',()=>{
 const dir=makeRoot();try{
  const args=llamaServerArgs(cfg(dir));
  assert.deepEqual(args.slice(0,6),['--models-dir',fs.realpathSync.native(dir),'--models-max','1','--models-memory-margin','1024']);
  assert.ok(!args.includes('--model'));assert.ok(args.includes('--jinja'));assert.ok(args.includes('127.0.0.1'));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('router rejects missing path, wrong mode and outside memory margin',()=>{
 assert.throws(()=>validateLlamaConfig({mode:'router',modelsDir:'C:/nonexistent'}));
 const dir=makeRoot();try{
 assert.throws(()=>validateLlamaConfig({...cfg(dir),memoryMarginMiB:99999}));
 assert.throws(()=>validateLlamaConfig({mode:'unknown',modelPath:''}));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('switch sends unload before load, rejects unknown IDs, serializes simultaneous calls',async()=>{
 const root=makeRoot();const binary=path.join(root,'llama-server.exe');fs.writeFileSync(binary,'');
 const calls=[];let current='thinking.gguf';
 const fetchImpl=async(url,opts={})=>{
  const endpoint=new URL(url).pathname;
  if(endpoint==='/models')return {ok:true,json:async()=>({data:['thinking.gguf','coding.gguf'].map(id=>({id,status:{value:id===current?'loaded':'unloaded'}}))})};
  const body=JSON.parse(opts.body);calls.push(`${endpoint}:${body.model}`);
  if(endpoint==='/models/unload')current=null;
  if(endpoint==='/models/load')current=body.model;
  return {ok:true,json:async()=>({success:true})};
 };
 const spawnImpl=()=>{const child=new EventEmitter();child.pid=123;child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>true;return child;};
 const manager=createLlamaServerManager({binary,spawnImpl,fetchImpl,checkPort:async()=>{}});
 await manager.start(cfg(root));
 const [a,b]=await Promise.all([manager.switchModel('coding.gguf'),manager.switchModel('thinking.gguf')]);
 assert.equal(a.requested,'coding.gguf');assert.equal(b.requested,'thinking.gguf');
 assert.deepEqual(calls,['/models/unload:thinking.gguf','/models/load:coding.gguf','/models/unload:coding.gguf','/models/load:thinking.gguf']);
 await assert.rejects(manager.switchModel('unknown.gguf'),/not registered/);
 fs.rmSync(root,{recursive:true,force:true});
});

test('manual model unload, stop and switch must reject an active coding run',()=>{
 let busy=true;assert.throws(()=>rejectManagedModelChangeWhileBusy(()=>busy),error=>error.status===409);
 busy=false;assert.doesNotThrow(()=>rejectManagedModelChangeWhileBusy(()=>busy));
});
