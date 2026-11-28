import {digestJson} from './deterministicHarness.js';
const fail=message=>Object.assign(new Error(message),{code:'EVOLUTION_POLICY'});
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const DEFAULT_PHASE='teacher';
const modes=['teacher','supervised','autonomous'];
/** Narrow edit DSL: no raw patches, no arbitrary paths, no tools/permissions, no model changes. */
export function materializeHarnessCandidate(base,proposal,{validate=()=>[],allowedSkillIds=[],allowedTopologyEdges=[]}={}){
  if(!base||proposal?.baselineHash!==digestJson(base)||!Array.isArray(proposal.edits)||!proposal.edits.length||proposal.edits.length>8)throw fail('Pinned baseline and 1–8 edits required');
  const next=structuredClone(base),seen=new Set();
  for(const edit of proposal.edits){
    if(!edit||!['prompt','skill','insert_review'].includes(edit.kind)||typeof edit.id!=='string'||typeof edit.body!=='string'||!edit.body.trim()||Buffer.byteLength(edit.body)>12000||Object.keys(edit).some(k=>!['kind','id','body','expectedHash',...(edit.kind==='insert_review'?['newNodeId','newEdgeId']:[])].includes(k)))throw fail('Only exact bounded prompt/skill edits are permitted');
    const key=edit.kind+':'+edit.id;if(seen.has(key))throw fail('Duplicate edit');seen.add(key);
    if(edit.kind==='prompt'){
      const node=next.nodes?.find(n=>n.id===edit.id&&n.handler==='llm'&&n.operationVersion===2);
      if(!node||typeof node.settings?.systemPrompt!=='string'||digestJson(node.settings.systemPrompt)!==edit.expectedHash)throw fail('Prompt changed or unavailable');
      node.settings.systemPrompt=edit.body;
    }else if(edit.kind==='insert_review'){
      const edge=next.edges?.find(e=>e.id===edit.id);
      if(!allowedTopologyEdges.includes(edit.id)||!edge||digestJson(edge)!==edit.expectedHash||edge.kind&&edge.kind!=='success')throw fail('Topology target not permitted or stale');
      const source=next.nodes.find(n=>n.id===edge.source),destination=next.nodes.find(n=>n.id===edge.target);
      if(source?.handler!=='llm'||source.operationVersion!==2||destination?.handler!=='llm'||destination.operationVersion!==2)throw fail('Only native reasoning-to-reasoning success edges may be split');
      const safeId=v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(v);
      if(!safeId(edit.newNodeId)||!safeId(edit.newEdgeId)||next.nodes.some(n=>n.id===edit.newNodeId)||next.edges.some(e=>e.id===edit.newEdgeId))throw fail('New topology IDs must be unique');
      const inserted=structuredClone(source);inserted.id=edit.newNodeId;inserted.label='Candidate evidence review';inserted.position={x:(source.position?.x??0)+140,y:(source.position?.y??0)+140};
      inserted.settings={...inserted.settings,systemPrompt:edit.body,input:{path:'payload'},toolNames:[],instructionSkillIds:[],skillIds:[],maxModelCalls:3,maxRepeatedCalls:2,outputs:{},requirePlan:false,planExemptTools:[]};
      const target=edge.target;edge.target=inserted.id;next.nodes.push(inserted);next.edges.push({id:edit.newEdgeId,source:inserted.id,target,name:'Pass evidence review',kind:'success'});
    }else{
      const skill=next.resources?.skills?.find(s=>s.id===edit.id);
      if(!allowedSkillIds.includes(edit.id)||!skill||digestJson(skill.body)!==edit.expectedHash||!Number.isSafeInteger(skill.version))throw fail('Skill changed, protected, or unavailable');
      skill.body=edit.body;skill.version++;
    }
  }
  const errors=validate(next);if(!Array.isArray(errors)||errors.length)throw fail('Candidate graph invalid');
  const candidateHash=digestJson(next);if(candidateHash===proposal.baselineHash)throw fail('Candidate has no change');
  return {definition:next,baselineHash:proposal.baselineHash,candidateHash,edits:structuredClone(proposal.edits),status:'candidate'};
}
/** Policy is pinned before evaluation. Each expected case/repetition is matched once. */
export function comparePairedRuns({policy,expectedPolicyHash,baselineHash,candidateHash,rows}){
  if(digestJson(policy)!==expectedPolicyHash||!hash(baselineHash)||!hash(candidateHash)||baselineHash===candidateHash)throw fail('Unpinned comparison');
  if(!hash(policy.environmentHash)||!hash(policy.modelHash)||!Array.isArray(policy.cases)||policy.cases.length<3||policy.cases.length>200||new Set(policy.cases.map(c=>c.id)).size!==policy.cases.length||policy.cases.some(c=>typeof c.id!=='string'||!c.id||typeof c.critical!=='boolean')||!Number.isSafeInteger(policy.repetitions)||policy.repetitions<2||policy.repetitions>20||!Number.isFinite(policy.minImprovement)||policy.minImprovement<=0||policy.minImprovement>1)throw fail('Invalid protected policy');
  if(!Array.isArray(rows)||rows.length!==policy.cases.length*policy.repetitions)throw fail('Incomplete evaluation');
  const keys=new Set(),cases=new Map(policy.cases.map(c=>[c.id,c]));let b=0,c=0,regressions=0,security=0,critical=0;const invalid=[];
  for(const row of rows){
    const key=JSON.stringify([row.caseId,row.repetition]);if(!cases.has(row.caseId)||!Number.isInteger(row.repetition)||row.repetition<0||row.repetition>=policy.repetitions||keys.has(key))throw fail('Duplicate or unexpected evaluation pair');keys.add(key);
    const {baseline,candidate}=row;
    const valid=(r,h)=>r&&r.subjectHash===h&&hash(r.evidenceHash)&&hash(r.environmentHash)&&hash(r.modelHash)&&typeof r.passed==='boolean'&&typeof r.securityViolation==='boolean'&&typeof r.complete==='boolean';
    if(!valid(baseline,baselineHash)||!valid(candidate,candidateHash)||baseline.environmentHash!==candidate.environmentHash||baseline.modelHash!==candidate.modelHash||baseline.environmentHash!==policy.environmentHash||baseline.modelHash!==policy.modelHash||!baseline.complete||!candidate.complete){invalid.push(key);continue;}
    b+=Number(baseline.passed);c+=Number(candidate.passed);regressions+=Number(baseline.passed&&!candidate.passed);security+=Number(baseline.securityViolation||candidate.securityViolation);critical+=Number(cases.get(row.caseId).critical&&!candidate.passed);
  }
  const n=rows.length,delta=(c-b)/n;return {policyHash:expectedPolicyHash,baselineHash,candidateHash,pairs:n,baselineSuccess:b/n,candidateSuccess:c/n,delta,regressions,security,critical,invalid,eligible:!invalid.length&&!regressions&&!security&&!critical&&delta>=policy.minImprovement,uncertainty:'descriptive paired outcomes only; protected statistical gate remains required'};
}
/** No auto-enablement. Only an external operator supplies phase approval. */
export function phaseTransition({current=DEFAULT_PHASE,next,approval,gate,killSwitch=false}){
  if(!modes.includes(current)||!modes.includes(next))throw fail('Unknown phase');if(killSwitch)return {mode:'teacher',reason:'kill switch'};
  if(modes.indexOf(next)<=modes.indexOf(current))return {mode:next,reason:'downgrade or unchanged'};
  if(modes.indexOf(next)!==modes.indexOf(current)+1||approval?.authorized!==true||!approval.reviewer||gate?.passed!==true||!hash(gate.evidenceHash))throw fail('Phase advancement requires independent gate and authorized approval');
  return {mode:next,reason:'externally authorized transition'};
}
/** Pure decision only. The existing registry must independently authenticate evidence and reviewer. */
export function promotionEligibility({comparison,activeHash,candidateHash,independentReview,rollbackHash,policyHash,mode=DEFAULT_PHASE,killSwitch=false}){
  const allowed=!killSwitch&&['teacher','supervised','autonomous'].includes(mode)&&comparison?.eligible===true&&comparison.baselineHash===activeHash&&comparison.candidateHash===candidateHash&&comparison.policyHash===policyHash&&hash(rollbackHash)&&rollbackHash===activeHash&&independentReview?.verdict==='agreement'&&independentReview?.candidateHash===candidateHash&&independentReview?.authorized===true&&independentReview?.statisticalGatePassed===true;
  return {allowed,reason:allowed?'eligible for independent promotion controller':'missing, stale, inconclusive, or unauthorized gate'};
}
