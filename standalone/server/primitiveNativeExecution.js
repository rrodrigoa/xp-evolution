import { validateAgentSchema } from '../shared/agentJsonSchema.js';
import { resolvePrimitiveBinding } from '../shared/primitiveAgentModel.js';
import { FINISH_STEP, nativeExits, validateNativeFinish } from '../shared/primitiveNativeProtocol.js';
import {toolProgressKeys} from '../shared/toolProgress.js';
import { visibleCodeModeTools, CODE_EXECUTE, CODE_SEARCH } from '../shared/codeModeProtocol.js';
import { capabilityByName } from './assistantCapabilities.js';
import {nativeProtocolFeedback} from '../shared/nativeProtocolFeedback.js';
import {effectiveExecutionLimit} from '../shared/agentExecutionLimits.js';
const publicToolNames = names => visibleCodeModeTools(names,name => Boolean(capabilityByName(name)?.connectionId));

const edgeFor = (workflow, node, kind) => {
  const edges = workflow.edges.filter(edge => edge.source === node.id && edge.kind === kind);
  if (edges.length !== 1) throw new Error(`${node.label} requires exactly one saved '${kind}' transition.`);
  return edges[0].id;
};
const signature = calls => JSON.stringify(calls.map(({ name, arguments: args }) => ({ name, arguments: args })));
const toolMessage = (call, result) => {
  // Leaf receipts remain in the durable execution state and Historia. Only
  // compact identifiers/statuses and the curated program output hit LLM context.
  const value = result.name === CODE_EXECUTE ? {name:result.name,requestId:result.requestId,success:result.success,
    ...(result.error?{error:result.error}:{}),
    output:result.result?.output,
    ...((result.result?.logs?.length??0)>0?{logs:result.result.logs}:{}),
    receipts:(result.result?.observations??[]).map(x=>({requestId:x.requestId,name:x.name,success:x.success,
      ...(x.toolCallId?{toolCallId:x.toolCallId}:{}),...(x.error?{error:x.error}:{} )})),
    ...(result.result?.partial?{partial:true}:{})} : result;
  return {role:'tool',tool_call_id:call.id,tool_name:call.name,content:JSON.stringify(value)};
};
function describeToolFailure(result) {
  if (result.success) return result;
  const code = result.errorCode ?? 'TOOL_FAILED';
  const correction = code === 'FILE_EDIT_REQUIRED' ? 'Write and obtain approval for the planned file edit; do not retry terminal.open yet.'
    : code === 'PARENT_DIRECTORY_MISSING' ? 'Create only the reported missing parent directory through workspace.edit mkdir with a new exact approval, then retry the original edit. This error does not revoke the folder grant.'
    : code === 'POWERSHELL_SYNTAX' ? 'Fix the reported parser line in the proposed script and submit the corrected edit. No file was written.'
    : code === 'RUNNER_PLATFORM_MISMATCH' ? 'Use an approved Windows terminal for host PowerShell. Do not retry a host command inside the Linux snapshot.'
    : code === 'SESSION_LIMIT' ? 'Reuse an open terminal. Close an unused terminal before requesting a new one.'
    : code === 'VERIFICATION_HANDOFF_REQUIRED' ? 'Select the saved verification exit with the file edit evidence.'
    : code === 'invalid_tool_arguments' || code === 'INVALID_ARGUMENT' ? 'Correct the arguments using the tool schema before issuing a new call.'
    : code === 'PERMISSION_DENIED' || code === 'SESSION_CLOSED' || code === 'SESSION_NOT_FOUND' ? 'Check the current grant or session. Do not retry unchanged.'
    : 'Use the error message and tool contract to change the next action. Do not repeat an unchanged failure or claim completion.';
  return { ...result, failure: { code, message: result.error, correction } };
}

// This checkpointed channel is not writable through model result/output mappings.
export async function executeNativePrimitive({ node, workflow, definition, state, config, input, adapters }) {
  if (node.handler !== 'llm' && !(node.handler === 'tool' && node.settings.mode === 'dispatch')) return null;
  const native = structuredClone(state.native ?? { sessions: {}, observations: [], pending: [], diagnostics: [] });
  const invalidated=new Set(native.invalidatedObservationIds??[]),currentObservations=native.observations.filter(value=>!invalidated.has(value.requestId));
  const s = node.settings;
  try {
  if (node.handler === 'llm') {
    const session = native.sessions[node.id] ??= { input, transcript: [], calls: 0, repeated: 0, lastSignature: null, observationSignature: null };
    // Tool and Human back-edges append observations without replacing the model step's original input.
    const boundInput = session.input;
    native.callTotals ??= {};
    const total=native.callTotals[node.id]??session.calls;
    const callLimit=effectiveExecutionLimit(s.maxModelCalls,state.identity,config),noProgressLimit=effectiveExecutionLimit(s.maxNoProgressCalls,state.identity,config),repeatedLimit=effectiveExecutionLimit(s.maxRepeatedCalls,state.identity,config),lastDiagnosis=native.diagnostics.findLast(value=>value.nodeId===node.id)?.message??'No verified completion was produced for this node';
    if (callLimit!==-1&&total >= callLimit) throw Object.assign(new Error(`${node.label}: total model-call budget ${callLimit} exhausted. Last diagnosis: ${lastDiagnosis}.`), { primitiveBudgetExhausted: true,code:'MODEL_CALL_LIMIT' });
    if(noProgressLimit!==-1&&noProgressLimit && (session.stalledCalls??0)>=noProgressLimit) throw Object.assign(new Error(`${node.label}: ${noProgressLimit} calls without new successful tool evidence. Last diagnosis: ${lastDiagnosis}.`),{primitiveBudgetExhausted:true,code:'NO_PROGRESS_LIMIT'});
    const errors = s.inputSchema ? validateAgentSchema(s.inputSchema, boundInput) : [];
    if (errors.length) throw new Error(`Input contract: ${errors.join('; ')}`);
    session.calls++;
    native.callTotals[node.id]=total+1;session.stalledCalls=(session.stalledCalls??0)+1;
    adapters.budget?.({totalCalls:total+1,hardLimit:callLimit,callsWithoutProgress:session.stalledCalls,noProgressLimit:noProgressLimit??null});
    const exitEvidence = nativeExits(workflow, node).flatMap(edge => [...(edge.evidenceChecks ?? []), ...(edge.evidenceAlternatives ?? []).flatMap(path => path.checks)].flatMap(contract => {
      const after = contract.afterTool ? currentObservations.findLastIndex(item => item.success && item.name === contract.afterTool) : -1;
      const evidence = currentObservations.findLast((item, index) => index > after && item.success && item.name === contract.toolName);
      return evidence ? [{ exit: edge.id, tool: evidence.name, requestId: evidence.requestId }] : [];
    }));
    const request = { native: true, workflow, node, purpose: s.purpose, systemPrompt: s.systemPrompt, exitEvidence,
      input: boundInput, inputSchema: s.inputSchema, responseSchema: s.responseSchema,
      ...(s.context ? { context: resolvePrimitiveBinding(s.context, state) } : {}),
      ...(s.context ? {
        latestObservation: currentObservations.findLast(item => item.success && s.toolNames.includes(item.name) && item.name !== 'agent.report_progress'),
      } : {}),
      ...(s.toolNames.includes('agent.report_changes') && native.codeChanges ? { codeChanges: native.codeChanges } : {}),
      ...(s.toolNames.includes('agent.report_progress') && native.progress ? { progress: native.progress } : {}), transcript: session.transcript,
      taskEvidence:currentObservations.filter(o=>o.success&&!['agent.report_progress','agent.report_changes',CODE_EXECUTE,CODE_SEARCH].includes(o.name)).slice(-16).map(o=>({requestId:o.requestId,name:o.name,...(o.result?.path?{path:o.result.path}:{}),...(o.result?.verified===true?{verified:true}:{})})),
      profileId: s.profileId ?? workflow.profileId ?? definition.profileId, toolNames: publicToolNames(s.toolNames) };
    const response = await adapters.model(request, { node, workflow, state, config });
    const calls = response.requests ?? [];
    if (!calls.length) {
      if (response.message) session.transcript.push(response.message);
      session.repeated = session.lastSignature === 'no-native-tool-call' ? session.repeated + 1 : 1;
      session.lastSignature = 'no-native-tool-call';
      const message=nativeProtocolFeedback({workflow,node,native,finishReason:response.finishReason});
      const exhausted=repeatedLimit!==-1&&session.repeated>repeatedLimit;
      throw Object.assign(new Error(exhausted ? `${message} Repeated protocol failure (${session.repeated} attempts; configured limit ${repeatedLimit}). Edit the node native-call instructions or model profile before retrying.` : message), { modelResponse: response.message, ...(exhausted ? { primitiveBudgetExhausted: true,code:'REPEATED_ACTION_LIMIT' } : {}) });
    }
    if (calls.length > 32 || new Set(calls.map(call => call.id)).size !== calls.length || calls.some(call => typeof call.id !== 'string' || !call.id || !call.arguments || typeof call.arguments !== 'object' || Array.isArray(call.arguments))) throw new Error('Invalid native tool-call identities or arguments.');
    session.transcript.push(response.message);
    if (s.requirePlan && !(native.planReported || native.progress?.tasks?.length) && calls.some(call => ![CODE_EXECUTE,CODE_SEARCH,'agent.report_progress'].includes(call.name) && !(s.planExemptTools??[]).includes(call.name)))
      throw new Error('First report the requested customer outcomes with agent.report_progress and stable task IDs. Product actions and completion follow the saved plan.');
    const nextSignature = signature(calls.map(call => call.name === FINISH_STEP ? { ...call, arguments: { exit: call.arguments.exit, evidenceReferences: call.arguments.evidenceReferences } } : call));
    const observed = JSON.stringify(native.observations.slice(-calls.length).map(({ name, success, result, error }) => ({ name, success, result, error })));
    session.repeated = nextSignature === session.lastSignature && observed === session.observationSignature ? session.repeated + 1 : 1;
    session.lastSignature = nextSignature;
    session.observationSignature = observed;
    if (repeatedLimit!==-1&&session.repeated > repeatedLimit) throw Object.assign(new Error(`Repeated action without new evidence (${session.repeated} attempts). Last issue: ${lastDiagnosis}`), { primitiveBudgetExhausted: true,code:'REPEATED_ACTION_LIMIT' });
    const finishes = calls.filter(call => call.name === FINISH_STEP);
    if (finishes.length && s.requirePlan && !(native.planReported || native.progress?.tasks?.length)) throw new Error('Report the task plan through code.execute before choosing an exit.');
    if (finishes.length) {
      if (calls.length !== 1) throw new Error('finish_step cannot be combined with other tool requests. Inspect their results before finishing.');
      const call = finishes[0];
      try {
        const edge = validateNativeFinish(call, workflow, node, currentObservations, { input: boundInput, ...(s.context ? { context: request.context } : {}) });
        const target = workflow.nodes.find(target => target.id === edge.target);
        if (edge.id === 'ready_to_verify' && native.codeChanges?.some(change => ['pending', 'active'].includes(change.status))) throw new Error('Update the code-change snapshot with evidence for the current change, then finish the remaining changes before verification.');
        const unfinished = native.progress?.tasks?.filter(task => !['completed', 'blocked', 'canceled'].includes(task.status)) ?? [];
        if (s.requirePlan && target?.handler === 'end' && unfinished.length) throw new Error(`Call agent.report_progress with the full checklist before finishing. Still open: ${unfinished.map(task => `${task.id} (${task.title})`).join(', ')}. Use actual evidence or explicitly explain why a task is blocked or out of scope.`);
        if(target?.handler==='end'&&target.settings?.terminalStatus!=='blocked'&&adapters.verifyCompletion){
          const verification=await adapters.verifyCompletion({identity:state.identity,config});
          if(verification?.applies&&!verification.allowed)throw Object.assign(new Error('Protected host verification rejected completion: '+verification.reason+'.'+(verification.failedCases?.length?' Failed behavior cases: '+verification.failedCases.join(', ')+'.':'')+' Correct the implementation and its actual task tests; model statements cannot satisfy this gate.'),{code:'PROTECTED_VERIFICATION_REQUIRED'});
        }
        adapters.nativeDecision?.(call, { node, workflow, state }, { status: 'completed', edgeId: edge.id, nextNodeId: edge.target });
        session.transcript.push(toolMessage(call, { success: true, exit: edge.id }));
        // A later invocation of this node starts a new step; evidence remains immutable.
        if (target?.handler === 'human') native.origin = node.id;
        else delete native.sessions[node.id];
        return { native, result: call.arguments.result, route: edge.id };
      } catch (error) {
        adapters.nativeDecision?.(call, { node, workflow, state }, { status: 'failed', error: error.message });
        session.transcript.push(toolMessage(call, { success: false, error: error.message }));
        throw Object.assign(error, { nativeState: native });
      }
    }
    const unavailable = calls.filter(call => !publicToolNames(s.toolNames).includes(call.name)).map(call => call.name);
    if (unavailable.length) {
      const exits = nativeExits(workflow, node);
      const exit = unavailable.find(name => exits.some(edge => edge.id === name));
      throw new Error(exit
        ? `'${exit}' is a saved exit, not a tool. Call the native tool finish_step with exit="${exit}", result matching its schema, and evidenceReferences.`
        : `The model requested an unavailable tool: ${unavailable.join(', ')}. Available: ${[...s.toolNames, FINISH_STEP].join(', ')}.`);
    }
    native.originAttempt = adapters.nativeRequests?.(calls, { node, workflow, state });
    native.pending = calls; native.origin = node.id;
    return { native, result: { requests: calls }, route: edgeFor(workflow, node, 'tools') };
  }
  if (node.handler === 'tool' && s.mode === 'dispatch') {
    if (!native.pending.length || !native.origin) throw new Error('No checkpointed native requests to dispatch.');
    const origin = workflow.nodes.find(item => item.id === native.origin && item.handler === 'llm');
    if (!origin || native.pending.some(call => !publicToolNames(s.toolNames).includes(call.name) || !publicToolNames(origin.settings.toolNames).includes(call.name))) throw new Error('Tool execution is outside the saved node availability.');
    let prepared;
    try {
      prepared = await adapters.prepareTools(native.pending.map(({ id, name, arguments: args }) => ({ id, name, arguments: args })), { node, workflow, state, config });
    } catch (error) {
      const results = native.pending.map(call => describeToolFailure({ requestId: call.id, name: call.name, success: false, error: error.message, errorCode: error.code }));
      appendResults(native, results);
      return { native, result: { results }, route: edgeFor(workflow, node, 'result') };
    }
    native.pending = prepared.requests;
    if (prepared.requiresApproval && !native.approved) return { native, result: prepared, route: edgeFor(workflow, node, 'approval') };
    const output = await adapters.executeTools(native.pending, { node, workflow, state, config });
    appendResults(native, output.results);
    return { native, result: output, route: edgeFor(workflow, node, 'result') };
  }
  return null;
  } catch (error) {
    const session = native.sessions[node.id];
    if (session) {
      const answered = new Set(session.transcript.filter(message => message.role === 'tool').map(message => message.tool_call_id));
      for (const message of [...session.transcript]) for (const call of message.tool_calls ?? []) if (!answered.has(call.id)) {
        session.transcript.push(toolMessage({ id: call.id, name: call.function.name }, { success: false, error: error.message })); answered.add(call.id);
      }
    }
    error.nativeState ??= native; throw error;
  }
}

export function appendResults(native, results) {
  const session = native.sessions[native.origin];
  if (!session) throw new Error('Tool results have no originating model attempt.');
  const previousChange=native.codeChanges?.find(c=>c.status==='active');
  for (const observation of results) {
    const result = describeToolFailure(observation);
    const request = native.pending.find(call => call.id === result.requestId);
    if (!request) throw new Error('Tool result has no matching request identity.');
    // A Code Mode parent returns individually audited leaf observations.
    // Preserve them as first-class evidence with their original tool names and
    // request IDs so required exits, progress verification and Historia work.
    if (result.name === CODE_EXECUTE && Array.isArray(result.result?.observations)) {
      for (const nested of result.result.observations.slice(0,32)) {
        if (!nested || typeof nested.requestId !== 'string' || typeof nested.name !== 'string') continue;
        native.observations.push(structuredClone(nested));
        if (nested.name === 'agent.report_progress' && nested.success) {
          native.progress = structuredClone(nested.result);
          native.planReported ||= Boolean(native.progress.tasks?.length);
        }
        if (nested.name === 'agent.report_changes' && nested.success) native.codeChanges = structuredClone(nested.result.changes);
        if (nested.name === 'workspace.edit' && nested.success && nested.appliedCodeChanges) native.codeChanges = structuredClone(nested.appliedCodeChanges);
      }
    }
    native.observations.push(structuredClone(result));
    for(const key of toolProgressKeys(result)) {
      session.progressKeys??=[];
      if(!session.progressKeys.includes(key)){session.progressKeys.push(key);session.stalledCalls=0;}
    }
    if (result.name === 'agent.report_progress' && result.success) {
      native.progress = structuredClone(result.result);
      native.planReported ||= Boolean(native.progress.tasks?.length);
    }
    if (result.name === 'agent.report_changes' && result.success) native.codeChanges = structuredClone(result.result.changes);
    if (result.name === 'workspace.edit' && result.success && result.appliedCodeChanges) native.codeChanges = structuredClone(result.appliedCodeChanges);
    session.transcript.push(toolMessage(request, result));
  }
  native.pending = []; native.approved = false;
  // A file slice ends only after an actual approved edit advances its recorded
  // change. Keep every durable receipt and the absolute call budget; replace the
  // model's old slice transcript so stale source/plans cannot dominate the next file.
  const completed=previousChange&&native.codeChanges?.find(c=>c.id===previousChange.id&&c.status==='completed'&&c.evidenceReference);
  if(completed){
    const last=results.at(-1);
    session.transcript=[{role:'user',content:JSON.stringify({completedFile:completed.path,writeRequestId:completed.evidenceReference,
      nextFile:native.codeChanges.find(c=>c.status==='active')?.path??null,
      ...(last?.error?{lastProgramError:last.error}:{}),
      instruction:'The previous file slice is finished and must not be replayed. Implement the next active file from the current runtime checkpoint; read prior source only if required for its API.'})}];
  }
}

export function nativeHumanResult(nativeState, result, node) {
  const native = structuredClone(nativeState);
  if (node.settings.kind === 'approval') {
    native.approved = result.approved === true;
    if (!native.approved) appendResults(native, native.pending.map(call => ({ requestId: call.id, name: call.name, success: false, userFeedback: result.response, error: `The user rejected this exact prepared action. Do not report it as executed. Feedback: ${result.response}` })));
  } else {
    const session = native.sessions[native.origin];
    if (session) session.transcript.push({ role: 'user', content: JSON.stringify({ clarification: result.response }) });
  }
  return native;
}
