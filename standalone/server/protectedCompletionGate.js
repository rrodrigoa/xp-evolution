import {completionDecision,digestJson,runVerification,validateVerificationPlan} from './deterministicHarness.js';
/** Host-only adapter. Register through the runtime constructor, not graph settings or tool arguments.
 * The resolver must return a protected plan only for tasks covered by independent acceptance contracts. */
export function createProtectedCompletionGate({resolvePlan,snapshot,registry,recordReport,bindRegistry=null}){
  if(typeof resolvePlan!=='function'||typeof snapshot!=='function'||!(registry instanceof Map)||typeof recordReport!=='function')throw new TypeError('Trusted completion gate adapters required');
  return async({identity,signal})=>{
    const spec=await resolvePlan(identity);if(!spec)return {applies:false,allowed:true};
    const bound=bindRegistry?await bindRegistry({identity,spec}):registry;
    if(!(bound instanceof Map))throw new Error('Host verifier registry required');
    const {plan,planHash}=spec;if(digestJson(plan)!==planHash)throw new Error('Protected plan integrity failure');validateVerificationPlan(plan,bound);
    const subjectHash=await snapshot(identity,{signal});const report=await runVerification({plan,expectedPlanHash:planHash,subjectHash,registry:bound,signal});
    const currentHash=await snapshot(identity,{signal});const decision=completionDecision({plan,report,subjectHash:currentHash,expectedPlanHash:planHash});
    await recordReport({identity,report,decision,currentHash});return {applies:true,...decision,subjectHash:currentHash,reportHash:digestJson(report)};
  };
}
