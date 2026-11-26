import React from 'react';
import { ChevronDown, ChevronRight, CheckCircle2, Circle, CircleDot, Clock3,
  GitBranch, ListTree, ListTodo, MinusCircle, PauseCircle, Play, RefreshCcw,
  ShieldAlert, TimerReset, ExternalLink, ArrowRight, PlusCircle, History } from 'lucide-react';
import { taskPlanCounts } from '../../../../shared/taskPlanning.js';

const STATUS_LABELS = {pending:'Queued',active:'In progress',completed:'Completed',blocked:'Blocked',canceled:'Canceled',removed:'Removed','needs-attention':'Blocked'};
const EVENTS = {
  created:{label:'Added',Icon:PlusCircle,tone:'blue'},started:{label:'Started',Icon:Play,tone:'cyan'},
  completed:{label:'Completed',Icon:CheckCircle2,tone:'green'},blocked:{label:'Blocked',Icon:ShieldAlert,tone:'amber'},
  canceled:{label:'Canceled',Icon:PauseCircle,tone:'slate'},removed:{label:'Removed',Icon:MinusCircle,tone:'red'},
  reopened:{label:'Reopened',Icon:RefreshCcw,tone:'violet'},retitled:{label:'Renamed',Icon:ListTodo,tone:'slate'},
  reordered:{label:'Reordered',Icon:GitBranch,tone:'slate'},rescheduled:{label:'Rescheduled',Icon:Clock3,tone:'slate'},
  'evidence-updated':{label:'Evidence updated',Icon:CheckCircle2,tone:'green'}
};
function DateLabel({value}) {
  const date = value && new Date(value);
  return date && !Number.isNaN(date.valueOf()) ? <time dateTime={value} title={date.toLocaleString()}>{date.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}</time> : null;
}
function Status({status,active,kind}) {
  const label=status==='completed'&&kind==='verification'?'Verified':STATUS_LABELS[status] || status;
  return <span className={`lv-task-status state-${status || 'pending'}${active ? ' live' : ''}`} aria-label={label}>
    {status==='completed' ? <CheckCircle2 size={13}/> : status==='blocked'||status==='needs-attention' ? <ShieldAlert size={13}/>
      : status==='canceled'||status==='removed' ? <MinusCircle size={13}/> : status==='active' ? <CircleDot size={13}/> : <Circle size={12}/>}
    <span>{label}</span></span>;
}
function jumpToTask(id) {
  if (!id || typeof document==='undefined') return false;
  const matched=[...document.querySelectorAll('[data-timeline-task-id]')].filter(node=>node.getAttribute('data-timeline-task-id')===id);
  const target=matched.at(-1);
  if (!target) return false;
  target.closest('.lv-task-event-list')?.setAttribute('open','');
  document.querySelectorAll('.lv-task-highlight').forEach(node=>node.classList.remove('lv-task-highlight'));
  target.scrollIntoView({behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto':'smooth',block:'center'});
  target.classList.add('lv-task-highlight');
  target.querySelector('button')?.focus({preventScroll:true});
  window.setTimeout(()=>target.classList.remove('lv-task-highlight'),1800);
  return true;
}
function Item({task,activeId,depth=0,disabled=false}) {
  const sub=depth>0;
  const id=task.id;
  return <li className={`lv-task-outline-row${sub?' is-subtask':''}`} data-plan-outline-task-id={id} data-task-status={task.status}>
    <button type="button" className="lv-task-navigate" title={`Find ${task.title} in the execution timeline`} onClick={()=>jumpToTask(id)}>
      <span className="lv-task-outline-track" aria-hidden="true"/>
      <span className="lv-task-outline-body"><strong>{task.title}</strong><Status status={task.status} active={id===activeId} kind={task.kind}/></span>
      <ArrowRight size={13} aria-hidden="true"/>
    </button>
    {task.reason && ['blocked','canceled','needs-attention'].includes(task.status) && <p className="lv-task-why">{task.reason}</p>}
    {Array.isArray(task.subtasks) && task.subtasks.length>0 && <ol className="lv-task-children" aria-label={`${task.title} subtasks`}>{task.subtasks.map(child=><Item key={child.id} task={child} activeId={activeId} depth={depth+1}/>)}</ol>}
  </li>;
}
export function TaskOverview({plan,working=false}) {
  const tasks=(plan?.tasks??[]).filter(t=>t.status!=='removed');
  if (!tasks.length) return null;
  const counts=taskPlanCounts(tasks);
  const focus=plan.currentSubtaskId??plan.currentTaskId?.split('-outcome-').at(-1);
  return <details className="lv-task-overview" open data-testid="lv-task-overview">
    <summary><span className={`lv-plan-icon${working?' is-live':''}`} aria-hidden="true"><ListTree size={17}/></span>
      <span className="lv-plan-heading"><strong>Execution plan</strong><small>{counts.completed} of {counts.total} tasks and subtasks completed</small></span>
      <span className="lv-plan-progress-number">{counts.total?Math.round(counts.completed/counts.total*100):0}%</span><ChevronDown size={15}/></summary>
    <div className="lv-plan-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={counts.total} aria-valuenow={counts.completed} aria-label="Completed tasks and subtasks">
      <div style={{width:`${counts.total?counts.completed/counts.total*100:0}%`}}/></div>
    {counts.blocked>0 && <p className="lv-plan-warning"><ShieldAlert size={14}/> {counts.blocked} blocked item{counts.blocked===1?'':'s'} need attention</p>}
    <ol className="lv-task-outline">{tasks.map(task=><Item key={task.id} task={task} activeId={focus}/>)}</ol>
    {Array.isArray(plan.planEvents) && plan.planEvents.length>0 && <details className="lv-plan-audit" data-testid="lv-plan-audit"><summary><History size={13}/> Revision history · {plan.planEvents.length} recorded transitions</summary>
      <ol>{plan.planEvents.map(event=><li key={`${event.revision}:${event.eventOrdinal}`}><span>v{event.revision}</span> <strong>{EVENTS[event.type]?.label || event.type}</strong> {event.title} <DateLabel value={event.createdAt}/></li>)}</ol>
      <p>Full immutable revision records remain available even when older chat messages are outside the current message window.</p>
    </details>}
    <p className="lv-task-navigation-hint">Select a task to jump to its latest update in the timeline. Completed tasks require successful tool receipts; verification steps need test evidence.</p>
  </details>;
}
function ChangeRow({change}) {
  const meta=EVENTS[change.type]??{label:change.type||'Updated',Icon:Circle,tone:'slate'};
  const Icon=meta.Icon;
  return <li data-timeline-task-id={change.id} data-task-event={change.type} data-task-depth={change.depth??0} className={`lv-task-event-row is-${meta.tone}`}>
    <span className="lv-task-event-connector" aria-hidden="true"><Icon size={14}/></span>
    <div className="lv-task-event-description"><span className="lv-task-event-type">{change.kind==='verification'&&change.type==='completed'?'Test verified':meta.label}{change.depth===1?' subtask':''}</span><strong>{change.title}</strong>
      {change.reason && ['blocked','canceled','removed','reopened','rescheduled'].includes(change.type) && <small className="lv-task-event-reason">{change.reason}</small>}
      {change.type==='completed' && (change.evidenceReferences?.length??0)>0 && <small className="lv-task-evidence"><CheckCircle2 size={11}/> {change.evidenceReferences.length} tool receipt{change.evidenceReferences.length===1?'':'s'} recorded</small>}
    </div>
    <span className="lv-task-event-status">{STATUS_LABELS[change.status]??change.status}</span>
  </li>;
}
export function TaskTimelineEvent({message,detail='normal',onHistoria=()=>{},working=false}) {
  const progress=message?.payload?.progress;
  if (!progress || !Array.isArray(progress.tasks)) return null;
  const changes=progress.changes??[];
  const counts=taskPlanCounts(progress.tasks);
  // Keep the first few real transitions in the DOM even when collapsed.
  // This lets the outline jump open a plan event in Summary mode.
  const visible=detail==='summary' ? changes.slice(0,8) : changes;
  const title=progress.revision===1?'Plan created':'Plan updated';
  return <article className={`lv-execution-plan-event assistant-message${working?' is-live':''}`} data-memory-message-id={message.id} data-timeline-message-id={message.id} data-testid="lv-plan-timeline-event">
    <div className="lv-execution-spine"><span className={`lv-plan-event-icon${working?' is-pulsing':''}`}><ListTodo size={17}/></span><i/></div>
    <div className="lv-plan-event-content">
      <header><span className="lv-plan-revision"><ListTree size={14}/> {title} {progress.revision ? `· v${progress.revision}`:''}</span><DateLabel value={message.createdAt}/>
        {message.payload?.nodeExecutionId && <button type="button" onClick={()=>onHistoria(undefined,message.payload?.userMessageId,message.payload.nodeExecutionId)} aria-label="Inspect task planning node in Historia" title="Inspect in Historia"><ExternalLink size={13}/></button>}
      </header>
      <p className="lv-plan-event-summary">{progress.summary}</p>
      <div className="lv-plan-event-metrics"><span><CheckCircle2 size={13}/>{counts.completed}/{counts.total} completed</span>
        {counts.blocked>0&&<span className="is-blocked"><ShieldAlert size={13}/>{counts.blocked} blocked</span>}
        {progress.currentTaskId&&<span><CircleDot size={13}/> Current: {progress.currentSubtaskId || progress.currentTaskId}</span>}</div>
      {progress.planChangeReason && <p className="lv-plan-change-reason"><RefreshCcw size={13}/><span><strong>Why the plan changed</strong> {progress.planChangeReason}</span></p>}
      {visible.length>0 && <details className="lv-task-event-list" open={detail!=='summary'}><summary>{changes.length} plan change{changes.length===1?'':'s'} <ChevronRight size={13}/></summary>
        <ol>{visible.map((change,i)=><ChangeRow key={`${progress.revision??'legacy'}:${change.id}:${i}`} change={change}/>)}</ol></details>}
      {!changes.length && <p className="lv-plan-nochanges">Task statuses unchanged. Summary recorded for this execution.</p>}
      {detail==='summary' && changes.length>visible.length && <small>{changes.length-visible.length} additional planning changes hidden in Summary mode.</small>}
    </div>
  </article>;
}
