import {nativeExits} from './primitiveNativeProtocol.js';
/** Correct the current node's protocol error without inventing capabilities or
 * executing a prose/JSON response. Examples still require a fresh native call. */
export function nativeProtocolFeedback({workflow,node,native={},finishReason}){
 const prefix=finishReason==='length'?'The model exhausted its output token allowance without completing a native tool call. ':'The response contained no native tool call. ';
 const emptyExit=nativeExits(workflow,node).find(edge=>edge.resultSchema?.type==='object'&&edge.resultSchema.additionalProperties===false&&Object.keys(edge.resultSchema.properties??{}).length===0&&!(edge.resultSchema.required?.length)&&!(edge.evidenceChecks?.length)&&!(edge.evidenceAlternatives?.length));
 if(node.id==='plan'&&(native.planReported||native.progress?.tasks?.length)&&emptyExit)return prefix+'The checklist is already recorded. Finish this planning node now with one native function call: finish_step '+JSON.stringify({exit:emptyExit.id,result:{},evidenceReferences:[],summary:'Checklist published'})+'. Preserve every required field. This node cannot implement files or run commands. Do not repeat the checklist.';
 const active=native.codeChanges?.find(change=>change.status==='active');
 if(finishReason==='length'&&active&&(node.settings.toolNames??[]).includes('workspace.edit'))return prefix+'Keep the current file change small enough for the output budget. Emit one compact native code.execute call using the apply_actions template and an exact authorizedCalls entry for the current file. The existing human approval is still required; completed edits must not replay.';
 return prefix+'Emit one compact function call using this node’s supplied tool definitions, or finish_step with exit, result and evidenceReferences matching a saved exit. Text or JSON in message.content cannot execute tools. Do not add implementation or tool capabilities absent from this node.';
}
