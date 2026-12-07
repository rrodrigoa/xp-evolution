import {createExecutionIntelligenceStore} from './executionIntelligenceStore.js';
import {createHarnessCandidateStore} from './harnessCandidateStore.js';
import {classifyFailure,investigateFailure} from './harnessLearner.js';
import {digestJson} from './deterministicHarness.js';
import {modelTimeoutMs,requestSignal} from './assistantDeadlines.js';
/** Integration adapter: observes real execution metadata, uses fixed model only if explicitly opted in.
 * No raw source/log payloads in evidence; candidate definitions stay in private workspace DB. */
export function createHarnessFailureObserver({db,validate,infer,enabled=()=>false}){
  const ledger=createExecutionIntelligenceStore(db),candidates=createHarnessCandidateStore(db,{validate});
  const identity=workspaceId=>({workspaceId,author:'langvision-runtime'});
  const learners=new Map();
  function cancelWorkspace(workspaceId){for(const controller of learners.get(workspaceId)??[])controller.abort(new Error('Evolution stopped by the operator.'));}
  function recordToolOutcome({workspaceId,runId,requestId,toolName,success,errorCode=null,sourceSpan=null,nodeId=null}){
    const eventId=digestJson({runId,source:requestId});
    const existing=ledger.get(workspaceId,'ExecutionEvent',eventId);
    const outcome=errorCode==='EXECUTION_CANCELED'?'canceled':success===true?'completed':success===false?'failed':'unknown';
    if(existing){
      if(existing.record.outcome!==outcome||existing.record.toolName!==toolName)throw new Error('Conflicting tool outcome for immutable receipt');
      return existing;
    }
    const inherited=db.prepare("SELECT 1 FROM sqlite_master WHERE name='lv_recovery_inherited_receipts'").get()?db.prepare('SELECT source_execution_id sourceExecutionId,source_checkpoint_id sourceCheckpointId FROM lv_recovery_inherited_receipts WHERE workspace_id=? AND execution_id=? AND request_id=?').get(workspaceId,runId,requestId):null;
    return ledger.record('ExecutionEvent',{eventId,runId,kind:'tool-outcome',timestamp:new Date().toISOString(),outcome,errorCode,...(inherited?{origin:'inherited-checkpoint',...inherited}:{origin:'current-execution'}),
      nodeId,toolName,sourceReceipt:requestId,sourceSpan},identity(workspaceId));
  }
  function recordRun({workspaceId,runId,workflow,profile,skillPins=[],budget=null,modelArtifact=null,sourceManifest=null,toolManifest=[],workspaceManifest=null,startedAt=new Date().toISOString(),manifestStatus='captured-at-start',recovery=null}){
    if(ledger.get(workspaceId,'ExecutionRun',runId))return;
    ledger.record('ExecutionRun',{runId,taskId:runId,graphHash:digestJson(workflow.definition),workflowId:workflow.id??null,graphVersion:workflow.version??null,modelHash:modelArtifact?.sha256??null,modelArtifact,model:profile?.model??null,
      inferenceSettings:{provider:profile?.provider??null,numCtx:profile?.numCtx??null,temperature:profile?.sendSampling===false?null:profile?.temperature??null,seed:!profile||profile.sendSampling===false?null:profile.seed??42},runtimeVersion:process.version,sourceManifest,toolManifest,workspaceSnapshot:workspaceManifest?.available?digestJson(workspaceManifest):null,workspaceManifest,startedAt,manifestStatus,status:startedAt?'started':'unknown-start',budget,recovery,skillPins:skillPins.map(s=>({id:s.id,revision:s.revision,hash:s.hash}))},identity(workspaceId));
  }
  function recordResume({workspaceId,runId,workflow,clarificationId,response}){
    if(!ledger.get(workspaceId,'ExecutionRun',runId))recordRun({workspaceId,runId,workflow,profile:null,startedAt:null,manifestStatus:'reconstructed-from-resume-only'});
    const pending=db.prepare('SELECT requests_json FROM ai_primitive_human_instances WHERE clarification_id=?').get(clarificationId);
    const approval=Boolean(pending&&JSON.parse(pending.requests_json).length);
    const decision=approval?(String(response).trim()==='approve'?'approved':'denied'):'user-response';
    const eventId=digestJson({runId,clarificationId,kind:'interaction-resume'}),prior=ledger.get(workspaceId,'ExecutionEvent',eventId);
    if(prior){if(prior.record.decision!==decision)throw new Error('Conflicting immutable resume decision');return prior;}
    return ledger.record('ExecutionEvent',{eventId,runId,kind:approval?'approval-resume':'clarification-resume',timestamp:new Date().toISOString(),outcome:'resuming',decision,sourceClarification:clarificationId},identity(workspaceId));
  }
  function receiptObservations(runId){
    if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ai_primitive_calls'").get())return [];
    return db.prepare("SELECT request_id,request_json,result_json,status FROM ai_primitive_calls WHERE execution_id=? AND result_json IS NOT NULL ORDER BY rowid DESC LIMIT 39").all(runId).map(row=>{const req=JSON.parse(row.request_json),res=JSON.parse(row.result_json);return {id:row.request_id,outcome:res?.success===true?'completed':res?.success===false?'failed':row.status,errorCode:typeof res?.errorCode==='string'?res.errorCode.slice(0,100):null,toolName:typeof req?.name==='string'?req.name.slice(0,120):null};});
  }
  async function observe({workspaceId,runId,workflow,outcome,errorCode=null,observations=null,signal,profile,allowLearner=false}){
    if(!['answered','failed','blocked','canceled','interrupted','awaiting-approval','awaiting-clarification'].includes(outcome))return null;
    if(!ledger.get(workspaceId,'ExecutionRun',runId))recordRun({workspaceId,runId,workflow,profile:null,startedAt:null,manifestStatus:'reconstructed-from-outcome-only'});
    const base=workflow.definition;const eventId=digestJson({runId,outcome,errorCode});
    const existing=ledger.get(workspaceId,'ExecutionEvent',eventId);
    const caseId=digestJson({runId,eventId});
    if(existing&&(!['failed','blocked'].includes(outcome)||ledger.get(workspaceId,'FailureCase',caseId)))return {status:'already-observed',eventId};
    if(!existing)ledger.record('ExecutionEvent',{eventId,runId,kind:'turn-outcome',timestamp:new Date().toISOString(),outcome,errorCode,graphHash:digestJson(base)},identity(workspaceId));
    // Persist all actual receipts, including early operations in long executions.
    // Diagnosis remains bounded; evidence coverage is independent of that window.
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE name='ai_primitive_calls'").get()){
      const select=db.prepare(`SELECT rowid,request_id,json_extract(request_json,'$.name') name,
        json_extract(result_json,'$.success') success,json_extract(result_json,'$.errorCode') error_code
        FROM ai_primitive_calls WHERE execution_id=? AND result_json IS NOT NULL AND rowid>? ORDER BY rowid LIMIT 256`);
      let cursor=0;
      for(;;){
        const rows=select.all(runId,cursor);if(!rows.length)break;
        for(const row of rows)recordToolOutcome({workspaceId,runId,requestId:row.request_id,toolName:row.name,success:row.success===1?true:row.success===0?false:null,errorCode:row.error_code??null});
        cursor=rows.at(-1).rowid;
      }
    }
    const bounded=[{id:eventId,outcome,errorCode}];
    for(const o of (observations??receiptObservations(runId)).slice(0,39)){
      const id=digestJson({runId,source:o.id});
      if(!ledger.get(workspaceId,'ExecutionEvent',id))ledger.record('ExecutionEvent',{eventId:id,runId,kind:'tool-outcome',timestamp:new Date().toISOString(),outcome:o.outcome,errorCode:o.errorCode??null,nodeId:o.nodeId??null,toolName:o.toolName??null,sourceReceipt:o.id},identity(workspaceId));
      bounded.push({...o,id});
    }
    if(!['failed','blocked'].includes(outcome))return null;
    const suspected=bounded.find(o=>o.outcome==='failed'&&o.errorCode)??bounded[0];
    const classification=classifyFailure(suspected);
    const record={caseId,runId,symptom:outcome,expected:'Requested task independently verified',actual:suspected.errorCode??outcome,severity:'unknown',evidenceRefs:bounded.filter(o=>o.outcome==='failed'||o.id===eventId).map(o=>o.id),failureSignature:classification.signature,status:'observed'};
    ledger.record('FailureCase',record,identity(workspaceId));
    if(!allowLearner||!enabled(workspaceId)||typeof infer!=='function'||signal?.aborted||!profile)return {caseId,status:'observed'};
    const allowedSkillIds=(base.resources?.skills??[]).map(s=>s.id).filter(id=>!id.startsWith('builtin.'));
    const allowedTopologyEdges=(base.edges??[]).filter(e=>(!e.kind||e.kind==='success')&&[e.source,e.target].every(id=>base.nodes?.some(n=>n.id===id&&n.handler==='llm'&&n.operationVersion===2))).map(e=>e.id);
    const controller=new AbortController();if(!learners.has(workspaceId))learners.set(workspaceId,new Set());learners.get(workspaceId).add(controller);
    const learnerSignal=requestSignal(modelTimeoutMs({...profile,timeoutMs:profile.timeoutMs??60000}),signal?AbortSignal.any([controller.signal,signal]):controller.signal);
    try{const result=await investigateFailure({caseId,observations:bounded,base,allowedSkillIds,allowedTopologyEdges,signal:learnerSignal,validate,
      infer:(request,opts)=>infer(request,{...opts,profile,identity:{workspaceId,executionId:runId}}),
      recordDiagnosis:d=>ledger.record('Diagnosis',{diagnosisId:d.diagnosisId,caseId,runId,author:'langvision-learner',taxonomy:classification.taxonomy,hypotheses:d.hypotheses,evidenceRefs:d.evidenceRefs,counterEvidenceRefs:d.counterEvidenceRefs,revision:1,status:'proposed',rationale:d.rationale,deterministicCheck:d.deterministicCheck},{workspaceId,author:'langvision-learner'}),
      recordCandidate:c=>{
        learnerSignal.throwIfAborted();if(!enabled(workspaceId))throw new Error('Evolution phase no longer permits staging.');
        const saved=candidates.stage(workspaceId,{base,edits:c.edits,diagnosisId:c.diagnosisId,allowedSkillIds,allowedTopologyEdges});
        ledger.record('ImprovementProposal',{proposalId:saved.candidateId,runId,diagnosisRefs:[c.diagnosisId],baselineHash:saved.baselineHash,targetScope:c.edits.map(e=>({kind:e.kind,id:e.id})),patchRef:saved.candidateHash,rationale:'Evidence-linked learner repair; see diagnosis.',expectedEffect:'Unmeasured hypothesis',risk:'independent-review-required',rollbackRef:saved.baselineHash,testPlan:c.checkProposal}, {workspaceId,author:'langvision-learner'});
      }});
    return {caseId,...result};
    }catch(error){const id=digestJson({caseId,kind:'learner-error'});if(!ledger.get(workspaceId,'ExecutionEvent',id))ledger.record('ExecutionEvent',{eventId:id,runId,kind:'learner-error',timestamp:new Date().toISOString(),outcome:learnerSignal.aborted?'canceled':'inconclusive',errorCode:typeof error.code==='string'?error.code.slice(0,100):'LEARNER_ERROR'},identity(workspaceId));return {caseId,status:learnerSignal.aborted?'canceled':'inconclusive'};}
    finally{learners.get(workspaceId)?.delete(controller);if(!learners.get(workspaceId)?.size)learners.delete(workspaceId);}
  }
  return {observe,recordRun,recordResume,recordToolOutcome,cancelWorkspace,ledger,candidates,purge(workspaceId){cancelWorkspace(workspaceId);candidates.purge(workspaceId);return ledger.purge(workspaceId);}};
}
