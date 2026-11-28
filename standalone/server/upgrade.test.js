import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import {createServer} from 'node:net';
import { createProjectStore } from './workspaceProjects.js';
import { scanProjectSkills } from './agentSkills.js';
import { validateLlamaConfig, llamaServerArgs, createLlamaServerManager, readNvidiaGpuMemory } from './llamaServerManager.js';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'langvision-upgrade-test-'));
function localModel(t) {
  const base = scratch();
  t.after(() => fs.rmSync(base, {recursive:true, force:true}));
  const modelPath = path.join(base, 'model.gguf');
  fs.writeFileSync(modelPath, Buffer.from('test only'));
  return {base, modelPath};
}

test('llama.cpp validates model path and bounded default memory settings', t => {
  const {modelPath} = localModel(t);
  const config = validateLlamaConfig({modelPath});
  assert.equal(config.context, 8192);
  assert.equal(config.parallel, 1);
  assert.equal(config.alias, 'local-model');
  assert.equal(config.cacheTypeK, 'f16');
});
test('llama.cpp server args enable Jinja tools and bind only to loopback', t => {
  const {modelPath} = localModel(t);
  const args = llamaServerArgs({modelPath, context:4096, gpuLayers:10, parallel:1, cacheTypeV:'q8_0'});
  assert.deepEqual(args.slice(0,5), ['--model', modelPath, '--alias', 'local-model', '--jinja']);
  assert.deepEqual(args.slice(args.indexOf('--host'),args.indexOf('--host')+2),['--host','127.0.0.1']);
  assert.deepEqual(args.slice(args.indexOf('--cache-type-v'),args.indexOf('--cache-type-v')+2),['--cache-type-v','q8_0']);
  assert.ok(args.includes('--no-webui'));
});
test('llama.cpp rejects invalid model and arbitrary/injected aliases', t => {
  const {modelPath} = localModel(t);
  assert.throws(()=>validateLlamaConfig({modelPath:modelPath+'.bad'}),/gguf/i);
  assert.throws(()=>validateLlamaConfig({modelPath, alias:'hello; && rm -rf /'}),/alias/i);
  assert.throws(()=>validateLlamaConfig({modelPath,context:1}),/Context/i);
  assert.throws(()=>validateLlamaConfig({modelPath,parallel:10}),/Parallel/i);
  assert.throws(()=>validateLlamaConfig({modelPath,batch:64,microBatch:128}),/Micro batch/i);
  assert.throws(()=>validateLlamaConfig({modelPath,cacheTypeK:'malicious'}),/KV-cache/i);
});
test('llama.cpp manager starts with argument list, no shell, and stops safely', async t => {
  const {base,modelPath} = localModel(t);
  const binary = path.join(base,'llama-server');
  fs.writeFileSync(binary,'test binary');
  let captured;
  const child = Object.assign(new EventEmitter(), { pid:1234, stdout:new EventEmitter(), stderr:new EventEmitter(), kill(signal){captured.signal=signal;this.emit('exit',0,signal);return true;} });
  const manager = createLlamaServerManager({binary, checkPort:async()=>{},spawnImpl:(file,args,options)=>{captured={file,args,options};return child;}});
  assert.equal(manager.status().state,'stopped');
  const running=await manager.start({modelPath});
  assert.equal(running.pid,1234);
  assert.equal(captured.options.shell,false);
  assert.equal(captured.file,binary);
  await assert.rejects(manager.start({modelPath}),/already managed/i);
  child.stderr.emit('data',Buffer.from('model loaded\n'));
  assert.ok(manager.status().logs.includes('model loaded'));
  manager.stop();
  assert.equal(captured.signal,'SIGTERM');
  assert.equal(manager.status().state,'stopped');
});
test('an occupied real loopback port prevents model spawning',async t=>{
 const {base,modelPath}=localModel(t),binary=path.join(base,'llama-server.exe');fs.writeFileSync(binary,'test binary');
 const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  let spawned=0;const manager=createLlamaServerManager({binary,spawnImpl:()=>{spawned++;assert.fail('Occupied port must not spawn a model');}});
  await assert.rejects(manager.start({modelPath,port:server.address().port}),error=>error.code==='LLAMA_PORT_UNAVAILABLE'&&error.status===409);
  assert.equal(spawned,0);assert.equal(manager.status().state,'stopped');
 }finally{await new Promise(resolve=>server.close(resolve));}
});
test('concurrent starts and stop during port checking cannot launch a stale model',async t=>{
 const {base,modelPath}=localModel(t),binary=path.join(base,'llama-server.exe');fs.writeFileSync(binary,'test binary');
 let release;const checked=new Promise(resolve=>release=resolve);let spawned=0;
 const manager=createLlamaServerManager({binary,checkPort:()=>checked,spawnImpl:()=>{spawned++;assert.fail('Canceled startup must not spawn');}});
 const first=manager.start({modelPath});assert.equal(manager.status().state,'checking-port');
 await assert.rejects(manager.start({modelPath}),/already managed or starting/);
 manager.stop();release();await assert.rejects(first,/canceled/);assert.equal(spawned,0);assert.equal(manager.status().state,'stopped');
});
test('project persistence isolates metadata and does not create access grants', t => {
  const root=scratch();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const store=createProjectStore({filename:path.join(root,'project-db.json')});
  const pr=store.create({name:' LangVision '});
  assert.match(pr.id,/^project-/);
  assert.equal(pr.name,'LangVision');
  assert.equal(store.list().length,1);
  const folder=path.join(root,'source');fs.mkdirSync(folder);
  const added=store.addFolder(pr.id,{path:folder});
  assert.equal(added.folders.length,1);
  assert.equal(added.activeFolderId,null);
  const fresh=createProjectStore({filename:path.join(root,'project-db.json')});
  assert.equal(fresh.get(pr.id).folders[0].path,folder);
  assert.throws(()=>fresh.addFolder(pr.id,{path:folder}),/already/i);
  fresh.rename(pr.id,{name:'Renamed'});
  assert.equal(fresh.get(pr.id).name,'Renamed');
  fresh.markActive(pr.id,added.folders[0].id);
  fresh.clearActive();
  assert.equal(fresh.get(pr.id).activeFolderId,null);
  fresh.removeFolder(pr.id,added.folders[0].id);
  assert.equal(fresh.get(pr.id).folders.length,0);
});
test('project folder validation blocks filesystem roots, symlinks, and relative paths', t => {
  const root=scratch();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const store=createProjectStore({filename:path.join(root,'project-db.json')});
  const pr=store.create({name:'safe'});
  assert.throws(()=>store.addFolder(pr.id,{path:'../outside'}),/absolute/i);
  assert.throws(()=>store.addFolder(pr.id,{path:path.parse(root).root}),/root/i);
  const link=path.join(root,'link');
  try { fs.symlinkSync(root,link,'dir'); } catch(error) { if (process.platform !== 'win32') throw error; else return; }
  assert.throws(()=>store.addFolder(pr.id,{path:link}),/symbolic/i);
});
test('skill discovery is instructions-only and verifies local license', t => {
  const root=scratch();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const path1=path.join(root,'.agents','skills','diagnosis');
  fs.mkdirSync(path1,{recursive:true});
  fs.writeFileSync(path.join(path1,'SKILL.md'), '---\nname: diagnosis\ndescription: Diagnose issues\n---\n# Evidence\nRead logs.');
  fs.writeFileSync(path.join(path1,'LICENSE'),'Apache License\nVersion 2.0, January 2004');
  const result=scanProjectSkills({folders:[{path:root}]});
  assert.equal(result.length,1);
  assert.equal(result[0].id,'diagnosis');
  assert.equal(result[0].license,'Apache-2.0');
  assert.ok(result[0].content.includes('Read logs.'));
});
test('unlicensed skills cannot be represented as verified', t => {
  const root=scratch();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const folder=path.join(root,'skills','unsigned');fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'SKILL.md'), '# useful text');
  const result=scanProjectSkills({folders:[{path:root}]});
  assert.equal(result[0].license,'unverified');
});

test('NVIDIA telemetry parses reported GPU memory without estimating allocations', async () => {
  const gpus = await readNvidiaGpuMemory({execute:(_binary,_args,_opts,cb)=>cb(null,'0, NVIDIA GeForce RTX 5090, 24576, 4096, 20480\n', '')});
  assert.equal(gpus.length, 1);
  assert.equal(gpus[0].totalMiB,24576);
  assert.equal(gpus[0].usedMiB,4096);
  assert.equal(gpus[0].freeMiB,20480);
});
