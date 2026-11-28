import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { Router } from 'express';
import {createServer} from 'node:net';
import { inferenceDefaults, requireInklingConfig, INKLING_MODEL } from './inferenceConfig.js';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const integer = (value, min, max, label) => {
  if (!Number.isInteger(value) || value < min || value > max) fail(`${label} must be an integer from ${min} to ${max}.`);
  return value;
};
const defaults = Object.freeze({ mode: 'single', modelsDir: '', memoryMarginMiB: 1024, port: 8080, context: 8192, parallel: 1, gpuLayers: 20, batch: 512,
  microBatch: 128, flashAttention: 'auto', cacheTypeK: 'f16', cacheTypeV: 'f16', threads: 8, alias: 'local-model' });
const cacheTypes = ['f32', 'f16', 'bf16', 'q8_0', 'q4_0', 'q4_1', 'iq4_nl', 'q5_0', 'q5_1'];
export function validateLlamaConfig(raw = {}) {
  const config = { ...defaults, ...raw };
  if (!['single', 'router'].includes(config.mode)) fail('Select single or router model mode.');
  if (config.mode === 'router') {
    if (typeof config.modelsDir !== 'string' || !path.isAbsolute(config.modelsDir) || !fs.statSync(config.modelsDir, {throwIfNoEntry:true})?.isDirectory())
      fail('Router mode requires an existing absolute model directory.');
    config.modelsDir = fs.realpathSync.native(config.modelsDir);
    config.memoryMarginMiB = integer(config.memoryMarginMiB, 0, 16384, 'GPU memory margin MiB');
    config.modelPath = '';
  } else {
    if (typeof config.modelPath !== 'string' || !path.isAbsolute(config.modelPath) || !/\.gguf$/i.test(config.modelPath)) fail('Choose an absolute path to a local .gguf model file.');
    let stat;
    try { stat = fs.statSync(config.modelPath); } catch { fail('The GGUF model file does not exist.'); }
    if (!stat.isFile()) fail('GGUF model path must refer to a file.');
  }
  for (const [key, min, max, label] of [
    ['port', 1024, 65535, 'Port'], ['context', 2048, 1048576, 'Context'], ['parallel', 1, 8, 'Parallel slots'],
    ['gpuLayers', 0, 999, 'GPU layers'], ['batch', 16, 8192, 'Batch'],
    ['microBatch', 16, 8192, 'Micro batch'], ['threads', 1, 256, 'CPU threads']
  ]) config[key] = integer(config[key], min, max, label);
  if (config.microBatch > config.batch) fail('Micro batch must not exceed batch.');
  if (typeof config.alias !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(config.alias)) fail('Model alias must be a simple identifier.');
  if (!['auto', 'on', 'off'].includes(config.flashAttention)) fail('Flash Attention must be auto, on, or off.');
  if (!cacheTypes.includes(config.cacheTypeK) || !cacheTypes.includes(config.cacheTypeV)) fail('Unsupported KV-cache type.');
  return Object.fromEntries(Object.keys(defaults).concat(['modelPath']).map(key => [key, config[key]]));
}
export function llamaServerArgs(config) {
  const c = validateLlamaConfig(config);
  return [ ...(c.mode === 'router' ? ['--models-dir', c.modelsDir, '--models-max', '1', '--models-memory-margin', String(c.memoryMarginMiB)] : ['--model', c.modelPath, '--alias', c.alias]), '--jinja', '--host', '127.0.0.1', '--port', String(c.port),
    '--ctx-size', String(c.context), '--parallel', String(c.parallel),
    '--n-gpu-layers', String(c.gpuLayers), '--batch-size', String(c.batch), '--ubatch-size', String(c.microBatch),
    '--threads', String(c.threads), '--flash-attn', c.flashAttention,
    '--cache-type-k', c.cacheTypeK, '--cache-type-v', c.cacheTypeV,
    ...(c.mode==='single'&&c.alias===INKLING_MODEL?['--temp','1','--top-p','1','--top-k','0','--min-p','0']:[]),
    '--no-webui' ];
}
export async function readNvidiaGpuMemory({ execute = execFile } = {}) {
  try {
    const raw = await new Promise((resolve, reject) => execute('nvidia-smi', [
      '--query-gpu=index,name,memory.total,memory.used,memory.free', '--format=csv,noheader,nounits',
    ], { timeout: 1500, windowsHide: true, maxBuffer: 8192 }, (error, stdout) => error ? reject(error) : resolve(stdout)));
    const gpus = String(raw).trim().split(/\r?\n/).filter(Boolean).map(line => {
      const parts = line.split(',').map(s => s.trim());
      const freeMiB = Number(parts.pop()), usedMiB = Number(parts.pop()), totalMiB = Number(parts.pop());
      const id = Number(parts.shift()), name = parts.join(',').trim();
      return { id, name, totalMiB, usedMiB, freeMiB };
    });
    return gpus.length && gpus.every(gpu => Number.isFinite(gpu.totalMiB) && gpu.totalMiB > 0) ? gpus : null;
  } catch { return null; } // Missing NVIDIA tools should not prevent server management.
}
export async function assertLlamaPortAvailable(port){
  await new Promise((resolve,reject)=>{
    const server=createServer();
    server.once('error',error=>reject(Object.assign(new Error(`The fixed llama.cpp port ${port} is unavailable (${error.code}). No model process was started.`),{status:409,code:'LLAMA_PORT_UNAVAILABLE'})));
    server.listen({host:'127.0.0.1',port,exclusive:true},()=>server.close(resolve));
  });
}
export function createLlamaServerManager({ binary = process.env.LANGVISION_LLAMA_SERVER_BIN ?? '', spawnImpl = spawn, fetchImpl = fetch, checkPort=assertLlamaPortAvailable } = {}) {
  let child = null, config = null, startedAt = null, lastExit = null, lastError = null, switching = false;
  let starting=false,startRevision=0;
  let queue = Promise.resolve();
  let logs = [];
  const append = value => {
    const safe = String(value).replace(/[\x00-\x08\x0e-\x1f]/g, '').slice(0, 2048);
    logs = [...logs, ...safe.split(/\r?\n/).filter(Boolean)].slice(-100);
  };
  function status() {
    return { managed: true, state: starting?'checking-port':switching ? 'switching-model' : child ? 'running-or-starting' : 'stopped', pid: child?.pid ?? null,
      startedAt, config, lastExit, lastError, logs: logs.slice(-40), endpoint: config ? `http://127.0.0.1:${config.port}/v1` : null };
  }
  async function start(input){
    if(child||starting)fail('A llama.cpp process is already managed or starting. Stop it before reconfiguring.',409);
    const proposed=validateLlamaConfig(input),revision=++startRevision;starting=true;
    try{await checkPort(proposed.port);if(revision!==startRevision)fail('Model startup was canceled.',409);starting=false;return spawnModel(proposed);}
    finally{if(revision===startRevision)starting=false;}
  }
  function spawnModel(input) {
    if (child) fail('A llama.cpp process is already managed. Stop it before reconfiguring.', 409);
    if (!binary || !path.isAbsolute(binary) || !fs.statSync(binary, { throwIfNoEntry: false })?.isFile()) {
      fail('Set LANGVISION_LLAMA_SERVER_BIN to an existing absolute llama-server executable path.');
    }
    const proposed = validateLlamaConfig(input);
    const args = llamaServerArgs(proposed);
    config = proposed;
    logs = [];
    lastError = null;
    lastExit = null;
    // No shell, no arbitrary flags, no remote hosts. This API must be exposed on loopback only.
    const processRef = spawnImpl(binary, args, { shell: false, windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    child = processRef;
    startedAt = new Date().toISOString();
    processRef.stdout?.on('data', append);
    processRef.stderr?.on('data', append);
    processRef.on('error', error => { lastError = `llama.cpp launch failed: ${error.code ?? error.message}`; append(lastError); if (child === processRef) child = null; });
    processRef.on('exit', (code, signal) => {
      lastExit = { code, signal, at: new Date().toISOString() };
      if (child === processRef) child = null;
    });
    return status();
  }
  async function health() {
    if (!child || !config) return { state: 'stopped' };
    try {
      const response = await fetchImpl(`http://127.0.0.1:${config.port}/health`, { signal: AbortSignal.timeout(1500), redirect: 'error' });
      if (response.status === 503) return { state: 'loading', httpStatus: response.status };
      if (!response.ok) return { state: 'unhealthy', httpStatus: response.status };
      const body = await response.json().catch(() => ({}));
      return { state: body.status === 'loading model' ? 'loading' : 'ready', httpStatus: response.status };
    } catch { return { state: 'starting' }; }
  }
  function stop() {
    startRevision++;starting=false;
    if (child) {
      const stopped = child.kill('SIGTERM');
      if (!stopped) fail('Unable to signal llama-server. Inspect the process manually.', 409);
    }
    return status();
  }
  async function listModels() {
    if (!child || config?.mode !== 'router') return { models: [], router: false };
    const response = await fetchImpl(`http://127.0.0.1:${config.port}/models`, { signal: AbortSignal.timeout(5000), redirect:'error' });
    if (!response.ok) fail(`llama.cpp models endpoint returned ${response.status}`, 503);
    const value = await response.json();
    return { router:true, models: Array.isArray(value?.data) ? value.data.map(item => ({ id:String(item.id).slice(0,180),
      status:item.status?.value ?? item.status ?? 'unknown', memory:item.memory?.effective ?? null })) : [] };
  }
  function modelRequest(pathname, model) {
    if (!child || config?.mode !== 'router') fail('Start llama.cpp router mode to switch models.',409);
    if (typeof model !== 'string' || !model || model.length > 180) fail('Select a discovered model ID.');
    return fetchImpl(`http://127.0.0.1:${config.port}${pathname}`, {method:'POST',headers:{'content-type':'application/json'},
      body: JSON.stringify({model}), signal:AbortSignal.timeout(120000), redirect:'error'}).then(async response => {
      if (!response.ok) fail(`llama.cpp ${pathname} failed: HTTP ${response.status}`,503);
      return response.json();
    });
  }
  function switchModel(target, { unloadOnly = false } = {}) {
    const work = async () => {
      switching = true;
      try {
        const listing = await listModels();
        if (!listing.models.some(item => item.id === target)) fail('Model is not registered in the local llama.cpp router.',404);
        // Explicitly unload old models before loading another; --models-max 1
        // is an independent native guard. Do not kill an in-flight request.
        for (const item of listing.models) if (item.status === 'loaded' && (unloadOnly ? item.id === target : item.id !== target)) {
          await modelRequest('/models/unload', item.id);
        }
        if (!unloadOnly) await modelRequest('/models/load',target);
        return {requested: target, unloaded: unloadOnly, ...(await listModels())};
      } finally { switching = false; }
    };
    const result = queue.then(work);
    queue = result.catch(()=>{});
    return result;
  }
  return { start, stop, status, health, listModels, switchModel };

}

export function rejectManagedModelChangeWhileBusy(isBusy) {
  if (isBusy()) fail('A coding-agent execution is active. Cancel or finish it before changing the managed model.', 409);
}
export function createLlamaRouter({ manager, isBusy = () => false }) {
  const router = Router();
  const wrap = fn => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (error) { res.status(error.status ?? 422).json({ error: error.message }); }
  };
  router.get('/status', wrap(async () => ({ ...manager.status(), defaults: inferenceDefaults, health: await manager.health(), gpus: await readNvidiaGpuMemory() })));
  const requireIdle=() => rejectManagedModelChangeWhileBusy(isBusy);
  router.post('/start', wrap(req => { requireIdle(); return manager.start(requireInklingConfig({ ...inferenceDefaults, ...req.body })); }));
  router.post('/stop', wrap(() => { requireIdle(); return manager.stop(); }));
  router.get('/models',wrap(() => manager.listModels()));
  router.post('/models/switch',wrap(req => { requireIdle(); return manager.switchModel(req.body?.model); }));
  router.post('/models/unload',wrap(req => { requireIdle(); return manager.switchModel(req.body?.model,{unloadOnly:true}); }));
  return router;
}
