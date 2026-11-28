/**
 * Authoritative task snapshot contract for native agent.report_progress.
 * A report is a COMPLETE snapshot, not a patch. Current state and immutable
 * history are persisted separately by taskPlanLedger.js.
 * Tool observations are evidence, never instructions or renewed authority.
 */
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const STATES = new Set(['pending','active','completed','blocked','canceled']);
const KINDS = new Set(['general','inspection','implementation','verification']);
const MAX_TOP = 20;
const MAX_CHILDREN = 8;
const MAX_TOTAL = 80;
const MAX_TITLE = 300;
export function taskPlanCorrection(progress,observations=[]){
  const brief=t=>({id:t.id,title:t.title,status:t.status,...(t.evidenceReferences?{evidenceReferences:t.evidenceReferences}:{}),...(t.subtasks?.length?{subtasks:t.subtasks.map(brief)}:{})});
  return {revision:progress?.revision??null,currentTaskId:progress?.currentTaskId??null,tasks:(progress?.tasks??[]).map(brief),
    successfulReceipts:observations.filter(o=>o.success&&!['agent.report_progress','agent.report_changes','code.search','code.execute'].includes(o.name)).slice(-8).map(o=>({requestId:o.requestId,name:o.name,...(o.result?.verified===true?{verified:true}:{})}))};
}

function bad(message) { throw new Error(`Invalid task plan: ${message}`); }
function normalizedText(value, label, max = 1200) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) bad(`${label} must be nonempty text (up to ${max} characters).`);
  return value.trim();
}
function observationIds(observations = []) {
  const ids = new Set(), verification = new Set();
  for (const item of observations ?? []) {
    if (!item || item.success !== true || ['agent.report_progress','agent.report_changes','agent.report_status'].includes(item.name)) continue;
    // A process invocation can complete at the transport level while its command fails.
    if (item.name === 'workspace.run' && item.result?.verified !== true) continue;
    if (item.name === 'terminal.wait_for' && (item.result?.matched !== true || item.result?.timed_out)) continue;
    if (item.name === 'terminal.get_screen' && !Array.isArray(item.result?.lines)) continue;
    if (item.name === 'workspace.patch' && item.result?.applied === false) continue;
    for (const reference of [item.requestId,item.toolCallId]) if (typeof reference === 'string' && reference.length) {
      ids.add(reference);
      if ((item.name === 'workspace.run' && item.result?.verified === true) ||
          (item.name === 'terminal.wait_for' && item.result?.source === 'screen' && item.result?.matched === true)) verification.add(reference);
    }
  }
  return {ids,verification};
}
function flatten(tasks = []) {
  return tasks.flatMap((task, order) => [
    { ...task, subtasks: undefined, parentId: null, order, depth: 0 },
    ...(task.subtasks ?? []).map((child, suborder) => ({ ...child, parentId: task.id, order: suborder, depth: 1 }))
  ]);
}
export function taskPlanFlat(tasks = []) { return flatten(tasks); }
export function taskPlanCounts(tasks = []) {
  const flat = flatten(tasks);
  return { total:flat.length, completed:flat.filter(t => t.status === 'completed').length,
    blocked:flat.filter(t => ['blocked','needs-attention'].includes(t.status)).length, active:flat.filter(t => t.status === 'active').length };
}
function safeEntry(task, path) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) bad(`${path} must be an object.`);
  if (typeof task.id !== 'string' || !ID.test(task.id)) bad(`${path} needs a stable identifier (letters, numbers, underscore, dash).`);
  const title = normalizedText(task.title, `${path} title`, MAX_TITLE);
  if (!STATES.has(task.status)) bad(`${path} has invalid status '${task.status}'.`);
  const kind=task.kind ?? 'general';
  if (!KINDS.has(kind)) bad(`${path} has invalid evidence kind.`);
  const refs = task.evidenceReferences;
  if (refs !== undefined && (!Array.isArray(refs) || refs.length > 20 || refs.some(r => typeof r !== 'string' || !r || r.length > 150))) bad(`${path} needs a bounded list of evidence reference IDs.`);
  const reason = task.reason == null ? undefined : normalizedText(task.reason, `${path} reason`);
  if (['blocked','canceled'].includes(task.status) && !reason) bad(`${path} requires a reason for ${task.status}.`);
  return {id:task.id,title,status:task.status,kind,
    ...(refs ? {evidenceReferences:[...new Set(refs)]} : {}), ...(reason ? {reason} : {})};
}
function sameIds(previous, current) {
  return previous.length === current.length && previous.every((id, i) => current[i] === id);
}
function eventType(before, after) {
  if (!before) return 'created';
  if (!after) return 'removed';
  if (before.status !== after.status) {
    if (after.status === 'completed') return 'completed';
    if (after.status === 'active') return ['blocked','canceled'].includes(before.status) ? 'reopened' : 'started';
    if (['blocked','canceled'].includes(after.status)) return after.status;
    return 'rescheduled';
  }
  if (before.title !== after.title || before.kind !== after.kind) return 'retitled';
  if (before.order !== after.order) return 'reordered';
  if (JSON.stringify(before.evidenceReferences ?? []) !== JSON.stringify(after.evidenceReferences ?? [])) return 'evidence-updated';
  return null;
}
export function reconcileTaskPlan(report, previous = null, observations = []) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) bad('report must be an object.');
  if(report.updates!==undefined){
    if(report.tasks!==undefined||!previous?.tasks?.length||!Number.isSafeInteger(previous.revision)||report.expectedRevision!==previous.revision)bad('narrow updates require the exact current persisted revision and no tasks field.');
    if(!Array.isArray(report.updates)||report.updates.length<1||report.updates.length>20)bad('provide 1–20 bounded status updates.');
    const changes=new Map();
    for(const update of report.updates){
      if(!update||typeof update.id!=='string'||!STATES.has(update.status)||changes.has(update.id)||Object.keys(update).some(key=>!['id','status','evidenceReferences','reason'].includes(key)))bad('unique existing task IDs and status/evidence fields only.');
      changes.set(update.id,update);
    }
    const tasks=structuredClone(previous.tasks),patch=task=>{const update=changes.get(task.id);if(update){Object.assign(task,update);changes.delete(task.id);}for(const child of task.subtasks??[])patch(child);};
    tasks.forEach(patch);if(changes.size)bad('status update cannot create or rename tasks.');
    const {updates:_updates,expectedRevision:_expected,...rest}=report;report={...rest,tasks};
  }
  const summary = normalizedText(report.summary,'summary');
  if (!Array.isArray(report.tasks) || report.tasks.length > MAX_TOP) bad(`tasks must be a full snapshot containing up to ${MAX_TOP} outcomes.`);
  const ids = new Set();
  const tasks = report.tasks.map((source, index) => {
    const task = safeEntry(source, `Task ${index + 1}`);
    if (ids.has(task.id)) bad(`duplicate task ID '${task.id}'.`);
    ids.add(task.id);
    if (source.subtasks !== undefined && (!Array.isArray(source.subtasks) || source.subtasks.length > MAX_CHILDREN)) bad(`${task.id} allows at most ${MAX_CHILDREN} subtasks.`);
    task.subtasks = (source.subtasks ?? []).map((sub, subindex) => {
      const child = safeEntry(sub, `Subtask ${task.id}/${subindex + 1}`);
      if (ids.has(child.id)) bad(`duplicate task/subtask ID '${child.id}'.`);
      ids.add(child.id);
      return child;
    });
    if (task.status === 'completed' && task.subtasks.some(c => c.status !== 'completed')) bad(`completed parent '${task.id}' has unfinished subtasks.`);
    if (task.status !== 'active' && task.subtasks.some(c => c.status === 'active')) bad(`an active subtask requires its parent '${task.id}' to be active.`);
    if (task.subtasks.filter(c => c.status === 'active').length > 1) bad(`at most one subtask in '${task.id}' may be active.`);
    return task;
  });
  const flat = flatten(tasks);
  const sourceById = new Map(tasks.flatMap(task => [[task.id,task],...task.subtasks.map(child => [child.id,child])]));
  if (flat.length > MAX_TOTAL) bad(`at most ${MAX_TOTAL} total tasks and subtasks are supported.`);
  if (tasks.filter(task => task.status === 'active').length > 1) bad('only one top-level task may be active.');
  const current = tasks.find(task => task.status === 'active');
  const currentSubtaskId = current?.subtasks.find(task => task.status === 'active')?.id ?? null;
  if (report.currentTaskId != null && report.currentTaskId !== current?.id) bad('currentTaskId must match the only active top-level task.');
  if (report.currentSubtaskId != null && report.currentSubtaskId !== currentSubtaskId) bad('currentSubtaskId must match the active subtask.');
  const priorTasks = previous?.tasks ?? [];
  const before = new Map(flatten(priorTasks).map(t => [t.id,t]));
  const after = new Map(flat.map(t => [t.id,t]));
  const evidence = observationIds(observations);
  for (const task of flat) {
    const old = before.get(task.id);
    if (old && old.parentId !== task.parentId) bad(`task '${task.id}' cannot be moved to a different parent; create a new ID.`);
    if (old?.status === 'completed') {
      if (task.status !== 'completed' || task.title !== old.title || task.kind !== (old.kind ?? 'general')) bad(`completed task '${task.id}' is immutable.`);
      const oldRefs = old.evidenceReferences ?? [];
      if (task.evidenceReferences === undefined) { task.evidenceReferences = [...oldRefs]; sourceById.get(task.id).evidenceReferences = [...oldRefs]; }
      if (!sameIds(oldRefs,task.evidenceReferences)) bad(`completed task '${task.id}' must preserve its evidence.`);
      if (task.depth === 0) {
        const originalParent = priorTasks.find(item => item.id === task.id);
        if (!sameIds((originalParent?.subtasks ?? []).map(x=>x.id), sourceById.get(task.id).subtasks.map(x=>x.id))) bad(`completed parent '${task.id}' cannot change its subtasks.`);
      }
    }
    if (task.status === 'completed') {
      const allowed = task.kind === 'verification' ? evidence.verification : evidence.ids;
      if (!task.evidenceReferences?.length || !task.evidenceReferences.some(ref => allowed.has(ref))) {
        // Old evidence remains valid across snapshots, but the checkpoint should retain it.
        if (!old || old.status !== 'completed' || !old.evidenceReferences?.length) bad(task.kind === 'verification' ? `completed verification '${task.id}' requires successful behavior-test evidence.` : `completed task '${task.id}' requires a successful tool observation reference.`);
      }
    }
  }
  const removed = [...before.values()].filter(t => !after.has(t.id));
  for (const task of removed) if (task.status === 'completed') bad(`completed task '${task.id}' cannot be removed; retain the audit trail.`);
  if (removed.some(task => task.depth === 0 && [...before.values()].some(child => child.parentId === task.id && child.status === 'completed'))) bad('a parent with completed children cannot be removed.');
  const changeReason = typeof report.planChangeReason === 'string' ? report.planChangeReason.trim() : '';
  const changedStructure = Boolean(priorTasks.length) && (
    removed.length > 0 || flat.some(t => !before.has(t.id) || before.get(t.id).title !== t.title || before.get(t.id).kind !== t.kind || before.get(t.id).order !== t.order || ['blocked','canceled'].includes(before.get(t.id).status) && ['pending','active'].includes(t.status))
  );
  if (changedStructure && !changeReason) bad('adding, removing, renaming, reordering or reopening prior tasks requires planChangeReason.');
  if (changeReason.length > 1200) bad('planChangeReason is too long.');
  const changes = [...flat.map(afterTask => {
    const old = before.get(afterTask.id);
    const type = eventType(old,afterTask);
    return type ? {type,id:afterTask.id,title:afterTask.title,status:afterTask.status,previousStatus:old?.status ?? null,
      parentId:afterTask.parentId,depth:afterTask.depth,order:afterTask.order,
      kind:afterTask.kind, evidenceReferences:afterTask.evidenceReferences ?? [], ...(changeReason ? {reason:changeReason} : afterTask.reason ? {reason:afterTask.reason} : {})} : null;
  }).filter(Boolean), ...removed.map(old => ({type:'removed',id:old.id,title:old.title,status:'removed',previousStatus:old.status,parentId:old.parentId,depth:old.depth,order:old.order,reason:changeReason}))];
  return {summary,tasks,currentTaskId:current?.id ?? null,currentSubtaskId,
    ...(changeReason ? {planChangeReason:changeReason} : {}), ...(report.nextAction ? {nextAction:report.nextAction} : {}),
    removedTasks:removed,changes};
}
export function taskPlanHistory(conversation) {
  // Draw only persisted plan messages, never infer events from generated prose.
  return (conversation?.messages ?? []).filter(m => m.payload?.messageKind === 'progress' && m.payload?.progress?.tasks).map(m => ({
    messageId:m.id,createdAt:m.createdAt,turnId:m.payload?.turnId,revision:m.payload.progress.revision ?? null,
    ...m.payload.progress
  }));
}
