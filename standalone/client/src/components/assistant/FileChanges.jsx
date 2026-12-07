import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Code2, FileDiff, FilePlus2, FileX2, GitCommitHorizontal, MessageSquareText, ShieldCheck } from 'lucide-react';
import { presentFileChange, reviewReference, summarizeChanges } from '../../../../shared/fileChangeReview.js';

const shortName = path => String(path ?? '').split(/[\\/]/).at(-1);
const prefix = kind => kind === 'add' ? '+' : kind === 'remove' ? '−' : ' ';

/** Shared bounded hunk renderer for exact action previews and saved comparisons. */
export function FileDiffHunks({diff,path,selected=null,onSelect=null}){
 return <div className="lv-diff-hunks" role="region" aria-label={`Review changes in ${path}`}>
  {diff.hunks.map((hunk,index)=><div className="lv-diff-hunk" key={`${index}:${hunk.oldStart}`}>
   <div className="lv-diff-hunk-header">@@ -{hunk.oldStart},{hunk.oldCount} +{hunk.newStart},{hunk.newCount} @@</div>
   {hunk.rows.map((line,i)=><div key={`${index}:${i}`} className={`lv-diff-line is-${line.kind}${selected?.oldLine===line.oldLine&&selected?.newLine===line.newLine?' is-selected':''}`}>
    <span className="lv-diff-line-number">{line.oldLine??''}</span><span className="lv-diff-line-number">{line.newLine??''}</span>
    <span className="lv-diff-sign">{prefix(line.kind)}</span><code className="lv-diff-content">{line.text||' '}</code>
    {onSelect&&line.kind!=='context'&&<button className="lv-diff-line-comment" type="button" aria-label={`Comment on ${path}, ${line.kind==='add'?'new':'old'} line ${line.newLine??line.oldLine}`} onClick={()=>onSelect({oldLine:line.oldLine,newLine:line.newLine})}><MessageSquareText size={12}/></button>}
   </div>)}
  </div>)}
  {(diff.truncated||diff.coarse)&&<p className="lv-file-change-caption">{diff.truncated?'The inline view is truncated.':'Large changes are displayed as replacement blocks.'} Historia retains the authoritative prepared action.</p>}
 </div>;
}

export function FileChangeCard({ call, compact = false, onHistoria, onRequestRevision, onApprovalFeedback, defaultOpen = false }) {
  const change = useMemo(() => presentFileChange(call), [call]);
  const [selected, setSelected] = useState(null);
  const [comment, setComment] = useState('');
  if (!change) return null;
  const { diff } = change;
  const add = diff.available ? diff.additions : null;
  const del = diff.available ? diff.deletions : null;
  const canComment = Boolean(onRequestRevision || onApprovalFeedback);
  const askRevision = () => {
    const note = reviewReference(change, comment || 'Please revisit this edit.', selected || {});
    if (onApprovalFeedback) onApprovalFeedback(note);
    else onRequestRevision?.(note);
    setComment('');
  };
  return <section className={`lv-file-change ${compact ? 'is-compact' : ''}`} data-testid="lv-file-change" data-file={change.path} data-status={change.status}>
    <details className="lv-file-change-details" defaultOpen={defaultOpen}>
      <summary className="lv-file-change-heading">
        {change.operation === 'delete' ? <FileX2 size={15}/> : change.operation === 'write' && diff.available && diff.oldLines === 0 ? <FilePlus2 size={15}/> : <FileDiff size={15}/>}
        <span className="lv-file-change-path" title={change.path}><strong>{shortName(change.path)}</strong><small>{change.path}</small></span>
        <span className="lv-file-change-stats" aria-label="Line change statistics">{add !== null ? <><span className="lv-file-added">+{add}</span><span className="lv-file-removed">−{del}</span></> : <span>Diff unavailable</span>}</span>
        <span className={`lv-file-change-state lv-file-change-state-${change.status}`}>{change.status}</span>
        <ChevronDown size={14} className="lv-file-chevron"/>
      </summary>
      <div className="lv-file-change-body">
        <p className="lv-file-change-caption">{change.status === 'proposed' ? 'Proposed edit · no file change has been authorized' : change.status === 'applied' ? 'Applied edit · snapshot of the approved operation, not a live Git diff' : `${change.status} operation · persisted tool status`}. {change.revision}.</p>
        {change.error && <p className="lv-file-change-error" role="alert">{change.error}</p>}
        {diff.available ? diff.hunks.length ? <FileDiffHunks diff={diff} path={change.path} selected={selected} onSelect={canComment?setSelected:null}/> : <p className="lv-file-change-caption">{diff.newlineChanged ? 'The file’s final newline changed.' : diff.crlfChanged ? 'Only line-ending encoding changed.' : 'The saved before and after snapshots contain no line changes.'}</p>
          : change.partialHunks?.length ? <div className="lv-file-patch-hunks"><p>This patch saved replacement fragments without absolute line locations. Select Historia to inspect the exact operation.</p>{change.partialHunks.map((h, i) => <details key={i}><summary>Replacement fragment {i + 1}</summary><pre className="lv-diff-removed-block">{h.find}</pre><pre className="lv-diff-added-block">{h.replace}</pre></details>)}</div>
            : <p className="lv-file-change-caption">{diff.reason} {change.operation === 'rename' && change.destination ? `Destination: ${change.destination}.` : ''}</p>}
        <div className="lv-file-change-footer">
          {onHistoria && <button type="button" onClick={() => onHistoria(change.actionId)}><Code2 size={13}/> Inspect exact tool call in Historia</button>}
          {selected && <span className="lv-file-selected-line">Selected {selected.newLine != null ? `new line ${selected.newLine}` : `old line ${selected.oldLine}`}</span>}
        </div>
        {canComment && <form className="lv-file-change-comment" onSubmit={event => {event.preventDefault();askRevision();}}>
          <input aria-label={`Review comment for ${change.path}`} value={comment} onChange={event => setComment(event.target.value)} maxLength={2000} placeholder="Ask the agent to revise this change…"/>
          <button type="submit"><MessageSquareText size={13}/> {onApprovalFeedback ? 'Send feedback, not approval' : 'Add to chat'}</button>
        </form>}
      </div>
    </details>
  </section>;
}

/** Accessible per-conversation review, not an implicit Git stage/revert operation. */
export function ConversationChanges({ conversation, onHistoria, onRequestRevision }) {
  const report = useMemo(() => summarizeChanges(conversation?.toolCalls), [conversation?.toolCalls]);
  const [visible, setVisible] = useState(false);
  if (!report.changes.length) return null;
  const calls = (conversation?.toolCalls ?? []).filter(call => report.changes.some(change => change.actionId === call.id));
  return <section className="lv-changes-review" aria-label="Conversation file changes" data-testid="lv-changes-review">
    <button type="button" className="lv-changes-toggle" aria-expanded={visible} onClick={() => setVisible(value => !value)}>
      <GitCommitHorizontal size={15}/><strong>{report.files} file{report.files === 1 ? '' : 's'} in {report.changes.length} edit{report.changes.length === 1 ? '' : 's'}</strong>
      {report.applied > 0 && <span className="lv-change-completed"><ShieldCheck size={12}/> {report.applied} applied</span>}
      {report.pending > 0 && <span className="lv-change-pending">{report.pending} awaiting approval</span>}
      {report.failed > 0 && <span>{report.failed} failed</span>}
      <span className="lv-file-change-stats"><span className="lv-file-added">+{report.additions}{report.incompleteCounts ? "*" : ""}</span><span className="lv-file-removed">−{report.deletions}{report.incompleteCounts ? "*" : ""}</span></span>
      {visible ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
    </button>
    {visible && <div className="lv-changes-pane">{calls.map(call => <FileChangeCard key={call.id} call={call} onHistoria={onHistoria} onRequestRevision={onRequestRevision}/>)}
      <p className="lv-file-change-caption">Line counts sum saved applied-operation snapshots, not net Git changes. An asterisk means some applied operations did not have full diff previews and are excluded from those counts. Inspect your worktree before staging or reverting.</p>
    </div>}
  </section>;
}

/** The human approval payload has previews but never assumes that approval already happened. */
export function ApprovalFilePreview({ action, onFeedback }) {
  if (!['workspace.edit', 'workspace.patch'].includes(action?.name) || !action.preview) return null;
  const summary = String(action.preview.summary ?? '');
  const match = /^(?:write|delete|rename|mkdir|Patch)\s+(.+)$/i.exec(summary);
  const operation = action.name === 'workspace.patch' ? 'patch' : summary.split(' ', 1)[0];
  return <FileChangeCard compact call={{ id: action.requestId, name: action.name, arguments: {operation, path: action.preview.path ?? match?.[1] ?? 'Requested file'}, preview: action.preview, status: 'pending', risk: 'write', expectedRevision: action.fingerprint ?? null }} onApprovalFeedback={onFeedback}/>;
}
