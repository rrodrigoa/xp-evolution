import {phaseTransition,DEFAULT_PHASE} from './harnessEvolutionPolicy.js';
/** Reference persistence adapter. Authorization and gate lookup are host-owned and not supplied by model. */
export function createHarnessPhaseStore(db,{authorize,resolveGate}){
  if(typeof authorize!=='function'||typeof resolveGate!=='function')throw new TypeError('Independent authorization and gate resolver required');
  db.exec(`CREATE TABLE IF NOT EXISTS lv_harness_phase(workspace_id TEXT PRIMARY KEY,mode TEXT NOT NULL,revision INTEGER NOT NULL,killed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lv_harness_phase_audit(workspace_id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(workspace_id,revision));`);
  const get=workspaceId=>{const row=db.prepare('SELECT mode,revision,killed FROM lv_harness_phase WHERE workspace_id=?').get(workspaceId);return row?{mode:row.mode,revision:row.revision,killed:!!row.killed}:{mode:DEFAULT_PHASE,revision:0,killed:false};};
  const transition=db.transaction((workspaceId,{next,expectedRevision,actor,gateRef,killSwitch=false,resetKillSwitch=false})=>{
    const current=get(workspaceId);if(current.revision!==expectedRevision)throw new Error('Stale phase revision');const approval=authorize({workspaceId,actor,action:killSwitch?'kill':resetKillSwitch?'reset-kill':'transition',next});if(approval?.authorized!==true||typeof approval.reviewer!=='string')throw new Error('Unauthorized phase change');
    if(current.killed&&!resetKillSwitch&&!killSwitch)throw new Error('Kill switch is latched');if(resetKillSwitch&&next!=='teacher')throw new Error('Reset only in teacher mode');
    const order=['teacher','supervised','autonomous'];const gate=!killSwitch&&order.indexOf(next)>order.indexOf(current.mode)?resolveGate({workspaceId,current:current.mode,next,gateRef}):null;const result=phaseTransition({current:current.mode,next,approval,gate,killSwitch});const value={mode:result.mode,revision:current.revision+1,killed:killSwitch||current.killed&&!resetKillSwitch};
    db.prepare('INSERT INTO lv_harness_phase VALUES(?,?,?,?) ON CONFLICT(workspace_id) DO UPDATE SET mode=excluded.mode,revision=excluded.revision,killed=excluded.killed').run(workspaceId,value.mode,value.revision,Number(value.killed));
    db.prepare('INSERT INTO lv_harness_phase_audit VALUES(?,?,?)').run(workspaceId,value.revision,JSON.stringify({previous:current,next:value,reviewer:approval.reviewer,gateRef:gateRef??null,reason:result.reason,at:new Date().toISOString()}));return value;
  });
  return {get,transition,audit:workspaceId=>db.prepare('SELECT body FROM lv_harness_phase_audit WHERE workspace_id=? ORDER BY revision DESC LIMIT 100').all(workspaceId).reverse().map(x=>JSON.parse(x.body))};
}
