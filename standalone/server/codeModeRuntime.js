import { createHash } from 'node:crypto';
import { interpretCodeMode } from './codeModeInterpreter.js';
import { builtinToolSkill } from './builtinToolSkills.js';
import { previewToolArguments } from './codeModePresentation.js';
import { CODE_MODE_TOOL_NAMES, codeModeSource,describeCodeModeTool, searchCodeModeTools, validateAuthorizedCalls,
  needsCodeModeApproval } from '../shared/codeModeProtocol.js';

const fail=(code,message)=>Object.assign(new Error(message),{code});
const canonical=v=>v&&typeof v==='object'?Array.isArray(v)?v.map(canonical):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const codeArgsFingerprint=(name,args)=>createHash('sha256').update(JSON.stringify(canonical([name,args]))).digest('hex');

/**
 * Called in prepareTools and again at execution. Approvals cover exact arguments
 * AND their revision hashes; unknown/retargeted operations are denied.
 */
export async function inspectCodeModeAuthorization(args,{allowed,resolve,validate,execution,approvalRisks=[]}) {
  const actions=validateAuthorizedCalls(args.authorizedCalls??[],allowed,resolve,validate);
  const revisions=[];
  if(args.code!==undefined||args.template!==undefined){const sourceHash=createHash('sha256').update(codeModeSource(args)).digest('hex');revisions.push({index:-1,name:'code.execute',fingerprint:sourceHash,revision:sourceHash});}
  for(const [index,action] of actions.entries()) {
    const tool=resolve(action.name);
    if (!tool) throw fail('CODE_TOOL_DENIED','Unregistered tool in Code Mode manifest.');
    await tool.preflight?.(action.arguments,execution);
    const rev=tool.revision?await tool.revision(action.arguments,execution):null;
    revisions.push({index,name:action.name,fingerprint:codeArgsFingerprint(action.name,action.arguments),revision:rev});
  }
  return { revisions, requiresApproval:needsCodeModeApproval(actions,resolve,approvalRisks) };
}

/**
 * One script may chain many tool calls and consume intermediate results in its own
 * bounded AST evaluation. Every leaf is authorized AGAIN at dispatch. Individual
 * results are returned as immutable observations for LangGraph evidence/Historia.
 *
 * The caller's invoke(name,args,metadata) MUST use xp-evolution's existing
 * toolHost / special internal dispatcher. There is no direct OS access here.
 */
export async function executeCodeModeProgram(args,{allowed,resolve,validate,execution,approved=false,
  revisions=[],approvalRisks=[],requirePlan=false,hasPlan=false,prePlanTools=[],invoke,signal,onLog=()=>{},onObservation=()=>{},resolveSkill=null,resultBytes=65536}) {
  if(!Array.isArray(allowed)||typeof invoke!=='function')throw new Error('Code Mode needs pinned allowed capabilities and audited host dispatch.');
  const authorizedCalls=validateAuthorizedCalls(args.authorizedCalls??[],allowed,resolve,validate);
  const source=codeModeSource(args),sourceHash=createHash('sha256').update(source).digest('hex');
  const sourcePin=revisions.find(item=>item.index===-1&&item.name==='code.execute');
  if(args.template&&!sourcePin||sourcePin&&(sourcePin.revision!==sourceHash||sourcePin.fingerprint!==sourceHash))throw fail('CODE_REVISION_STALE','The approved program source changed or its template pin is missing. Prepare a fresh exact-source review.');
  const used=new Set(),manifestUsed=new Set(),observations=[],logs=[];
  let activePlan=hasPlan;
  const registered=name=>allowed.includes(name)&&!CODE_MODE_TOOL_NAMES.includes(name)?resolve(name):null;
  const toolCall=async (name,input,{ordinal})=>{
    const tool=registered(name);
    if(!tool)throw fail('CODE_TOOL_DENIED',`Tool '${name}' is outside this saved node's allowed internal tools.`);
    const errors=validate?.(tool,input)??[];
    if(errors.length)throw fail('CODE_ARGUMENTS',`Invalid ${name} arguments: ${errors.join('; ')}. Inspect tools.describe(${JSON.stringify(name)}) for the registered schema and factory tool skill; correct the arguments before retrying.`);
    if(!activePlan && requirePlan && name!=='agent.report_progress' && !prePlanTools.includes(name))
      throw fail('CODE_PLAN_REQUIRED','Report the task plan via agent.report_progress before executing product actions.');
    const risk=tool.risk;
    const mutation=!['read','navigate'].includes(risk) || approvalRisks.includes(risk);
    let manifestIndex=-1;
    if(mutation) {
      manifestIndex=authorizedCalls.findIndex((action,index)=>!used.has(index)&&codeArgsFingerprint(action.name,action.arguments)===codeArgsFingerprint(name,input));
      if(manifestIndex<0 || !approved)throw fail('CODE_APPROVAL_REQUIRED',`Operation '${name}' needs an approved manifest entry with exactly matching arguments. Submit a separate program if inputs were computed by the previous read-only program.`);
    }
    await tool.preflight?.(input,execution);
    const actualRev=tool.revision?await tool.revision(input,execution):null;
    if(mutation) {
      const expected=revisions.find(item=>item.index===manifestIndex);
      if(!expected||expected.fingerprint!==codeArgsFingerprint(name,input)||JSON.stringify(canonical(actualRev))!==JSON.stringify(canonical(expected.revision)))
        throw fail('CODE_REVISION_STALE',`The approved ${name} revision has changed. No action executed; prepare a fresh approval.`);
      used.add(manifestIndex);
    }
    else manifestIndex=authorizedCalls.findIndex((action,index)=>!manifestUsed.has(index)&&codeArgsFingerprint(action.name,action.arguments)===codeArgsFingerprint(name,input));
    if(manifestIndex>=0)manifestUsed.add(manifestIndex);
    const requestId=`${String(execution?.codeProgramId ?? execution?.identity?.userMessageId ?? 'code').slice(0,80)}-c${String(ordinal).padStart(2,'0')}`;
    const receipt=await invoke(name,input,{ordinal,requestId,approved:mutation,tool});
    const result={requestId,toolCallId:receipt.toolCallId??null,name,manifestIndex:manifestIndex>=0?manifestIndex:null,success:receipt.success===true,
      ...(receipt.result!==undefined?{result:receipt.result}:{}),
      ...(!receipt.success?{error:receipt.error??'The tool failed.',errorCode:receipt.errorCode??'TOOL_FAILED'}:{}),
      ...(receipt.appliedCodeChanges ? {appliedCodeChanges:receipt.appliedCodeChanges} : {})};
    if(receipt.progressFingerprint)result.progressFingerprint=receipt.progressFingerprint;
    const fullSize=Buffer.byteLength(JSON.stringify(result));
    const savedObservation=fullSize <= 12288 ? result : {
      requestId,toolCallId:result.toolCallId,name,manifestIndex:result.manifestIndex,success:result.success,...(result.progressFingerprint?{progressFingerprint:result.progressFingerprint}:{}),
      ...(result.success ? {result:{truncated:true,sourceToolCallId:result.toolCallId,
        // Preserve standard verification fields where available; complete output
        // stays in the durable per-tool record, not the model transcript.
        ...(result.result?.verified !== undefined ? {verified:result.result.verified} : {}),
        ...(result.result?.exit_code !== undefined ? {exit_code:result.result.exit_code} : {})}}
       : {error:String(result.error).slice(0,1000),errorCode:result.errorCode})};
    Object.defineProperty(savedObservation,'inputPreview',{value:previewToolArguments(input),enumerable:false});
    observations.push(savedObservation);
    onObservation(savedObservation);
    if(name==='agent.report_progress' && receipt.success && Array.isArray(receipt.result?.tasks)&&receipt.result.tasks.length)activePlan=true;
    return {success:result.success,...(result.result!==undefined?{result:result.result}:{}), ...(!result.success?{error:result.error,errorCode:result.errorCode}:{}),
      requestId,name,receiptId:requestId,toolCallId:result.toolCallId};
  };
  try {
    const output=await interpretCodeMode(source,{
      limits:{resultBytes:Number.isSafeInteger(resultBytes)?Math.max(4096,Math.min(262144,resultBytes)):65536},
      call:toolCall,
      search:query=>searchCodeModeTools(allowed,resolve,query),
      describe:name=>{
        const descriptor=describeCodeModeTool(allowed,resolve,name);
        const tool=resolve(name);
        if(tool.connectionId)return descriptor;
        const pinned=resolveSkill?.(name);
        const skill=pinned??builtinToolSkill(tool);
        return {...descriptor,skill:{id:skill.id,hash:skill.hash,body:skill.body,source:pinned?'execution-pin':'factory-contract',revision:pinned?.revision??0}};
      },
      action:index=>{
        if(!authorizedCalls[index])throw fail('CODE_APPROVAL_REQUIRED','No such action in this program manifest.');
        return structuredClone({name:authorizedCalls[index].name,input:authorizedCalls[index].arguments});
      },
      signal,
      onLog:line=>{logs.push(line);onLog(line);}
    });
    if(observations.length===0&&authorizedCalls.length)throw fail('CODE_NO_ACTION','The program dispatched none of its declared actions. Nothing was applied. Use template:"apply_actions" to execute the exact manifest, or invoke a selected manifest entry through tools.action(index). Do not return a placeholder.');
    if(observations.length===0&&logs.length===0&&(output.result===null||output.result===undefined))throw fail('CODE_NO_ACTION','This program returned no data and called no product tool. A null placeholder cannot advance the task. Use a permitted tool for the current file, return useful selected data, or choose an honest saved finish_step exit.');
    return {success:true,result:output.result,observations,logs,steps:output.steps,durationMs:output.durationMs,
      approvedActionsExecuted:used.size,approvedActionsUnused:authorizedCalls.filter(action=>!['read','navigate'].includes(resolve(action.name)?.risk)||approvalRisks.includes(resolve(action.name)?.risk)).length-used.size,
      manifestActionsExecuted:manifestUsed.size,manifestActionsUnused:authorizedCalls.length-manifestUsed.size};
  } catch(error){
    // A script may have changed external state before failing. Return those receipts,
    // never retry automatically, and keep its exact parent request in 'failed'.
    error.codeModeObservations=observations;
    error.codeModeLogs=logs;
    throw error;
  }
}
