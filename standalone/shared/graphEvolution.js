import {createHash} from 'node:crypto';

/** Candidate edits never mutate active/serialized source definitions. */
export const EVOLUTION_MODES = Object.freeze(['off','shadow']);
export const EVOLUTION_MUTATIONS = Object.freeze(['retune_prompt','insert_reasoning_node','add_reasoning_route']);
const error = (message) => Object.assign(new Error(message),{code:'GRAPH_EVOLUTION_REJECTED'});
const safeId = v => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(v);
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export function graphFingerprint(definition){return hash(definition);}
export function safeMutation(definition, mutation, {validate=()=>[], allowedModels=[]}={}) {
  if (definition?.schemaVersion !== 5 || !Array.isArray(definition.nodes) || !Array.isArray(definition.edges)) throw error('A version 5 saved agent is required.');
  if (!EVOLUTION_MUTATIONS.includes(mutation?.kind)) throw error('Unsupported controlled graph mutation.');
  const candidate=structuredClone(definition);
  const nodeById=id=>candidate.nodes.find(n=>n.id===id);
  const target=nodeById(mutation.nodeId);
  if (mutation.kind === 'retune_prompt') {
    if (!target || target.handler!=='llm' || target.operationVersion!==2) throw error('Only a native LLM node can be retuned.');
    const prompt=mutation.systemPrompt;
    if (typeof prompt!=='string' || !prompt.trim() || prompt.length>12000) throw error('Provide a nonempty prompt shorter than 12K characters.');
    target.settings.systemPrompt=prompt;
    if (mutation.profileId!==undefined) {
      if (!allowedModels.includes(mutation.profileId)) throw error('The selected model profile was not preapproved for this experiment.');
      target.settings.profileId=mutation.profileId;
    }
  } else if (mutation.kind==='insert_reasoning_node') {
    const edge=candidate.edges.find(e=>e.id===mutation.edgeId);
    if(!edge || edge.kind && edge.kind!=='success')throw error('Only ordinary success edges can be split.');
    const source=nodeById(edge.source), destination=nodeById(edge.target);
    if(!source || !destination || ['start','human','tool','workflow'].includes(source.handler) || ['start','human','tool','workflow'].includes(destination.handler))throw error('Insertion cannot bypass a tool, human approval or delegated workflow.');
    const prototype=nodeById(mutation.prototypeNodeId);
    if(!prototype || prototype.handler!=='llm' || prototype.operationVersion!==2)throw error('Choose an existing native reasoning node as the prototype.');
    if(!safeId(mutation.newNodeId) || nodeById(mutation.newNodeId) || !safeId(mutation.newEdgeId) || candidate.edges.some(e=>e.id===mutation.newEdgeId))throw error('Choose unused stable IDs for the new node and exit.');
    if(typeof mutation.systemPrompt!=='string' || !mutation.systemPrompt.trim() || mutation.systemPrompt.length>12000)throw error('Give the new node a bounded prompt.');
    const newNode=structuredClone(prototype);
    newNode.id=mutation.newNodeId;newNode.label=String(mutation.label??'Review evidence').slice(0,100);
    newNode.position={x:(source.position.x+destination.position.x)/2,y:(source.position.y+destination.position.y)/2+160};
    newNode.settings={...newNode.settings,input:{path:'payload'},toolNames:[],instructionSkillIds:[],skillIds:[],maxModelCalls:3,maxRepeatedCalls:2,
      systemPrompt:mutation.systemPrompt,outputs:{},requirePlan:false,planExemptTools:[]};
    edge.target=newNode.id;
    candidate.nodes.push(newNode);
    candidate.edges.push({id:mutation.newEdgeId,source:newNode.id,target:destination.id,name:'Pass reviewed evidence',kind:'success'});
  } else if (mutation.kind==='add_reasoning_route') {
    const source=nodeById(mutation.nodeId), destination=nodeById(mutation.targetNodeId);
    if(!source || source.handler!=='llm' || source.operationVersion!==2 || !destination || destination.handler!=='llm')throw error('New candidate routes must go from native LLM to LLM; no approvals, privileged tools or terminal endpoints.');
    if(!safeId(mutation.edgeId) || candidate.edges.some(e=>e.id===mutation.edgeId) || source.id===destination.id)throw error('Use a unique stable route ID and separate endpoints.');
    if(typeof mutation.description!=='string' || !mutation.description.trim() || mutation.description.length>300)throw error('Document the candidate route purpose.');
    candidate.edges.push({id:mutation.edgeId,source:source.id,target:destination.id,name:'Alternative reasoning route',description:mutation.description,kind:'success'});
  }
  // Guard all original capabilities/permissions and exact human approvals.
  // Experiments may explore topology and prompts, never silently acquire tools.
  const originals=new Map(definition.nodes.map(node=>[node.id,node]));
  for(const node of candidate.nodes){
    const old=originals.get(node.id);
    if(!old){if(node.settings?.toolNames?.length)throw error('Experimental nodes cannot acquire tools.');continue;}
    if(node.handler!==old.handler || node.operationVersion!==old.operationVersion || JSON.stringify(node.settings?.toolNames??[])!==JSON.stringify(old.settings?.toolNames??[]))throw error('Existing node operations and tool scopes must be preserved.');
    if(JSON.stringify(node.settings?.approvalRisks??[])!==JSON.stringify(old.settings?.approvalRisks??[]))throw error('Existing approval risk contracts must be preserved.');
  }
  if(candidate.maxSteps>definition.maxSteps)throw error('An experiment cannot increase the execution step budget.');
  const errors=validate(candidate);
  if(errors?.length)throw error(`Candidate does not validate: ${errors.slice(0,4).join('; ')}`);
  return {definition:candidate, parentHash:graphFingerprint(definition), candidateHash:graphFingerprint(candidate),mutation:structuredClone(mutation)};
}
export function compareScenarioResults(baseline,candidate,{minCases=3,minImprovement=0.04}={}){
  if(!Array.isArray(baseline)||!Array.isArray(candidate)||baseline.length!==candidate.length||baseline.length<minCases)throw error('Run matched, nonempty evaluation cases before comparing graph candidates.');
  const same=new Map(baseline.map(x=>[x.caseId,x]));
  if(same.size!==baseline.length || candidate.some(x=>!same.has(x.caseId)))throw error('Candidate and baseline cases must match exactly.');
  const valid=result=>typeof result.score==='number' && Number.isFinite(result.score)&&result.score>=0&&result.score<=1 && typeof result.passed==='boolean';
  if(!baseline.every(valid)||!candidate.every(valid))throw error('Every case needs a measured score [0,1] and pass/fail.');
  const mean=items=>items.reduce((acc,x)=>acc+x.score,0)/items.length;
  const regressions=candidate.filter(x=>same.get(x.caseId).passed && !x.passed).map(x=>x.caseId);
  const blocking=candidate.filter(x=>(same.get(x.caseId).critical || x.critical)&&!x.passed).map(x=>x.caseId);
  const baselineScore=mean(baseline), candidateScore=mean(candidate);
  return {baselineScore,candidateScore,delta:candidateScore-baselineScore,regressions,criticalFailures:blocking,
    better:regressions.length===0 && blocking.length===0 && candidateScore>=baselineScore+minImprovement,
    cases:candidate.length, gate:'offline-scored-eval; no automatic activation'};
}
export function proposedRecoveryMutation(definition,{failureClass='tool-failure'}={}) {
  if(definition?.schemaVersion!==5)return null;
  const node=definition.nodes?.find(n=>n.id==='reason'&&n.handler==='llm'&&n.operationVersion===2);
  if(!node)return null;
  // Never splice arbitrary tool output or error strings into trusted instructions.
  const generic='When a tool or verification attempt fails, inspect its fresh diagnostic receipt. Do not retry identical actions without changing the hypothesis. Verify a distinct repair with current tool evidence. If no safe repair remains, report the blockage.';
  if(String(node.settings.systemPrompt).includes(generic))return null;
  return {kind:'retune_prompt',nodeId:node.id,systemPrompt:`${node.settings.systemPrompt}\n\n[Candidate recovery rule: ${failureClass==='verification'?'verification':'tool'}]\n${generic}`};
}
