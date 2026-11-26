import React, { useState } from 'react';
import { Braces, ChevronDown, CheckCircle2, XCircle, CircleAlert, ExternalLink, ShieldCheck, ArrowDownRight, Copy, Terminal, Clock3, ListFilter } from 'lucide-react';

/** Visible transcript of an audited, composed Code Mode program; no pretend thinking. */
export function CodeModeActivity({ message, onHistoria = () => {}, detail = 'normal' }) {
  const payload=message.payload ?? {};
  const observations=Array.isArray(payload.observations)?payload.observations:[];
  const success=payload.success===true;
  const warnings=observations.some(step => step.success===false);
  const status=!success?'failed':warnings?'warning':'completed';
  const [copied,setCopied]=useState(false);
  const copy=async()=>{
    try { await navigator.clipboard.writeText(payload.code??'');setCopied(true); }
    catch {setCopied(false);}
  };
  return <article className={`assistant-message lv-code-mode-card is-${status}`}
    data-testid="assistant-code-mode" data-code-mode-status={status} data-code-mode-step-count={observations.length}>
    <div className="lv-code-mode-rail" aria-hidden="true"><span className="lv-code-mode-symbol"><Braces size={16}/></span></div>
    <div className="lv-code-mode-main">
      <div className="lv-code-mode-title">
        <div><strong>Code Mode</strong><span className="lv-code-mode-secondary">TypeScript tool orchestration</span></div>
        <span className={`lv-code-mode-state is-${status}`}>{status==='completed'?<CheckCircle2 size={14}/>:status==='warning'?<CircleAlert size={14}/>:<XCircle size={14}/>} {status==='completed'?'Completed':status==='warning'?'Completed with tool errors':'Stopped'}</span>
      </div>
      <div className="lv-code-mode-pills">
        <span><ListFilter size={12}/> {observations.length} tool step{observations.length===1?'':'s'}</span>
        {Number.isFinite(payload.durationMs)&&<span><Clock3 size={12}/> {payload.durationMs} ms</span>}
        {Number.isFinite(payload.steps)&&<span>{payload.steps} program instructions</span>}
      </div>
      {payload.error&&<p className="lv-code-mode-error" role="alert">{payload.error}</p>}
      <details className="lv-code-mode-source" open={detail==='verbose'}>
        <summary><Braces size={13}/> Program <ChevronDown size={13}/></summary>
        <div className="lv-code-mode-code-header"><span>Read-only interpreter · exact approval manifest for mutations</span>
          <button type="button" onClick={copy} title="Copy original Code Mode TypeScript source"><Copy size={12}/> {copied?'Copied':'Copy'}</button>
        </div>
        <pre className="lv-code-mode-code"><code>{String(payload.code??'').slice(0,16384)}</code></pre>
      </details>
      {observations.length>0&&<details className="lv-code-mode-steps" open={detail!=='summary'}>
        <summary><ArrowDownRight size={14}/> Execution steps <ChevronDown size={13}/></summary>
        <ol>{observations.map((step,index)=><li key={`${step.requestId}-${index}`} className={step.success?'is-success':'is-failed'}>
          <div className="lv-code-mode-step-marker" aria-hidden="true">{step.success?<CheckCircle2 size={13}/>:<XCircle size={13}/>}</div>
          <div className="lv-code-mode-step-body"><strong>{step.name}</strong>
            <small>{step.success?'Recorded operation':'Recorded failure'} · Step {index+1}</small>
            {step.error&&<p>{step.error}</p>}
          </div>
          {step.toolCallId&&<button type="button" className="lv-code-mode-trace" title="Open exact child tool receipt in Historia"
            onClick={()=>onHistoria(step.toolCallId,payload.userMessageId)}><ExternalLink size={13}/><span>Historia</span></button>}
        </li>)}</ol>
      </details>}
      {Array.isArray(payload.logs)&&payload.logs.length>0&&<details className="lv-code-mode-logs"><summary><Terminal size={14}/> Script logs <ChevronDown size={13}/></summary>
        <pre>{payload.logs.join('\n').slice(0,4096)}</pre></details>}
      <div className="lv-code-mode-provenance"><ShieldCheck size={13}/><span>Each tool executes through xp-evolution’s original authorization, audit and evidence pipeline. Viewing this card grants no permissions.</span></div>
    </div>
  </article>;
}
