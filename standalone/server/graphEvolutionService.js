import {randomUUID} from 'node:crypto';
import {safeMutation, compareScenarioResults, proposedRecoveryMutation, graphFingerprint} from '../shared/graphEvolution.js';
const err=(message,status=422)=>Object.assign(new Error(message),{status});
const now=()=>new Date().toISOString();
/** Persistent shadow candidates. Active revision and its permissions are immutable. */
export function createGraphEvolutionService({db,loadBase,validate,saveDraft,evaluator=null}={}) {
  if(!db?.prepare || !db?.exec || !loadBase || !validate)throw new Error('Graph evolution requires a database, pinned graph loader and native graph validator.');
  db.exec(`
    CREATE TABLE IF NOT EXISTS lv_evo_settings(workspace_id TEXT PRIMARY KEY,enabled INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS lv_evo_candidates(
      id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,workflow_id TEXT NOT NULL,base_version INTEGER NOT NULL,
      base_hash TEXT NOT NULL,candidate_hash TEXT NOT NULL,definition_json TEXT NOT NULL,mutation_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN('proposed','evaluating','evaluated','rejected','drafted')),
      eval_json TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS lv_evo_project_idx ON lv_evo_candidates(workspace_id,created_at);
  `);
  const enabled=workspaceId=>Boolean(db.prepare('SELECT enabled FROM lv_evo_settings WHERE workspace_id=?').get(workspaceId)?.enabled);
  const setEnabled=(workspaceId,value)=>{
    if(typeof workspaceId!=='string'||!workspaceId||typeof value!=='boolean')throw err('Project ID and enabled flag are required.');
    db.prepare('INSERT INTO lv_evo_settings(workspace_id,enabled) VALUES(?,?) ON CONFLICT(workspace_id) DO UPDATE SET enabled=excluded.enabled').run(workspaceId,+value);
    return {workspaceId, enabled:value, strategy:value?'shadow-candidate-only':'off'};
  };
  const rowToCandidate=row=>row ? ({id:row.id,workspaceId:row.workspace_id,workflowId:row.workflow_id,baseVersion:row.base_version,
    baseHash:row.base_hash,candidateHash:row.candidate_hash,status:row.status,
    mutation:JSON.parse(row.mutation_json),evaluation:row.eval_json?JSON.parse(row.eval_json):null,
    createdAt:row.created_at,updatedAt:row.updated_at}) : null;
  const list=workspaceId=>db.prepare('SELECT * FROM lv_evo_candidates WHERE workspace_id=? ORDER BY created_at DESC LIMIT 50').all(workspaceId).map(rowToCandidate);
  const get=(workspaceId,id)=>rowToCandidate(db.prepare('SELECT * FROM lv_evo_candidates WHERE workspace_id=? AND id=?').get(workspaceId,id));
  const proposed=(workspaceId,mutation,{expectedVersion=null,allowedModels=[]}={})=>{
    if(!enabled(workspaceId))throw err('Enable graph evolution for this project before creating shadow candidates.',403);
    const base=loadBase(workspaceId);
    if(!base?.definition)throw err('No saved active agent revision found.',404);
    if(expectedVersion!==null&&expectedVersion!==base.version)throw err('Agent revision changed; reload before proposing.',409);
    const candidate=safeMutation(base.definition,mutation,{validate,allowedModels});
    if(candidate.parentHash===candidate.candidateHash)throw err('Candidate has no change.');
    const id=`experiment-${randomUUID()}`,date=now();
    db.prepare(`INSERT INTO lv_evo_candidates VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,workspaceId,base.id,base.version,
      candidate.parentHash,candidate.candidateHash,JSON.stringify(candidate.definition),JSON.stringify(mutation),'proposed',null,date,date);
    return get(workspaceId,id);
  };
  const evaluate=async(workspaceId,id,cases,{signal}={})=>{
    const candidate=get(workspaceId,id);
    if(!candidate)throw err('Candidate not found in this project.',404);
    if(!enabled(workspaceId))throw err('Graph evolution is disabled.',403);
    if(typeof evaluator!=='function')throw err('No isolated scenario evaluator configured. Validation alone cannot prove improvement.',501);
    if(!Array.isArray(cases)||cases.length<3||cases.length>40||cases.some(c=>!c||typeof c.id!=='string'||c.id.length>120))throw err('Supply 3–40 labeled, reproducible scenario cases.');
    if(candidate.status!=='proposed'&&candidate.status!=='evaluated')throw err('Candidate cannot be evaluated in its current state.',409);
    const current=loadBase(workspaceId);
    if(current.version!==candidate.baseVersion || graphFingerprint(current.definition)!==candidate.baseHash)throw err('The parent revision has changed: create a fresh candidate.',409);
    const row=db.prepare('SELECT definition_json FROM lv_evo_candidates WHERE workspace_id=? AND id=?').get(workspaceId,id);
    const definition=JSON.parse(row.definition_json);
    const baseline=current.definition;
    const checks=validate(definition);
    if(checks.length)throw err(`Candidate failed validation: ${checks.slice(0,3).join('; ')}`);
    const data=[];
    // Evaluator must be a REGISTERED read-only/sandbox scenario runner, never a
    // real tool host with write, shell, browser, terminal, or desktop privileges.
    for(const scenario of cases){
      signal?.throwIfAborted();
      const pair=await evaluator({baseline,candidate:definition,scenario,signal,sandbox:true});
      if(!pair?.baseline || !pair?.candidate)throw err('Scenario runner must provide measured baseline and candidate results.');
      data.push({baseline:{...pair.baseline,caseId:scenario.id,critical:scenario.critical===true},
        candidate:{...pair.candidate,caseId:scenario.id,critical:scenario.critical===true}});
    }
    const comparison=compareScenarioResults(data.map(x=>x.baseline),data.map(x=>x.candidate));
    const payload={...comparison,caseIds:cases.map(x=>x.id),evaluatedAt:now(),evaluationKind:'isolated-sandbox',
      baselineHash:candidate.baseHash,candidateHash:candidate.candidateHash};
    db.prepare('UPDATE lv_evo_candidates SET status=?,eval_json=?,updated_at=? WHERE id=? AND workspace_id=?')
      .run(comparison.better?'evaluated':'rejected',JSON.stringify(payload),now(),id,workspaceId);
    return {...get(workspaceId,id), comparison:payload};
  };
  const promoteToDraft=(workspaceId,id,{expectedDraftVersion=0}={})=>{
    if(!enabled(workspaceId))throw err('Evolution disabled.',403);
    const candidate=get(workspaceId,id);
    if(!candidate||candidate.status!=='evaluated'||!candidate.evaluation?.better)throw err('Only an objectively improved, fully evaluated candidate can be proposed as a draft.',409);
    const current=loadBase(workspaceId);
    if(current.id!==candidate.workflowId||current.version!==candidate.baseVersion || graphFingerprint(current.definition)!==candidate.baseHash)throw err('The parent graph changed. Re-evaluate before promotion.',409);
    if(typeof saveDraft!=='function')throw err('Draft save adapter not installed.',501);
    const body=JSON.parse(db.prepare('SELECT definition_json FROM lv_evo_candidates WHERE workspace_id=? AND id=?').get(workspaceId,id).definition_json);
    const errors=validate(body);if(errors.length)throw err(`Candidate invalid: ${errors.slice(0,2).join('; ')}`);
    const saved=saveDraft(candidate.workflowId,body,expectedDraftVersion);
    db.prepare('UPDATE lv_evo_candidates SET status=?,updated_at=? WHERE id=? AND workspace_id=?').run('drafted',now(),id,workspaceId);
    return {candidate:get(workspaceId,id),draft:saved, activated:false};
  };
  const observeFailure=(workspaceId,base,{runMode='off',failureClass='tool-failure'}={})=>{
    if(runMode!=='shadow'||!enabled(workspaceId))return null;
    const mutation=proposedRecoveryMutation(base.definition,{failureClass});
    if(!mutation)return null;
    return proposed(workspaceId,mutation,{expectedVersion:base.version});
  };
  const deleteWorkspace=workspaceId=>{db.prepare('DELETE FROM lv_evo_candidates WHERE workspace_id=?').run(workspaceId);db.prepare('DELETE FROM lv_evo_settings WHERE workspace_id=?').run(workspaceId);};
  return {enabled,setEnabled,list,get,propose:proposed,evaluate,promoteToDraft,observeFailure,deleteWorkspace,evaluatorConfigured:typeof evaluator==='function'};
}
