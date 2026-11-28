import {digestJson} from './deterministicHarness.js';
import {materializeHarnessCandidate} from './harnessEvolutionPolicy.js';
const err=(message,status=409)=>Object.assign(new Error(message),{status});
/** Append-only candidate staging. Deliberately not an active graph registry or evaluator. */
export function createHarnessCandidateStore(db,{validate}){
  if(typeof validate!=='function')throw new TypeError('Native graph validator required');
  db.exec(`CREATE TABLE IF NOT EXISTS lv_harness_candidates_v1(workspace_id TEXT NOT NULL,candidate_id TEXT NOT NULL,base_hash TEXT NOT NULL,candidate_hash TEXT NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(workspace_id,candidate_id));`);
  const get=(workspaceId,id)=>{const r=db.prepare('SELECT body FROM lv_harness_candidates_v1 WHERE workspace_id=? AND candidate_id=?').get(workspaceId,id);return r?JSON.parse(r.body):null;};
  function stage(workspaceId,{base,edits,diagnosisId,allowedSkillIds=[],allowedTopologyEdges=[]}){
    if(typeof workspaceId!=='string'||!workspaceId||typeof diagnosisId!=='string'||!diagnosisId)throw err('Project and diagnosis required',400);
    const candidate=materializeHarnessCandidate(base,{baselineHash:digestJson(base),edits},{validate,allowedSkillIds,allowedTopologyEdges});
    const candidateId=digestJson({workspaceId,diagnosisId,baselineHash:candidate.baselineHash,candidateHash:candidate.candidateHash});
    const value={candidateId,diagnosisId,...candidate};
    db.prepare('INSERT INTO lv_harness_candidates_v1 VALUES(?,?,?,?,?,?) ON CONFLICT(workspace_id,candidate_id) DO NOTHING').run(workspaceId,candidateId,candidate.baselineHash,candidate.candidateHash,JSON.stringify(value),new Date().toISOString());
    const saved=get(workspaceId,candidateId);if(digestJson(saved)!==digestJson(value))throw err('Candidate conflict');return saved;
  }
  function list(workspaceId){return db.prepare('SELECT body FROM lv_harness_candidates_v1 WHERE workspace_id=? ORDER BY created_at DESC,rowid DESC LIMIT 50').all(workspaceId).map(x=>{const {definition,...metadata}=JSON.parse(x.body);return metadata;});}
  return {stage,get,list,purge:workspaceId=>db.prepare('DELETE FROM lv_harness_candidates_v1 WHERE workspace_id=?').run(workspaceId)};
}
