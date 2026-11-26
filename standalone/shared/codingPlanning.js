import {availableNativeExits} from './primitiveNativeProtocol.js';
// Explicit, role-scoped draft refinement; no tools, routes or historical revisions change.
export function refineCodingPlanningDefinition(source){
 const graph=structuredClone(source),node=graph.nodes.find(n=>n.id==='approach'&&n.handler==='llm');
 if(!node)return graph;
 node.settings.maxNoProgressCalls=12;
 node.settings.systemPrompt=`Plan a bounded approach for the current request. The saved inspector handles workspace listing. If the inspection is absent, choose the saved inspect_workspace exit with result {} and evidenceReferences []. After inspection, use its actual workspace.list receipt from availableExitEvidence; do not search for or call workspace tools absent from this node's capabilities. The following code-planning node reads source and tests.
If public research is needed, discover the permitted web schema once, then use an exact approved Code Mode manifest for the actual web request. tools.search searches tool schemas, not Tetris facts or other public information. Do not repeatedly rediscover tools or repeat completed research. No writes or commands in this stage.
In code mode, finish with the native finish_step function: exit approach_ready, result {plan:"Your concise implementation and verification plan"}, evidenceReferences:["the actual workspace.list requestId"]. Include all three fields. In plan mode choose the saved plan_only exit and provide answerMarkdown instead. Ask a material clarification only when a missing fact cannot be discovered and changes the result or risk; routine reversible design choices are yours.`;
 if(!node.settings.toolNames.some(name=>/^workspace\./.test(name)))node.settings.instructionSkillIds=(node.settings.instructionSkillIds??[]).filter(id=>!['repo-orientation-v1','instruction-authoringInstructions'].includes(id));
 return graph;
}
export function codingHandoffHint(request){
 if(request.node.id!=='approach')return '';
 const exits=availableNativeExits(request.workflow,request.node,request);
 const inspect=exits.find(e=>e.id==='inspect_workspace');
 if(inspect)return '\nCURRENT HANDOFF: workspace inspection has not been bound yet. Call native finish_step with exactly '+JSON.stringify({exit:inspect.id,result:{},evidenceReferences:[]})+'.\n';
 const target=exits.find(e=>e.id===(request.input?.mode==='plan'?'plan_only':'approach_ready'));
 const refs=(request.exitEvidence??[]).filter(e=>e.tool==='workspace.list').map(e=>e.requestId);
 if(!target||!refs.length)return '';
 const research=(request.taskEvidence??[]).some(e=>['web.fetch','web.snapshot'].includes(e.name));
 return '\nCURRENT HANDOFF: workspace inspection is already recorded. Reuse that evidence; workspace file reads belong to the next stage. '+(research?'A research source is also recorded; do not refetch it. ':'If public research is requested, use one suitable web.fetch request through its exact approved manifest before this handoff. ')+
  'Then call native finish_step with all fields, for example '+JSON.stringify({exit:target.id,result:request.input?.mode==='plan'?{answerMarkdown:'Replace with the grounded read-only plan.'}:{plan:'Replace with your concise implementation and behavior-test plan.'},evidenceReferences:[...new Set(refs)]})+'. Replace only the plan text; retain the actual receipt IDs.\n';
}
