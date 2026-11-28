/** Intent proposal is advisory; explicit action scope and user selection are separate.
 * No inferred write/terminal permission. Legacy explicit modes keep their old behavior. */
export function validateIntentDecision(value){
  const intents=['answer','plan','execute','write','mixed','clarify'];
  if(!value||!intents.includes(value.intent)||typeof value.mutationRequested!=='boolean'||!Array.isArray(value.options)||value.options.length>8||value.options.some(o=>!o||typeof o.id!=='string'||!o.id||typeof o.title!=='string'||!o.title||typeof o.tradeoff!=='string')||new Set(value.options.map(o=>o.id)).size!==value.options.length)throw new Error('Invalid intent decision');
  const readOnly=['answer','plan','clarify'].includes(value.intent)||!value.mutationRequested;
  const requiresChoice=value.intent==='plan'||value.intent==='clarify'||value.intent==='mixed'&&value.options.length>=2;
  return {intent:value.intent,mode:readOnly||requiresChoice?'plan':'code',requiresChoice,options:structuredClone(value.options),mutationRequested:!readOnly};
}
export function intentEntryBindings(context,decision){
 const readOnly=context?.mode==='plan';
 return {intentRoute:readOnly?'intent_readonly':'intent_implementation',...(readOnly?{readOnly:true}:{}),
  ...(readOnly&&(decision?.requiresChoice||!decision)?{choiceRequired:true}:{})};
}
export function resolveIntentChoice(decision,choice){
  if(!decision.requiresChoice)throw new Error('No pending choice');
  if(!choice||typeof choice!=='object'||typeof choice.selection!=='string')throw new Error('Choice required');
  if(choice.selection==='custom'&&typeof choice.text==='string'&&choice.text.trim())return {kind:'custom',text:choice.text.trim().slice(0,4000),mode:'plan'};
  const option=decision.options.find(o=>o.id===choice.selection);if(!option)throw new Error('Unknown choice');
  return {kind:'selected',option,mode:'plan'}; // choice is not execution approval
}
/** Host resolves auto intent with one bounded, tool-free classification call. Never interpret a choice as approval. */
export async function routeAutomaticIntent({content,infer,signal}){
  if(typeof content!=='string'||!content.trim())throw new Error('Task text required');
  try{
    signal?.throwIfAborted();const raw=await infer({request:content.slice(0,24000),contract:{intent:'answer|plan|execute|write|mixed|clarify',mutationRequested:'boolean',options:[{id:'string',title:'string',tradeoff:'string'}]}},{signal});
    signal?.throwIfAborted();return validateIntentDecision(typeof raw==='string'?JSON.parse(raw):raw);
  }catch(error){signal?.throwIfAborted();return {intent:'clarify',mode:'plan',requiresChoice:true,mutationRequested:false,options:[],classificationUnavailable:true};}
}
export function requestForIntent(content,decision){
  if(!decision)return content;
  if(decision.classificationUnavailable)return `Automatic intent classification was unavailable. Explain this service limitation and ask the user to retry. Do not describe their request as ambiguous or invent design alternatives. Do not implement, execute actions, or claim completed work.\n\nOriginal request:\n${content}`;
  const directive=decision.intent==='answer'?'Answer the question directly using only relevant read-only evidence; do not create code or execute side effects.':decision.intent==='clarify'?'Clarify the requested outcome and ask before any mutation.':decision.mode==='plan'?'Develop practical alternatives with tradeoffs. If a material choice is unresolved, use the saved human clarification action and include a custom option. Do not implement or mutate until a separate explicit implementation request.':'Fulfill the requested implementation and verify actual results. Existing exact tool approvals remain mandatory.';
  return `${directive}\n\nUser request:\n${content}`;
}
