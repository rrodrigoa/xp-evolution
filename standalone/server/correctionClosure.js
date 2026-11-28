import {digestJson} from './deterministicHarness.js';
/** A correction is not "learned" until a trusted negative control reproduces it and the corrected subject passes.
 * Descriptive skill/prompt edits can be candidates, but cannot close an evidence-backed defect alone. */
export function assessCorrectionClosure({correction,baselineProof,candidateProof,protectedPlan,policyHash}){
  const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  const fail=reason=>({closed:false,reason});
  if(!correction||typeof correction.caseId!=='string'||!correction.caseId||!sha(correction.baselineHash)||!sha(correction.candidateHash)||correction.baselineHash===correction.candidateHash||typeof correction.checkId!=='string'||!['architecture','static','contract','unit','integration','runtime','formal','adversarial'].includes(correction.layer))return fail('invalid correction contract');
  if(!protectedPlan||digestJson(protectedPlan)!==policyHash)return fail('unprotected or stale regression plan');
  const check=protectedPlan.checks?.find(c=>c.id===correction.checkId&&c.required===true&&c.layer===correction.layer);if(!check)return fail('required deterministic check missing');
  const proof=(p,subject,status)=>p?.checkId===check.id&&p.subjectHash===subject&&p.planHash===policyHash&&p.status===status&&sha(p.artifactHash)&&Number.isSafeInteger(p.assertions)&&p.assertions>0;
  if(!proof(baselineProof,correction.baselineHash,'failed'))return fail('negative control did not reproduce defect');
  if(!proof(candidateProof,correction.candidateHash,'passed'))return fail('candidate correction not independently verified');
  return {closed:true,reason:'same protected check reproduced failure and verified correction',checkId:check.id,baselineEvidence:baselineProof.artifactHash,candidateEvidence:candidateProof.artifactHash};
}
