import {createPrimitiveNode} from './primitiveAgentModel.js';
/** Versioned graph transform only; never rewrites an activated revision. */
export function addIntentRouting(source){
 const graph=structuredClone(source);
 if(graph.nodes.some(n=>n.id==='intent_router'))return graph;
 const begin=graph.edges.find(e=>e.id==='begin'),respond=graph.nodes.find(n=>n.id==='respond');
 if(!begin||!respond)throw new Error('Intent routing requires the coding graph entry and response nodes.');
 const implementation=begin.target;
 const readable=new Set(['workspace.list','workspace.read','workspace.search','workspace.hash','workspace.grep','workspace.find_files','history.search','history.list','skills.list','skills.search','skills.read','skills.reference','agent.report_status']);
 const permitted=[...new Set(graph.nodes.flatMap(n=>n.settings.toolNames??[]))].filter(n=>readable.has(n));
 const router=createPrimitiveNode('data','intent_router');router.settings.input={fields:{action:{path:'entry.intentRoute'}}};router.settings.actionPath='action';
 const reason=createPrimitiveNode('llm','readonly_reason');reason.operationVersion=2;
 Object.assign(reason.settings,{input:{path:'entry'},context:{path:'variables'},toolNames:permitted,requirePlan:false,maxModelCalls:12,maxRepeatedCalls:3,maxNoProgressCalls:6,maxOutputTokens:4096,
  purpose:'Answer or plan without implementation or mutation.',systemPrompt:'Fulfill the read-only request. For a factual question, answer directly and disclose uncertainty; use relevant allowed reads only if needed. You do not have a checklist publishing capability. Do not inspect a workspace merely to explain a general concept. For a planning request, provide distinct useful alternatives with tradeoffs and ask the user to select or describe another option via readonly_ask. Their selection is a planning choice, never mutation approval. A selected choice is in context.intentChoice. Finish with readonly_complete or readonly_chosen, result {answerMarkdown:string}, and actual read evidence if used. No file edits, commands, terminal, browser actions or implementation are allowed.'});
 const tools=createPrimitiveNode('tool','readonly_tools');tools.operationVersion=2;Object.assign(tools.settings,{mode:'dispatch',toolNames:permitted});
 const choice=createPrimitiveNode('human','readonly_choice');choice.operationVersion=2;Object.assign(choice.settings,{kind:'clarification',promptPath:'question',optionsPath:'options',outputs:{intentChoice:{path:'result.response'}}});
 begin.target=router.id;graph.nodes.push(router,reason,tools,choice);
 const answerSchema={type:'object',additionalProperties:false,required:['answerMarkdown'],properties:{answerMarkdown:{type:'string',minLength:1}}};
 graph.edges.push(
  {id:'intent_implementation',source:router.id,target:implementation,name:'Implement explicit action request'},
  {id:'intent_readonly',source:router.id,target:reason.id,name:'Answer or plan read-only'},
  {id:'readonly_call',source:reason.id,target:tools.id,kind:'tools',name:'Read permitted evidence'},
  {id:'readonly_observe',source:tools.id,target:reason.id,kind:'result',name:'Use observed facts'},
  {id:'readonly_tool_error',source:tools.id,target:reason.id,kind:'error',name:'Inspect read failure'},
  {id:'readonly_retry',source:reason.id,target:reason.id,kind:'error',name:'Correct read-only response'},
  {id:'readonly_complete',source:reason.id,target:respond.id,name:'Answer without pending choice',availableWhen:{path:'input.choiceRequired',operator:'missing'},evidencePolicy:'optional',resultSchema:answerSchema},
  {id:'readonly_chosen',source:reason.id,target:respond.id,name:'Explain selected plan',availableWhen:{path:'context.intentChoice',operator:'present'},evidencePolicy:'optional',resultSchema:answerSchema},
  {id:'readonly_ask',source:reason.id,target:choice.id,name:'Ask planning choice',evidencePolicy:'optional',resultSchema:{type:'object',additionalProperties:false,required:['question','options'],properties:{question:{type:'string',minLength:1,maxLength:2000},options:{type:'array',minItems:2,maxItems:4,items:{type:'string',minLength:1,maxLength:500}}}}},
  {id:'readonly_reply',source:choice.id,target:reason.id,kind:'result',name:'Continue planning with user choice'}
 );
 return graph;
}
