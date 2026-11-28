import {createEvidenceEnvelope,RECORD_FIELDS} from './executionIntelligenceContracts.js';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
export function createExecutionIntelligenceStore(db){
  db.exec(`CREATE TABLE IF NOT EXISTS lv_execution_intelligence (
    workspace_id TEXT NOT NULL, kind TEXT NOT NULL, record_id TEXT NOT NULL,
    sha256 TEXT NOT NULL, envelope_json TEXT NOT NULL, recorded_at TEXT NOT NULL,
    PRIMARY KEY(workspace_id,kind,record_id));
    CREATE INDEX IF NOT EXISTS lv_intelligence_workspace_time ON lv_execution_intelligence(workspace_id,recorded_at);
    CREATE TABLE IF NOT EXISTS lv_intelligence_tombstones(workspace_id TEXT NOT NULL,kind TEXT NOT NULL,record_id TEXT NOT NULL,sha256 TEXT NOT NULL,reason TEXT NOT NULL,removed_at TEXT NOT NULL,PRIMARY KEY(workspace_id,kind,record_id));
    CREATE TABLE IF NOT EXISTS lv_intelligence_deleted_projects(workspace_id TEXT PRIMARY KEY,deleted_at TEXT NOT NULL);`);
  const get=(workspaceId,kind,id)=>{const row=db.prepare('SELECT envelope_json FROM lv_execution_intelligence WHERE workspace_id=? AND kind=? AND record_id=?').get(workspaceId,kind,id);return row?JSON.parse(row.envelope_json):null;};
  function references(kind,value,workspaceId){
    const require=(type,id)=>{const found=get(workspaceId,type,id);if(!found)throw fail('Missing or cross-project '+type+' reference.',409);return found.record;};
    const events=(ids,runId)=>{for(const id of ids){const event=require('ExecutionEvent',id);if(event.runId!==runId)throw fail('Evidence belongs to another execution.',409);}};
    if(['ExecutionEvent','FailureCase'].includes(kind))require('ExecutionRun',value.runId);
    if(kind==='ExecutionEvent'&&value.sourceClarification){
      const source=db.prepare(`SELECT t.user_message_id,c.workspace_id FROM ai_clarifications q JOIN ai_turns t ON t.turn_id=q.turn_id JOIN ai_conversations c ON c.conversation_id=q.conversation_id WHERE q.clarification_id=?`).get(value.sourceClarification);
      if(!source||source.user_message_id!==value.runId||source.workspace_id!==workspaceId)throw fail('Clarification evidence does not belong to this execution/project.',409);
    }
    if(kind==='FailureCase')events(value.evidenceRefs,value.runId);
    if(kind==='Diagnosis'){
      const subject=require('FailureCase',value.caseId);if(value.runId!==undefined&&value.runId!==subject.runId)throw fail('Diagnosis execution mismatch.',409);
      events([...value.evidenceRefs,...value.counterEvidenceRefs],subject.runId);
    }
    if(kind==='ImprovementProposal'){
      if(!value.diagnosisRefs.length)throw fail('A proposal requires recorded diagnosis evidence.',409);
      for(const id of value.diagnosisRefs){const diagnosis=require('Diagnosis',id);if(value.runId!==undefined&&require('FailureCase',diagnosis.caseId).runId!==value.runId)throw fail('Proposal execution mismatch.',409);}
    }
    if(kind==='PromotionDecision'){
      const proposal=require('ImprovementProposal',value.proposalId),evaluation=require('EvaluationRun',value.evalId);
      if(proposal.baselineHash!==value.previousHash||evaluation.baselineHash!==value.previousHash||evaluation.candidateHash!==value.nextHash)throw fail('Promotion evidence does not match the exact compared subjects.',409);
    }
    if(kind==='ReviewRecord'&&!['FailureCase','Diagnosis','ImprovementProposal','EvaluationRun','PromotionDecision'].some(type=>get(workspaceId,type,value.targetRef)))throw fail('Review target is missing or belongs to another project.',409);
    if(kind==='ExecutionEvent'&&value.kind==='tool-outcome'&&value.sourceReceipt){
      const exists=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_primitive_calls'").get();
      const row=exists?db.prepare(`SELECT json_extract(request_json,'$.name') name,json_extract(result_json,'$.success') success,
       json_extract(result_json,'$.errorCode') errorCode FROM ai_primitive_calls WHERE execution_id=? AND request_id=?`).get(value.runId,value.sourceReceipt):null;
      if(!row||row.name!==value.toolName)throw fail('Tool evidence requires its actual native receipt.',409);
      const outcome=row.errorCode==='EXECUTION_CANCELED'?'canceled':row.success===1?'completed':row.success===0?'failed':'unknown';
      if(outcome!==value.outcome)throw fail('Tool outcome contradicts its native receipt.',409);
      if(value.sourceSpan){
        const span=db.prepare('SELECT execution_id FROM ai_execution_spans WHERE id=?').get(value.sourceSpan);
        if(!span||span.execution_id!==value.runId)throw fail('Tool span belongs to another execution or is missing.',409);
      }
    }
  }
  function record(kind,value,identity){
    const envelope=createEvidenceEnvelope(kind,value,identity);
    if(db.prepare('SELECT 1 FROM lv_intelligence_deleted_projects WHERE workspace_id=?').get(identity.workspaceId)||db.prepare('SELECT 1 FROM lv_intelligence_tombstones WHERE workspace_id=? AND kind=? AND record_id=?').get(identity.workspaceId,kind,envelope.recordId))throw fail('Evidence was purged; late callbacks cannot restore it.',409);
    const prior=get(identity.workspaceId,kind,envelope.recordId);
    if(prior){if(prior.sha256!==envelope.sha256)throw fail('Evidence ID already exists with different content.',409);return prior;}
    references(kind,value,identity.workspaceId);
    // Idempotent retry; conflicting attempts cannot overwrite original evidence.
    db.prepare('INSERT INTO lv_execution_intelligence VALUES(?,?,?,?,?,?) ON CONFLICT(workspace_id,kind,record_id) DO NOTHING').run(identity.workspaceId,kind,envelope.recordId,envelope.sha256,JSON.stringify(envelope),new Date().toISOString());
    const stored=get(identity.workspaceId,kind,envelope.recordId);
    if(stored?.sha256!==envelope.sha256)throw fail('Evidence ID already exists with different content.',409);
    return stored;
  }
  function list(workspaceId,{kind=null,runId=null,author=null,limit=100}={}){
    if(typeof workspaceId!=='string'||!workspaceId||kind!==null&&!Object.hasOwn(RECORD_FIELDS,kind)||!Number.isInteger(limit)||limit<1||limit>1000)throw fail('Invalid evidence filter.');
    return db.prepare(`SELECT envelope_json FROM lv_execution_intelligence WHERE workspace_id=?
      AND (? IS NULL OR kind=?) AND (? IS NULL OR json_extract(envelope_json,'$.record.runId')=?)
      AND (? IS NULL OR json_extract(envelope_json,'$.author')=?) ORDER BY recorded_at DESC,rowid DESC LIMIT ?`).all(workspaceId,kind,kind,runId,runId,author,author,limit).map(row=>JSON.parse(row.envelope_json));
  }
  function queryPage(workspaceId,{kind=null,runId=null,caseId=null,graphHash=null,nodeId=null,toolName=null,author=null,reviewer=null,failureSignature=null,from=null,to=null,cursor=null,limit=100,byteLimit=1048576}={}){
    if(typeof workspaceId!=='string'||!workspaceId||kind!==null&&!Object.hasOwn(RECORD_FIELDS,kind)||!Number.isInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(byteLimit)||byteLimit<262144||byteLimit>4194304||cursor!==null&&(!Number.isSafeInteger(cursor)||cursor<1))throw fail('Invalid bounded evidence query.');
    for(const value of [runId,caseId,nodeId,toolName,author,reviewer])if(value!==null&&(typeof value!=='string'||!value||value.length>200))throw fail('Invalid evidence identity filter.');
    for(const value of [graphHash,failureSignature])if(value!==null&&(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value)))throw fail('Invalid evidence digest filter.');
    for(const value of [from,to])if(value!==null&&(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(value)||!Number.isFinite(Date.parse(value))))throw fail('Use an ISO timestamp for evidence time filters.');
    const clauses=['e.workspace_id=?'],parameters=[workspaceId];
    const add=(value,expression)=>{if(value!==null){clauses.push(expression+'=?');parameters.push(value);}};
    add(kind,'e.kind');
    for(const [key,value]of Object.entries({runId,caseId,nodeId,toolName,reviewer,failureSignature}))add(value,`json_extract(e.envelope_json,'$.record.${key}')`);
    add(author,"json_extract(e.envelope_json,'$.author')");
    add(graphHash,`coalesce(json_extract(e.envelope_json,'$.record.graphHash'),(SELECT json_extract(r.envelope_json,'$.record.graphHash') FROM lv_execution_intelligence r WHERE r.workspace_id=e.workspace_id AND r.kind='ExecutionRun' AND r.record_id=json_extract(e.envelope_json,'$.record.runId')))`);
    if(from!==null){clauses.push('e.recorded_at>=?');parameters.push(new Date(from).toISOString());}
    if(to!==null){clauses.push('e.recorded_at<=?');parameters.push(new Date(to).toISOString());}
    if(cursor!==null){clauses.push('e.rowid<?');parameters.push(cursor);}
    const rows=db.prepare(`SELECT e.rowid,e.envelope_json,e.recorded_at FROM lv_execution_intelligence e WHERE ${clauses.join(' AND ')} ORDER BY e.rowid DESC LIMIT ?`).iterate(...parameters,limit+1);
    const records=[];let bytes=0,last=null,truncated=false;
    for(const row of rows){
      const size=Buffer.byteLength(row.envelope_json)+256;
      if(records.length>=limit||bytes+size>byteLimit){truncated=true;break;}
      records.push({...JSON.parse(row.envelope_json),recordedAt:row.recorded_at});bytes+=size;last=row.rowid;
    }
    return {records,nextCursor:truncated?last:null,truncated,estimatedBytes:bytes,timeBasis:'host-recorded-at',filterScope:'direct record fields; graph hash also resolves through its recorded execution'};
  }
  function purge(workspaceId,{reason='project-deleted'}={}){
    if(typeof workspaceId!=='string'||!workspaceId||!['project-deleted','history-cleared'].includes(reason))throw fail('Explicit project purge scope and reason required.');
    const operation=()=>{
      const now=new Date().toISOString(),count=db.prepare('SELECT count(*) n FROM lv_execution_intelligence WHERE workspace_id=?').get(workspaceId).n;
      db.prepare('INSERT OR IGNORE INTO lv_intelligence_tombstones SELECT workspace_id,kind,record_id,sha256,?,? FROM lv_execution_intelligence WHERE workspace_id=?').run(reason,now,workspaceId);
      db.prepare('DELETE FROM lv_execution_intelligence WHERE workspace_id=?').run(workspaceId);
      if(reason==='project-deleted')db.prepare('INSERT OR IGNORE INTO lv_intelligence_deleted_projects VALUES(?,?)').run(workspaceId,now);
      return {removed:count,reason};
    };
    if(typeof db.transaction==='function')return db.transaction(operation)();
    // node:sqlite compatibility adapter; production uses better-sqlite3 above.
    db.exec('SAVEPOINT lv_intelligence_purge');try{const result=operation();db.exec('RELEASE lv_intelligence_purge');return result;}catch(error){db.exec('ROLLBACK TO lv_intelligence_purge');db.exec('RELEASE lv_intelligence_purge');throw error;}
  }
  return {record,get,list,queryPage,purge,tombstone:(workspaceId,kind,id)=>db.prepare('SELECT kind,record_id recordId,sha256,reason,removed_at removedAt FROM lv_intelligence_tombstones WHERE workspace_id=? AND kind=? AND record_id=?').get(workspaceId,kind,id)??null};
}
