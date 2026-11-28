import {digestJson,validateVerificationPlan,runVerification,completionDecision,createRecoveryBudget} from './deterministicHarness.js';
/** Deterministic reference controller for a graph node adapter. Model implements or repairs; never decides acceptance.
 * Host owns snapshot, verifier registry, protected plan and workspace isolation. No automatic shell, permission or promotion. */
export async function runEngineeringGraph({plan,expectedPlanHash,registry,snapshot,implement,repair,onTransition=()=>{},maxRepairs=2,signal}){
  if(typeof snapshot!=='function'||typeof implement!=='function'||typeof repair!=='function'||!Number.isSafeInteger(maxRepairs)||maxRepairs<0||maxRepairs>8||digestJson(plan)!==expectedPlanHash)throw new Error('Invalid engineering graph configuration');
  const pinned=structuredClone(plan);validateVerificationPlan(pinned,registry);
  const recovery=maxRepairs?createRecoveryBudget({maxAttempts:maxRepairs}):null;
  const trace=[];const move=async(state,details={})=>{const event={state,...details};trace.push(event);await onTransition(structuredClone(event));};
  const capture=async()=>{signal?.throwIfAborted();const value=await snapshot({signal});if(typeof value!=='string'||! /^[a-f0-9]{64}$/.test(value))throw new Error('Host snapshot did not return hash');return value;};
  await move('planning',{planHash:expectedPlanHash});let subjectHash=await capture();
  await move('implementing',{subjectHash});await implement({plan:structuredClone(pinned),subjectHash,signal});
  for(;;){
    signal?.throwIfAborted();subjectHash=await capture();await move('verifying',{subjectHash});
    const report=await runVerification({plan:pinned,expectedPlanHash,subjectHash,registry,signal});
    const after=await capture();const decision=completionDecision({plan:pinned,report,subjectHash:after,expectedPlanHash});
    if(decision.allowed){await move('completed',{subjectHash:after,reportHash:digestJson(report)});return {status:'completed',subjectHash:after,report,trace};}
    const signature=digestJson({blocking:report.blocking,states:report.outcomes.map(o=>[o.checkId,o.status]),stale:subjectHash!==after});
    if(!recovery||!recovery.next({failureSignature:signature,subjectHash:after,action:{kind:'repair'}}).allowed){await move('blocked',{subjectHash:after,reason:decision.reason,reportHash:digestJson(report)});return {status:'blocked',subjectHash:after,report,trace};}
    await move('repairing',{subjectHash:after,failedChecks:report.blocking,reason:decision.reason});
    // Only expose structured results; protected test bodies remain host-owned.
    await repair({subjectHash:after,report:structuredClone(report),signal});
  }
}
