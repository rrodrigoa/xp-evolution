import {createHash} from 'node:crypto';

export function canonicalJson(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value);
  if (Array.isArray(value)) return '['+value.map(canonicalJson).join(',')+']';
  if (value && Object.getPrototypeOf(value) === Object.prototype) return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalJson(value[k])).join(',')+'}';
  throw new TypeError('Expected finite plain JSON');
}
export const digestJson = v=>createHash('sha256').update(canonicalJson(v)).digest('hex');
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_.:-]{1,160}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const error=(message,code='HARNESS_CONTRACT')=>Object.assign(new Error(message),{code});
export const CHECK_LAYERS=Object.freeze(['architecture','static','contract','unit','integration','runtime','formal','adversarial']);
/** A trusted operator creates this specification BEFORE the candidate sees it. No arbitrary shell from model text. */
export function validateVerificationPlan(plan,registry) {
  if(!plan||!validId(plan.id)||!Array.isArray(plan.requirements)||!plan.requirements.length||!Array.isArray(plan.checks)||!plan.checks.length||plan.checks.length>128)throw error('Nonempty bounded verification plan required');
  const requirements=new Set(plan.requirements);if(requirements.size!==plan.requirements.length||plan.requirements.some(x=>!validId(x)))throw error('Unique requirement IDs required');
  const checks=new Map();for(const c of plan.checks){
    if(!validId(c.id)||checks.has(c.id)||!validId(c.verifier)||!registry.has(c.verifier)||!CHECK_LAYERS.includes(c.layer)||typeof c.required!=='boolean'||!Array.isArray(c.covers)||!c.covers.length||c.covers.some(r=>!requirements.has(r))||!Array.isArray(c.dependsOn)||new Set(c.dependsOn).size!==c.dependsOn.length)throw error('Invalid check: '+c.id);
    if(!Number.isSafeInteger(c.timeoutMs)||c.timeoutMs<1||c.timeoutMs>300000)throw error('Bounded timeout required');
    canonicalJson(c.input??null);checks.set(c.id,c);
  }
  for(const r of requirements)if(!plan.checks.some(c=>c.required&&c.covers.includes(r)))throw error('Requirement lacks required check: '+r);
  const visiting=new Set(),done=new Set(),ordered=[];
  function visit(id){if(done.has(id))return;if(visiting.has(id)||!checks.has(id))throw error('Cycle or unknown dependency: '+id);visiting.add(id);const c=checks.get(id);c.dependsOn.forEach(visit);visiting.delete(id);done.add(id);ordered.push(c);}
  [...checks.keys()].sort().forEach(visit);return ordered;
}
async function abortable(start,signal){
  signal.throwIfAborted();let listener;const stop=new Promise((_,reject)=>{listener=()=>reject(signal.reason);signal.addEventListener('abort',listener,{once:true});});
  try{return await Promise.race([Promise.resolve().then(start),stop]);}finally{signal.removeEventListener('abort',listener);}
}
const validProof=(v,check,subjectHash)=>v&&v.checkId===check.id&&v.subjectHash===subjectHash&&['passed','failed','inconclusive'].includes(v.status)&&hash(v.artifactHash)&&Number.isSafeInteger(v.assertions)&&v.assertions>=0&&(v.status!=='passed'||v.assertions>0);
/** Registry is supplied by trusted host, never by candidate. A verifier must enforce isolation and cancellation itself. */
export async function runVerification({plan,expectedPlanHash,subjectHash,registry,signal}) {
  if(!hash(subjectHash)||digestJson(plan)!==expectedPlanHash)throw error('Plan or subject hash mismatch');
  const pinned=structuredClone(plan),ordered=validateVerificationPlan(pinned,registry),outcomes=[];const known=new Map();
  for(const c of ordered){
    signal?.throwIfAborted();let proof;
    if(c.dependsOn.some(id=>known.get(id)?.status!=='passed'))proof={checkId:c.id,subjectHash,status:'blocked',reason:'dependency not passed',artifactHash:null,assertions:0};
    else {
      const timeout=AbortSignal.timeout(c.timeoutMs), local=signal?AbortSignal.any([signal,timeout]):timeout;
      try{const verifier=registry.get(c.verifier);const result=await abortable(()=>verifier({check:structuredClone(c),subjectHash,signal:local}),local);local.throwIfAborted();
        proof=validProof(result,c,subjectHash)?{checkId:c.id,subjectHash,status:result.status,artifactHash:result.artifactHash,assertions:result.assertions}:{checkId:c.id,subjectHash,status:'inconclusive',artifactHash:null,assertions:0,reason:'invalid verifier receipt'};
      }catch(e){signal?.throwIfAborted();proof={checkId:c.id,subjectHash,status:'inconclusive',artifactHash:null,assertions:0,reason:local.aborted?'timeout':'verifier error'};}
    }
    known.set(c.id,proof);outcomes.push(proof);
  }
  const blocking=ordered.filter(c=>c.required&&known.get(c.id)?.status!=='passed').map(c=>c.id);
  return {planHash:expectedPlanHash,subjectHash,outcomes,blocking,passed:blocking.length===0};
}
/** All gates rerun after subject changes. A successful command or a model statement alone is not a check. */
export function completionDecision({plan,report,subjectHash,expectedPlanHash}){
  if(!plan||!report||!hash(subjectHash)||report.subjectHash!==subjectHash||report.planHash!==expectedPlanHash||digestJson(plan)!==expectedPlanHash||!Array.isArray(report.outcomes))return {allowed:false,reason:'missing or stale verification'};
  const byId=new Map(report.outcomes.map(o=>[o.checkId,o]));if(byId.size!==report.outcomes.length)return {allowed:false,reason:'duplicate receipts'};
  const checks=new Map(plan.checks.map(c=>[c.id,c]));
  if(report.outcomes.length!==checks.size||report.outcomes.some(o=>!checks.has(o.checkId)))return {allowed:false,reason:'incomplete or unexpected receipts'};
  const passed=(id,stack=new Set())=>{const c=checks.get(id),p=byId.get(id);if(!c||stack.has(id)||!validProof(p,c,subjectHash)||p.status!=='passed')return false;const next=new Set([...stack,id]);return c.dependsOn.every(dep=>passed(dep,next));};
  const missing=plan.checks.filter(c=>c.required&&!passed(c.id)).map(c=>c.id);
  return {allowed:missing.length===0,missing,reason:missing.length?'required checks not passed':'required checks passed'};
}
/** Deterministic anti-loop accounting. Changed hypotheses do not refill absolute budgets. */
export function createRecoveryBudget({maxAttempts=3,maxIdentical=1}={}){
  if(!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>20||!Number.isInteger(maxIdentical)||maxIdentical<1||maxIdentical>maxAttempts)throw error('Invalid recovery limits');
  let attempts=0;const seen=new Map();return {next({failureSignature,subjectHash,action}){if(!validId(failureSignature)||!hash(subjectHash))throw error('Missing recovery identity');const key=digestJson({failureSignature,subjectHash,action});const prior=seen.get(key)??0;if(attempts>=maxAttempts||prior>=maxIdentical)return {allowed:false,attempts,reason:'recovery budget exhausted or identical retry'};attempts++;seen.set(key,prior+1);return {allowed:true,attempts,key};},snapshot(){return {attempts,maxAttempts,maxIdentical,seen:[...seen]};}};
}
