import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Cpu, HardDrive, Pause, Play, RefreshCcw, TriangleAlert } from 'lucide-react';
import { ProfileSettings } from './AssistantPanel.tsx';
const DEFAULT = { mode: 'single', modelsDir: '', memoryMarginMiB: 1024, modelPath: '', port: 8080, context: 8192, gpuLayers: 20, parallel: 1, batch: 512,
  microBatch: 128, flashAttention: 'auto', cacheTypeK: 'f16', cacheTypeV: 'f16', threads: 8, alias: 'local-model' };
async function api(method, path, body) {
  const res = await fetch('/api/llama' + path, { method, headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `llama.cpp request failed (${res.status})`);
  return data;
}
export function LlamaPanel({ workspaceId }) {
  const [draft, setDraftState] = useState(DEFAULT);
  const draftDirty=useRef(false);
  const setDraft=next=>{draftDirty.current=true;setDraftState(next);};
  const [status, setStatus] = useState(null);
  const [models,setModels]=useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const data = await api('GET', '/status');
    setStatus(data);
    if (data.config?.mode === 'router') { const list=await api('GET','/models');setModels(list.models??[]); } else setModels([]);
    if(!draftDirty.current)setDraftState({ ...DEFAULT, ...data.defaults, ...data.config });
  }, []);
  useEffect(() => { void refresh().catch(error => setError(error.message)); const interval = setInterval(() => void refresh().catch(() => {}), 5000); return () => clearInterval(interval); }, [refresh]);
  async function act(fn) { setBusy(true); setError(''); try { setStatus(await fn()); draftDirty.current=false; } catch (error) { setError(error.message); } finally { setBusy(false); } }
  const number = (key, label, min, max, help) => <label>{label}<input type="number" min={min} max={max}
    value={draft[key]} onChange={event => setDraft({ ...draft, [key]: Number(event.target.value) })}/>{help && <small>{help}</small>}</label>;
  return <section className="lv-model-page">
    <div className="lv-page-title"><span className="lv-eyebrow">LOCAL INFERENCE</span><h2>llama.cpp runtime</h2>
      <p>Run one controlled llama-server process and connect it to an OpenAI-compatible xp-evolution model profile.</p></div>
    <div className="lv-status-bar"><span className={'lv-runtime-dot' + (status?.pid ? ' is-live' : '')}/><strong>{status?.health?.state === 'ready' ? 'Server ready' : status?.pid ? `Server ${status.health?.state ?? 'starting'}` : 'Server stopped'}</strong>
      <span>{status?.pid ? `PID ${status.pid}` : 'No managed process'}</span><button type="button" onClick={() => void refresh()} title="Refresh status"><RefreshCcw size={16}/></button></div>
    {status?.gpus?.length ? <div className="lv-info-card"><Cpu size={17}/><div>{status.gpus.map(gpu => <p key={gpu.id}>{gpu.name}: {gpu.usedMiB.toLocaleString()} MiB used / {gpu.totalMiB.toLocaleString()} MiB dedicated VRAM ({gpu.freeMiB.toLocaleString()} MiB free)</p>)}</div></div> : null}
    <div className="lv-model-grid"><div className="lv-card"><h3><HardDrive size={17}/> Model & server</h3>
      <label>Model runtime<select value="single" disabled><option value="single">Inkling-2-Mini · Thinking and Coding</option></select></label>
      {draft.mode==='router' && <><label>Folder containing local GGUF models<input value={draft.modelsDir??''} onChange={e=>setDraft({...draft,modelsDir:e.target.value})} placeholder="D:\\Models"/></label>
      {number('memoryMarginMiB','Free VRAM reserve (MiB)',0,16384,'Router unloads the previous model before loading another.')}<p>Use model IDs from the router in the Thinking and Coding profiles. The node selects its own model; llama.cpp handles unloading the previous one.</p></>}
      {draft.mode!=='router' && <>
      <label>GGUF model (absolute local path)<input value={draft.modelPath} readOnly/></label>
      <label>Model API alias<input value={draft.alias} readOnly/></label>
      </>}
      {number('port', 'Loopback port', 1024, 65535)}
      {number('context', 'KV context tokens', 2048, 1048576, 'Inkling supports up to 1M tokens. Actual capacity depends on llama.cpp, memory and parallel slots. Restart and verify before using.')}
      {number('gpuLayers', 'GPU layers', 0, 999, 'Lower this if CUDA allocations fail.')}
      {number('parallel', 'Parallel slots', 1, 8, 'One minimizes KV-cache overhead.')}
      </div><div className="lv-card"><h3><Cpu size={17}/> Memory & throughput</h3>
      {number('batch', 'Logical batch tokens', 16, 8192)}
      {number('microBatch', 'Physical micro batch tokens', 16, 8192)}
      {number('threads', 'CPU threads', 1, 256)}
      <label>Flash attention<select value={draft.flashAttention} onChange={event => setDraft({ ...draft, flashAttention: event.target.value })}>
        <option value="auto">Auto</option><option value="on">On</option><option value="off">Off</option></select></label>
      <div className="lv-kv-row">{['cacheTypeK', 'cacheTypeV'].map((key, index) => <label key={key}>{index ? 'KV cache V' : 'KV cache K'}<select value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })}>
        {['f16','bf16','q8_0','q4_0','q5_0'].map(value => <option key={value}>{value}</option>)}</select></label>)}</div>
      </div></div>
    <div className="lv-model-actions"><button type="button" className="lv-primary" disabled={busy || Boolean(status?.pid) || !(draft.mode==='router' ? draft.modelsDir?.trim() : draft.modelPath.trim())} onClick={() => void act(() => api('POST', '/start', draft))}><Play size={16}/> Launch llama.cpp</button>
      <button type="button" disabled={busy || !status?.pid} onClick={() => void act(() => api('POST', '/stop', {}))}><Pause size={16}/> Stop server</button>
      {status?.endpoint && <span>API: <code>{status.endpoint}</code></span>}</div>
    {status?.config?.mode==='router' && <section className="lv-card lv-model-router-models"><h3><Cpu size={16}/> Loaded models · single residency</h3>
      {models.length===0?<p>Waiting for model discovery…</p>:models.map(item=><div className="lv-model-router-row" key={item.id}><strong>{item.id}</strong><small>{item.status}</small>
      <button disabled={busy||item.status==='loaded'} onClick={()=>void act(()=>api('POST','/models/switch',{model:item.id}))}>Load / switch</button>
      <button disabled={busy||item.status!=='loaded'} onClick={()=>void act(()=>api('POST','/models/unload',{model:item.id}))}>Unload</button></div>)}
      <p>Automatic profile-driven switching uses llama.cpp router autoload with --models-max 1; manual controls should only be used when there is no active generation.</p></section>}
    <div className="lv-info-card"><TriangleAlert size={17}/><p>Use the same alias in the model profile below. llama.cpp is launched with --jinja so tools can be called if the model's chat template supports them. Changing parameters requires a restart. Memory-fit depends on model size, quantization, context and GPU load. A failed process is reported; it cannot be guaranteed OOM-free. The managed server is bound to 127.0.0.1 and tool execution inside llama-server is disabled.</p></div>
    {error && <p role="alert" className="lv-error">{error}</p>}
    <details className="lv-card lv-model-logs"><summary>Runtime output / last exit</summary>
      <pre>{(status?.logs ?? []).join('\n') || 'No logs yet.'}</pre><small>{status?.lastError ?? (status?.lastExit ? JSON.stringify(status.lastExit) : '')}</small></details>
    <div className="lv-profile-wrapper"><ProfileSettings workspaceId={workspaceId} initiallyOpen={false}/></div>
  </section>;
}
