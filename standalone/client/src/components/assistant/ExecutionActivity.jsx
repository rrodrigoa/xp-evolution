import React from 'react';
import { normalizeAssistantMarkdown } from '../../../../shared/chatPresentation.js';
import { FileChangeCard, ApprovalFilePreview } from './FileChanges.jsx';
import { toolVisual, thinkingLines, groupGitFlow } from '../../../../shared/activityVisuals.js';
import { TaskTimelineEvent } from './TaskTimeline.jsx';
import { CodeModeActivity } from './CodeModeActivity.jsx';
import { SkillTimelineActivity } from './SkillLibraryPanel.jsx';
import { Activity, AlertCircle, CheckCircle2, ChevronDown, Clock3, ExternalLink, FileCheck2, FilePlus2, FileMinus2, FilePenLine, FileSymlink, GitBranch, Globe2, AppWindow, MonitorSmartphone, BrainCircuit, Database, Cpu, TerminalSquare, SearchCode, GitPullRequest, LoaderCircle, ShieldAlert, Wrench, ChevronRight, Info, Bot, MessageCircle } from 'lucide-react';

const ICONS = {files:FilePenLine,file_add:FilePlus2,file_remove:FileMinus2,file_move:FileSymlink,
  git:GitBranch,internet:Globe2,browser:AppWindow,desktop:MonitorSmartphone,terminal:TerminalSquare,
  search:SearchCode,thinking:BrainCircuit,memory:Database,evolution:GitPullRequest,model:Cpu,other:Wrench};
function EventIcon({ visual }) {
  const Icon = ICONS[visual.kind] ?? Wrench;
  return <span className={`lv-event-symbol tone-${visual.tone} ${visual.isPending ? 'is-live' : ''}`} aria-hidden="true"><Icon size={15}/></span>;
}
function ReasoningTrace({ value, active = false, verbose = false, Markdown }) {
  const [lineLimit,setLineLimit]=React.useState(80);
  const totalLines=typeof value==='string'?value.replace(/\r\n?/g,'\n').split('\n').filter(Boolean).length:0;
  const lines = thinkingLines(value,lineLimit);
  return <details className={`lv-reasoning-trace ${active ? 'is-live' : ''}`} data-testid="assistant-thinking" open={verbose}>
    <summary><span className="lv-brain-bubble" aria-hidden="true"><BrainCircuit size={16}/></span><span>{active ? 'Model reasoning in progress' : 'Provider-reported reasoning'}</span><span className="lv-thinking-count">{totalLines} lines</span><ChevronDown size={14}/></summary>
    <div className="lv-thinking-body" role="region" aria-label="Provider returned reasoning lines" aria-live="off">
      <p className="lv-thinking-caution">Displayed only when returned by the model; not verified execution evidence.</p>
      {lines.length ? <ol className="lv-thinking-lines">{lines.map(line => <li key={line.index}><span aria-hidden="true">{line.index}</span><div><Markdown>{line.text}</Markdown></div></li>)}</ol> : <p>Waiting for model output. The internal generation process is not exposed as a live trace.</p>}
      {totalLines>lineLimit&&<button type="button" onClick={()=>setLineLimit(limit=>limit+80)}>Show more returned reasoning ({totalLines-lineLimit} lines remaining)</button>}
    </div>
  </details>;
}
const normal = value => String(value ?? '').replace(/[_-]+/g, ' ').trim();
const terminal = new Set(['completed', 'success', 'failed', 'rejected', 'canceled', 'cancelled']);
function StatusGlyph({ status }) {
  if (status === 'failed' || status === 'rejected' || status === 'error') return <AlertCircle size={15} aria-hidden="true"/>;
  if (status === 'completed' || status === 'success') return <CheckCircle2 size={15} aria-hidden="true"/>;
  if (!terminal.has(status)) return <LoaderCircle size={15} className="lv-spin" aria-hidden="true"/>;
  return <Activity size={15} aria-hidden="true"/>;
}
export function ExecutionActivity({ item, detail = 'normal', onHistoria, onRequestRevision, conversation, Markdown,readOnly=false }) {
  if(readOnly)onRequestRevision=undefined;
  if (item.kind === 'tool-activity') {
    const actions = item.actions ?? [];
    const errors = actions.filter(action => action.status === 'failed' || action.error).length;
    const title = errors ? `${errors} tool operation${errors === 1 ? '' : 's'} failed` : actions.length === 1 ? normal(actions[0].toolName) : `${actions.length} tool operations`;
    return <article className={`assistant-message lv-tool-card ${errors ? 'lv-tool-failed' : ''}`} data-testid="assistant-tool-activity" data-role="assistant">
      <details className="lv-tool-group" open={detail !== 'summary' || errors > 0}>
        <summary><EventIcon visual={toolVisual(actions[0] ?? {})}/><span className="lv-tool-group-title">{title}</span><span className="lv-tool-count">{actions.length} call{actions.length === 1 ? '' : 's'}</span><ChevronDown size={14}/></summary>
        {item.thinking && detail !== 'summary' && <ReasoningTrace value={item.thinking} active={Boolean(item.message?.pending)} verbose={detail==='verbose'} Markdown={Markdown}/>}
        {item.message?.content && detail !== 'summary' && <div className="lv-tool-note"><Markdown>{item.message.content}</Markdown></div>}
        <div className="assistant-tool-activity-list lv-tool-list">
          {groupGitFlow(actions.map(a=>({...conversation?.toolCalls?.find(c=>c.id===a.actionId),...a}))).map((action, i) => <div key={action.actionId || i} className={`assistant-tool-activity-item lv-tool-row lv-flow-${action.visual.kind}`} style={{'--lv-flow-step':i}} data-testid="lv-tool-row" data-action-id={action.actionId} data-tool-name={action.toolName} data-status={action.status}>
            <span className="lv-tool-flow-marker"><EventIcon visual={action.visual}/><i className={`lv-flow-link ${action.continuation?'is-connected':''}`}/></span>
            <div className="lv-tool-data"><strong>{action.visual.label}</strong><span className="lv-tool-subtitle">{action.visual.path || action.explanation || normal(action.status)}</span><span className={`lv-operation-state is-${action.visual.phase}`}><StatusGlyph status={action.status}/>{normal(action.status)}</span>{action.error && <p className="lv-tool-error" role="alert" data-testid="assistant-tool-error">{action.error}</p>}</div>
            {action.actionId && !String(action.actionId).startsWith('requested-') && <button type="button" className="lv-trace-link" data-testid="assistant-tool-historia-link" title="Inspect this exact tool call in Historia" onClick={() => onHistoria(action.actionId, item.message?.payload?.userMessageId)}><ExternalLink size={13}/><span>Historia</span></button>}
          </div>)}
        </div>
        {actions.map(action => {const call=conversation?.toolCalls?.find(c=>c.id===action.actionId);
          return call?.name==='workspace.git_history' && Array.isArray(call.result?.graph)
            ? <details key={'git-'+call.id} className="lv-git-graph"><summary><GitBranch size={14}/> Git history · {call.result.branch || 'detached HEAD'} · {call.result.graph.length} graph rows</summary>
              <div className="lv-git-graph-rows" aria-label="Local Git commit graph">{call.result.graph.map((line,i)=><div key={i}><span className="lv-git-dag-glyph" aria-hidden="true">{line.match(/^[*|\\/ ._-]+/)?.[0]||'*'}</span><code>{line.replace(/^[*|\\/ ._-]+/,'').trimStart()}</code></div>)}</div>
              <p>Local commit topology only; no fetch or remote access performed.</p></details> : null;
        })}
        <div className="lv-inline-file-changes">{actions.map(action => {
          const call = conversation?.toolCalls?.find(value => value.id === action.actionId);
          return call && ['workspace.edit','workspace.patch'].includes(call.name)
            ? <FileChangeCard key={call.id} call={call} compact onHistoria={id => onHistoria(id, item.message?.payload?.userMessageId)} onRequestRevision={onRequestRevision}/> : null;
        })}</div>
        <p className="lv-disclosure">Tool arguments, evidence, retries and raw outputs are inspected in the linked Historia trace.</p>
      </details>
    </article>;
  }
  const { message } = item;
  if (message?.payload?.messageKind === 'skill-activity') return <SkillTimelineActivity message={message} onHistoria={onHistoria}/>;
  if (message?.payload?.messageKind === 'code-mode') return <CodeModeActivity message={message} toolCalls={conversation?.toolCalls??[]} onHistoria={onHistoria} detail={detail} historical={readOnly}/>;
  if (message?.payload?.messageKind === 'progress' && Array.isArray(message.payload?.progress?.tasks)) {
    return <TaskTimelineEvent message={message} detail={detail} onHistoria={onHistoria}
      working={conversation?.state === 'generating' && conversation?.messages?.filter(m=>m.payload?.messageKind === 'progress').at(-1)?.id === message.id}/>;
  }
  const payload = message.payload ?? {};
  const progress = payload.messageKind === 'node-status' || payload.messageKind === 'progress';
  if (detail === 'summary' && progress && !payload.finalAnswer && !payload.error) return null;
  return <article className={`assistant-message lv-chat-message is-${message.role}${message.pending ? ' is-pending' : ''}${progress ? ' is-progress' : ''}`}
      data-role={message.role} data-memory-message-id={message.id} data-pending={message.pending ? '1' : '0'} data-testid={payload.finalAnswer ? 'assistant-final-answer' : undefined}
      data-final-answer={payload.finalAnswer ? '1' : '0'} data-answer-source={payload.answerSource ?? ''}
      data-answer-validation={payload.answerValidation ?? ''} data-answer-turn-id={payload.turnId ?? ''} data-answer-evidence-count={payload.evidenceCount ?? 0}>
    <span className={`lv-chat-outer-node ${message.role==='user'?'is-user':payload.finalAnswer?'is-final':progress?'is-progress':'is-agent'}`} aria-hidden="true">{message.role==='user'?<MessageCircle size={14}/>:payload.finalAnswer?<CheckCircle2 size={14}/>:<Bot size={14}/>}</span>
    <div className="lv-chat-message-meta"><span>{payload.messageKind === 'node-status' ? payload.nodeLabel || 'Agent step' : progress ? 'Progress update' : message.role === 'user' ? 'You' : payload.finalAnswer ? 'Final result' : 'xp-evolution Agent'}</span>
      {progress && payload.nodeExecutionId && <button type="button" className="lv-trace-link" onClick={() => onHistoria(undefined, payload.userMessageId, payload.nodeExecutionId)}><ExternalLink size={12}/> Inspect step</button>}
      {payload.finalAnswer && <FileCheck2 size={13} aria-label="Final answer"/>}</div>
    {payload.messageKind === 'code-changes' && Array.isArray(payload.changes) && <details className="assistant-code-changes"><summary>Code changes · {payload.changes.filter(change => change.status === 'completed').length} of {payload.changes.length} completed</summary><ol>{payload.changes.map(change => <li key={change.id}>{change.title} <small>{change.status}</small></li>)}</ol></details>}
    {detail !== 'summary' && (payload.providerThinking || (message.pending && message.role==='assistant')) && <ReasoningTrace value={payload.providerThinking} active={Boolean(message.pending)} verbose={detail === 'verbose'} Markdown={Markdown}/>}
    {message.role === 'assistant' ? <Markdown>{normalizeAssistantMarkdown(message.content??'',{encoding:payload.contentEncoding??'plain'})}</Markdown> : <p>{message.content}</p>}
    {payload.finalAnswer && (payload.userMessageId || payload.turnId) && <button type="button" className="lv-final-trace" onClick={() => onHistoria(undefined, payload.userMessageId)}><Activity size={13}/> Inspect execution evidence <ExternalLink size={12}/></button>}
  </article>;
}

// Exact-action approval is a separate interaction, never a stylized assistant response.
export function ReviewApproval({ clarification, busy, onResolve, onInspect, Markdown }) {
  const approval = clarification.presentation?.kind === 'approval';
  const [draft, setDraft] = React.useState('');
  React.useEffect(() => setDraft(''), [clarification.id]);
  const approve = () => onResolve(clarification.id, 'approve');
  const deny = () => onResolve(clarification.id, 'deny');
  return <section className={`assistant-clarification lv-review ${approval ? 'is-approval' : 'is-question'}`} role="region" aria-label={approval ? 'Approval required' : 'Agent clarification'} data-testid="assistant-clarification" data-clarification-id={clarification.id} data-round={clarification.round}>
    <div className="lv-review-heading"><span className="lv-review-icon">{approval ? <ShieldAlert size={19}/> : <Info size={19}/>}</span><div><strong>{approval ? 'Approval required' : 'Agent needs your input'}</strong><small>{approval ? 'Execution is paused. Nothing below has been authorized yet.' : 'This run is waiting for a response.'}</small></div></div>
    {onInspect && <button type="button" className="lv-review-inspect" onClick={onInspect}><ExternalLink size={12}/> Inspect pending action in Historia</button>}
    <div className="lv-review-prompt"><Markdown>{clarification.prompt || (approval ? 'Review the prepared actions below.' : 'Please clarify the request.')}</Markdown></div>
    {approval ? <>
      <div className="lv-review-explanation"><div><small>Why this is requested</small><p>{clarification.presentation?.reason || 'The agent needs authorization to continue.'}</p></div><div><small>What should happen</small><p>{clarification.presentation?.expectedOutcome || 'Only these prepared calls may execute.'}</p></div></div>
      {clarification.presentation?.riskExplanation && <p className="lv-approval-scope" role="note"><ShieldAlert size={13}/>{clarification.presentation.riskExplanation}</p>}
      {clarification.presentation?.repeatWarning && <p className="lv-repeat-alert" role="alert">{clarification.presentation.repeatWarning}</p>}
      <div className="lv-review-actions" aria-label="Prepared operations">{(clarification.presentation?.actions ?? []).map((action, index) => <details className="lv-review-action" key={`${action.requestId}-${index}`}><summary><EventIcon visual={toolVisual({name:action.name, preview:action.preview,status:'pending'})}/><strong>{toolVisual({name:action.name, preview:action.preview,status:'pending'}).label}</strong><span>{action.repeated ? 'Repeated action' : 'Review arguments'}</span><ChevronDown size={14}/></summary><p>Request ID: <code>{action.requestId}</code></p>{action.preview && <><p>{action.preview.summary ?? 'Action details'}</p><ApprovalFilePreview action={action} onFeedback={value => setDraft(value)}/><details className="lv-approval-raw-preview"><summary>Original operation preview</summary><pre>{JSON.stringify(action.preview, null, 2)}</pre></details></>}{!action.preview && <p>Exact arguments and revision evidence are available in Historia. Inspect them before approval.</p>}</details>)}</div>
      <p className="lv-approval-scope"><ShieldAlert size={13}/> {clarification.presentation?.scope || 'Approval applies only to these exact prepared calls, not to future agent actions.'}</p>
      <div className="lv-review-buttons"><button className="lv-review-deny" type="button" disabled={busy} onClick={deny}>Deny</button><button className="lv-review-allow" type="button" disabled={busy} onClick={approve}><CheckCircle2 size={15}/> Approve these actions once</button></div>
      <label className="lv-review-feedback">Alternative instructions (does not approve)<textarea rows={2} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Describe a safer alternative or specify a change"/></label>
      <button type="button" className="lv-review-send-feedback" disabled={busy || !draft.trim()} onClick={() => {onResolve(clarification.id, draft.trim());setDraft('');}}>Send alternative instructions</button>
    </> : <>
      {clarification.presentation?.reason && <p className="lv-review-reason">{clarification.presentation.reason}</p>}
      {clarification.recommendation && <p><strong>Suggested:</strong> {clarification.recommendation}</p>}
      <div className="lv-review-buttons">{(clarification.options ?? []).map(option => <button key={option} type="button" disabled={busy} onClick={() => onResolve(clarification.id, option)}>{option}</button>)}</div>
      <label className="lv-review-feedback">Your response<textarea rows={2} value={draft} onChange={event => setDraft(event.target.value)} placeholder="Type a clarification" onKeyDown={event => {if (event.key === 'Enter' && !event.shiftKey && draft.trim()) {event.preventDefault();onResolve(clarification.id, draft.trim());setDraft('');}}}/></label>
      <button type="button" className="lv-review-send-feedback" disabled={busy || !draft.trim()} onClick={() => {onResolve(clarification.id, draft.trim());setDraft('');}}>Continue</button>
    </>}
  </section>;
}
