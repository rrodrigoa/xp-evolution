import { createHash } from 'node:crypto';
import { reconcileTaskPlan } from '../shared/taskPlanning.js';

const ready = new WeakSet();
const parse = (value, fallback) => { try { return value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Additive, idempotent migration; original task table and historic rows survive. */
export function ensureTaskPlanTables(db) {
  if (ready.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS lv_task_plan_snapshots (
    turn_id TEXT NOT NULL, revision INTEGER NOT NULL, request_id TEXT NOT NULL,
    report_hash TEXT NOT NULL, report_json TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(turn_id,revision), UNIQUE(turn_id,request_id)
  );
  CREATE TABLE IF NOT EXISTS lv_task_plan_events (
    turn_id TEXT NOT NULL, revision INTEGER NOT NULL, event_ordinal INTEGER NOT NULL,
    event_json TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(turn_id,revision,event_ordinal)
  );
  CREATE INDEX IF NOT EXISTS idx_lv_task_plan_events_turn ON lv_task_plan_events(turn_id,revision,event_ordinal);`);
  const columns = new Set(db.pragma('table_info(ai_turn_tasks)').map(c=>c.name));
  if (!columns.has('subtasks_json')) db.exec("ALTER TABLE ai_turn_tasks ADD COLUMN subtasks_json TEXT NOT NULL DEFAULT '[]'");
  if (!columns.has('evidence_references_json')) db.exec("ALTER TABLE ai_turn_tasks ADD COLUMN evidence_references_json TEXT NOT NULL DEFAULT '[]'");
  if (!columns.has('plan_reason')) db.exec('ALTER TABLE ai_turn_tasks ADD COLUMN plan_reason TEXT');
  if (!columns.has('task_kind')) db.exec("ALTER TABLE ai_turn_tasks ADD COLUMN task_kind TEXT NOT NULL DEFAULT 'general'");
  const turnColumns = new Set(db.pragma('table_info(ai_turns)').map(c=>c.name));
  if (!turnColumns.has('current_subtask_id')) db.exec('ALTER TABLE ai_turns ADD COLUMN current_subtask_id TEXT');
  ready.add(db);
}

function previousSnapshot(db,turnId) {
  const row = db.prepare('SELECT * FROM lv_task_plan_snapshots WHERE turn_id=? ORDER BY revision DESC LIMIT 1').get(turnId);
  return row ? {revision:row.revision,progress:parse(row.report_json,{})} : null;
}
/**
 * Atomic complete-snapshot persistence + event ledger + current task state.
 * Old snapshots are never rewritten or deleted when the model removes work.
 */
export function saveTaskPlanSnapshot(db, {turnId, requestId, surface='ai', report, previous=null, observations=[]}) {
  if (typeof turnId !== 'string' || !turnId || typeof requestId !== 'string' || !requestId) throw new Error('An execution turn and request identity are required.');
  ensureTaskPlanTables(db);
  const timestamp = new Date().toISOString();
  return db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM ai_turns WHERE turn_id=?').get(turnId)) throw new Error('Task turn was not found.');
    const prior = previousSnapshot(db,turnId);
    const savedRequest = db.prepare('SELECT * FROM lv_task_plan_snapshots WHERE turn_id=? AND request_id=?').get(turnId,requestId);
    if (savedRequest) {
      if (savedRequest.report_hash !== digest(report)) throw new Error('A recorded task request ID cannot be reused with different contents.');
      return {...parse(savedRequest.report_json,{}),revision:savedRequest.revision,replayed:true};
    }
    // The last committed plan is the source of truth on resumption.
    const baseline = prior?.progress ?? previous;
    if (prior && previous && digest(prior.progress.tasks) !== digest(previous.tasks)) {
      throw new Error('Stale task snapshot. Reload the latest agent progress before updating tasks.');
    }
    const checked = reconcileTaskPlan(report,baseline,observations);
    const revision = (prior?.revision ?? 0) + 1;
    const progress = {...checked,revision};
    db.prepare('INSERT INTO lv_task_plan_snapshots(turn_id,revision,request_id,report_hash,report_json,created_at) VALUES(?,?,?,?,?,?)')
      .run(turnId,revision,requestId,digest(report),JSON.stringify(progress),timestamp);
    const eventInsert = db.prepare('INSERT INTO lv_task_plan_events(turn_id,revision,event_ordinal,event_json,created_at) VALUES(?,?,?,?,?)');
    checked.changes.forEach((event,i)=>eventInsert.run(turnId,revision,i,JSON.stringify(event),timestamp));
    // Preserve UNIQUE(turn_id,ordinal) while reordering. Removed rows stay
    // addressable in Historia with an explanation and are placed last.
    const priorMax = db.prepare('SELECT COALESCE(MAX(ordinal),0) AS value FROM ai_turn_tasks WHERE turn_id=?').get(turnId).value;
    db.prepare('UPDATE ai_turn_tasks SET ordinal=ordinal+? WHERE turn_id=?').run(Math.max(priorMax,checked.tasks.length) + 100,turnId);
    db.prepare('UPDATE ai_turns SET current_task_id=?, current_subtask_id=?, updated_at=? WHERE turn_id=?')
      .run(checked.currentTaskId ? `${turnId}-outcome-${checked.currentTaskId}` : null,checked.currentSubtaskId,timestamp,turnId);
    const upsert = db.prepare(`INSERT INTO ai_turn_tasks(task_id,turn_id,ordinal,title,surface,expected_tools_json,status,error,created_at,updated_at,subtasks_json,evidence_references_json,plan_reason,task_kind)
      VALUES(?,?,?,?,?,'[]',?,?,?,?,?,?,?,?)
      ON CONFLICT(task_id) DO UPDATE SET title=excluded.title,ordinal=excluded.ordinal,status=excluded.status,error=excluded.error,updated_at=excluded.updated_at,
        subtasks_json=excluded.subtasks_json,evidence_references_json=excluded.evidence_references_json,plan_reason=excluded.plan_reason,task_kind=excluded.task_kind`);
    checked.tasks.forEach((task,index)=>upsert.run(`${turnId}-outcome-${task.id}`,turnId,index+1,task.title,surface,
      task.status === 'blocked' ? 'needs-attention' : task.status,task.reason ?? null,timestamp,timestamp,
      JSON.stringify(task.subtasks ?? []),JSON.stringify(task.evidenceReferences ?? []),checked.planChangeReason ?? null,task.kind));
    const removedParents = checked.removedTasks.filter(task=>task.depth===0);
    for(const removed of removedParents) {
      db.prepare("UPDATE ai_turn_tasks SET status='removed',error=?,plan_reason=?,updated_at=? WHERE task_id=? AND turn_id=?")
        .run(checked.planChangeReason,checked.planChangeReason,timestamp,`${turnId}-outcome-${removed.id}`,turnId);
    }
    const removedRows=db.prepare("SELECT task_id FROM ai_turn_tasks WHERE turn_id=? AND status='removed' ORDER BY ordinal").all(turnId);
    const moveRemoved=db.prepare('UPDATE ai_turn_tasks SET ordinal=? WHERE task_id=?');
    removedRows.forEach((item,index)=>moveRemoved.run(checked.tasks.length+index+1,item.task_id));
    return progress;
  })();
}
export function listTaskPlanEvents(db, turnId, limit=200) {
  ensureTaskPlanTables(db);
  const n=Math.max(1,Math.min(500,Math.floor(Number(limit)||200)));
  return db.prepare('SELECT revision,event_ordinal,event_json,created_at FROM lv_task_plan_events WHERE turn_id=? ORDER BY revision DESC,event_ordinal DESC LIMIT ?')
    .all(turnId,n).reverse().map(row=>({...parse(row.event_json,{}),revision:row.revision,eventOrdinal:row.event_ordinal,createdAt:row.created_at}));
}
export function latestTaskPlan(db,turnId) {
  ensureTaskPlanTables(db);
  const row = previousSnapshot(db,turnId);
  return row ? {...row.progress,revision:row.revision} : null;
}
