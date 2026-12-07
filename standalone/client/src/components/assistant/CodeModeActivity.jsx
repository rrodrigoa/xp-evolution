import React, { useState } from 'react';
import { formatExpandedToolTranscript } from '../../../../shared/codeModeTranscript.js';
import { Braces, ChevronDown, CheckCircle2, XCircle, CircleAlert, ExternalLink, ShieldCheck, ArrowDownRight, Copy, Terminal, Clock3, ListFilter } from 'lucide-react';

/** Visible transcript of an audited, composed Code Mode program; no pretend thinking. */
export function CodeModeActivity({ message, toolCalls = [], onHistoria = () => {}, detail = 'normal',historical=false }) {
  const payload=message.payload ?? {};
  const observations=Array.isArray(payload.observations)?payload.observations:[];
  const receipts = new Map(toolCalls.map(call=>[call.id,call]));
  const parent = receipts.get(payload.requestId) ?? receipts.get(payload.toolCallId) ?? toolCalls.find(call=>call.name==='code.execute' && call.messageId===message.id);
  const manifest=Array.isArray(payload.manifestPreview)?payload.manifestPreview:(Array.isArray(payload.authorizedCalls)?payload.authorizedCalls:parent?.arguments?.authorizedCalls);
  const renderArgs = value => JSON.stringify(value,null,2);
  const success=payload.success===true;
  const warnings=observations.some(step => step.success===false);
  const status=!success?'failed':warnings?'warning':'completed';
  const [copied,setCopied]=useState(false);
  const [formatted,setFormatted]=useState(null),[formatError,setFormatError]=useState(''),[formatBusy,setFormatBusy]=useState(false);
  async function format(){
    if(formatted?.source===payload.code){setFormatted(null);return;}if(formatBusy)return;
    setFormatBusy(true);setFormatError('');
    try{const response=await fetch('/api/code-mode/format',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({source:payload.code??''})});
      const value=await response.json();if(!response.ok||value.displayOnly!==true)throw new Error(value.error??'Formatting unavailable');setFormatted({source:payload.code,code:value.formatted});
    }catch{setFormatError('Formatting unavailable; original source is shown.');}finally{setFormatBusy(false);}
  }
  const copy=async()=>{
    try { await navigator.clipboard.writeText(payload.code??'');setCopied(true); }
    catch {setCopied(false);}
  };
  function download(){
    const url=URL.createObjectURL(new Blob([payload.code??''],{type:'text/typescript;charset=utf-8',endings:'transparent'}));
    const link=document.createElement('a');link.href=url;link.download='code-mode-original.ts';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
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
        {payload.sourceKind&&<span>{payload.sourceKind==='host-template'?'Fixed action program':'Custom program'}</span>}
        {Number.isFinite(payload.manifestActionsUnused)&&<span>{payload.manifestActionsExecuted} declared actions dispatched · {payload.manifestActionsUnused} unused</span>}
        {Number.isFinite(payload.durationMs)&&<span><Clock3 size={12}/> {payload.durationMs} ms</span>}
        {Number.isFinite(payload.steps)&&<span>{payload.steps} program instructions</span>}
      </div>
      {payload.error&&<p className="lv-code-mode-error" role="alert">{payload.error}</p>}
      <details className="lv-code-mode-source" open={detail==='verbose'}>
        <summary><Braces size={13}/> Program <ChevronDown size={13}/></summary>
        <div className="lv-code-mode-code-header"><span>Read-only interpreter · exact approval manifest for mutations</span>
          <button type="button" onClick={copy} title={historical?'Copy displayed historical source (redaction applied)':'Copy original Code Mode TypeScript source'}><Copy size={12}/> {copied?'Copied':'Copy'}</button>
          <button type="button" onClick={download} title={historical?'Historical view with protected redaction':'Download exact source bytes; the Windows text clipboard may convert line endings'}>{historical?'Download displayed source':'Download original source'}</button>
          <button type="button" onClick={()=>void format()} disabled={formatBusy}>{formatted?.source===payload.code?'Show original source':'Format for reading'}</button>
        </div>
        {formatted?.source===payload.code&&<small>Formatted display only · copying uses the original source</small>}{formatError&&<small role="status">{formatError}</small>}
        <pre className="lv-code-mode-code"><code>{formatted?.source===payload.code?formatted.code:String(payload.code??'')}</code></pre>
        {Array.isArray(manifest)&&manifest.length>0&&<div className="lv-code-mode-manifest"><strong>Declared actions (not proof of execution; preview may be redacted/truncated)</strong><ol>{manifest.map((action,index)=><li key={index}><details><summary>tools.action({index}) · {action.name}</summary><pre>{renderArgs(action.arguments)}</pre></details></li>)}</ol></div>}
        {observations.length>0&&<details className="lv-code-mode-source"><summary>Expanded recorded operations (display only)</summary><pre className="lv-code-mode-code"><code>{formatExpandedToolTranscript(observations,id=>receipts.get(id)?.arguments)}</code></pre></details>}
      </details>
      {observations.length>0&&<details className="lv-code-mode-steps" open={detail!=='summary'}>
        <summary><ArrowDownRight size={14}/> Execution steps <ChevronDown size={13}/></summary>
        <ol>{observations.map((step,index)=><li key={`${step.requestId}-${index}`} className={step.success?'is-success':'is-failed'}>
          <div className="lv-code-mode-step-marker" aria-hidden="true">{step.success?<CheckCircle2 size={13}/>:<XCircle size={13}/>}</div>
          <div className="lv-code-mode-step-body"><strong>{step.name}</strong>
            <small>{step.success?'Recorded operation':'Recorded failure'} · Step {index+1}</small>
            {receipts.get(step.toolCallId)?.arguments!==undefined && <details><summary>Exact recorded input</summary><pre>{renderArgs(receipts.get(step.toolCallId).arguments)}</pre></details>}
            {step.inputPreview!=null && !receipts.has(step.toolCallId) && <details><summary>Recorded input preview</summary><pre>{renderArgs(step.inputPreview)}</pre></details>}
            {step.error&&<p>{step.error}</p>}
            {!receipts.has(step.toolCallId)&&step.inputPreview==null&&<small>Input receipt unavailable in this snapshot; inspect Historia.</small>}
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
