import { createHash, randomUUID } from 'node:crypto';
import { assistantDebugDatabase, listWorkspaceAiSkills, addMessage, getConversation, createAssistantClarification, getAssistantClarification, resolveAssistantClarification, createToolCall, updateToolCall, setConversationState, setAssistantTurnStatus, recordWorkspaceAuditEvent } from './assistantStore.js';
import { capabilityByName, validateCapabilityArguments } from './assistantCapabilities.js';
import { invokeGraphModel } from './assistantModelInvocation.js';
import { traceNode, debugTraceContext, executionNodeContext, linkDebugToolCall, saveDebugArtifact } from './assistantDebugTrace.js';
import { beginExecutionSpan, endExecutionSpan } from './assistantSpans.js';
import { readPrimitivePath, resolvePrimitiveBinding } from '../shared/primitiveAgentModel.js';
import { nativeFinishTool, nativeModelMessages } from '../shared/primitiveNativeProtocol.js';
import { nativeModelAdapter, normalizeNativeModelResponse } from '../shared/nativeModelAdapter.js';
import { attachProjectHistory } from './memoryModelContext.js';
import { approvalBrief } from '../shared/approvalBrief.js';
import { PROGRESS_CAPABILITY, PROGRESS_TOOL, CODE_CHANGES_CAPABILITY, CODE_CHANGES_TOOL, recordAppliedCodeChange, validateCodeChangeSnapshot, isCodeChangeEdit } from '../shared/agentExperience.js';
import { validateAgentSchema } from '../shared/agentJsonSchema.js';
import { HISTORY_TOOLS } from '../shared/agentHistoryProtocol.js';
import { searchScore, estimateTokens } from './skillCatalogCore.js';
import {constrainHarnessBudget} from './harnessContextBudget.js';
import {effectiveExecutionLimit} from '../shared/agentExecutionLimits.js';
import { reconcileTaskPlan, taskPlanCorrection } from '../shared/taskPlanning.js';
import { saveTaskPlanSnapshot } from './taskPlanLedger.js';
import { CODE_EXECUTE, CODE_SEARCH, codeModeSource,CODE_MODE_INSTRUCTIONS, codeModeNodeInstructions, codeModeInnerNames, searchCodeModeTools } from '../shared/codeModeProtocol.js';
import { CODE_MODE_CAPABILITIES } from './codeModeTools.js';
import {codingHandoffHint} from '../shared/codingPlanning.js';
import { inspectCodeModeAuthorization, executeCodeModeProgram } from './codeModeRuntime.js';
import { readPinnedBuiltinSkills,scopeInstructionSkills } from './builtinToolSkills.js';
import { previewToolArguments } from './codeModePresentation.js';
import { readAgentHistory } from './assistantHistoryTools.js';
import { modelPresentation } from '../shared/agentWaterfall.js';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const skillTools = ['skills.list', 'skills.search', 'skills.read', 'skills.reference'];
export const PRIMITIVE_KNOWLEDGE_TOOLS = [
  ['skills.list', 'List up to 20 allowed skill descriptions from the pinned agent revision; never returns skill bodies. Use skills.search for a narrower list.', [], {}],
  ['skills.search', 'Find relevant allowed skills by topic. Read selected results with skills.read.', ['query'], { query: { type: 'string', minLength: 1, maxLength: 300, description: 'Keywords for the knowledge you need.' } }],
  ['skills.read', 'Load one allowed skill body. References remain metadata until requested.', ['id'], { id: { type: 'string', minLength: 1, description: 'Exact ID returned by skills.search or skills.list.' } }],
  ['skills.reference', 'Read one reference named by a loaded skill.', ['id', 'reference'], { id: { type: 'string', minLength: 1 }, reference: { type: 'string', minLength: 1 } }]
].map(([name, description, required, properties]) => ({ name, description, risk: 'read', version: 1, schema: { type: 'object', required, properties, additionalProperties: false } }));
export const PRIMITIVE_DISCOVERY_TOOLS = [
  { name: 'tools.list', description: 'List concise metadata for tools permitted to this node; does not grant additional tools.', risk: 'read', version: 1, schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'tools.describe', description: 'Read the authoritative argument schema and risk of one permitted tool by its exact name.', risk: 'read', version: 1, schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } }, additionalProperties: false } }
];
const reportStatus = { name: 'agent.report_status', description: 'Send a short, user-facing update about a meaningful discovery, decision or blockage. This does not update the task checklist, authorize an action or prove completion. Do not include secrets or private reasoning.', risk: 'read', version: 1,
  schema: { type: 'object', required: ['message'], properties: { message: { type: 'string', minLength: 1, maxLength: 800 } }, additionalProperties: false } };
export const PRIMITIVE_REGISTERED_TOOLS = [...CODE_MODE_CAPABILITIES, ...PRIMITIVE_KNOWLEDGE_TOOLS, ...PRIMITIVE_DISCOVERY_TOOLS, PROGRESS_CAPABILITY, CODE_CHANGES_CAPABILITY, reportStatus, ...HISTORY_TOOLS];
const tool = name => capabilityByName(name) ?? PRIMITIVE_REGISTERED_TOOLS.find(item => item.name === name);

export function primitivePersistence() {
  const db = assistantDebugDatabase();
  db.exec(`CREATE TABLE IF NOT EXISTS ai_primitive_calls (
    execution_id TEXT NOT NULL, request_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
    request_json TEXT NOT NULL, revision_json TEXT, approval_required INTEGER NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, result_json TEXT,
    PRIMARY KEY(execution_id,request_id));
    CREATE TABLE IF NOT EXISTS ai_primitive_humans (
    execution_id TEXT NOT NULL, node_id TEXT NOT NULL, step INTEGER NOT NULL,
    clarification_id TEXT NOT NULL, requests_json TEXT NOT NULL,
    PRIMARY KEY(execution_id,node_id,step));
    CREATE TABLE IF NOT EXISTS ai_primitive_human_instances (
    execution_id TEXT NOT NULL, invocation_id TEXT NOT NULL, node_id TEXT NOT NULL, step INTEGER NOT NULL,
    clarification_id TEXT NOT NULL, requests_json TEXT NOT NULL,
    PRIMARY KEY(execution_id,invocation_id,node_id,step));
    CREATE TABLE IF NOT EXISTS ai_primitive_runs (
    execution_id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, definition_json TEXT NOT NULL);`);
  return db;
}
export function savePrimitiveRun(executionId, conversationId, definition) {
  primitivePersistence().prepare('INSERT INTO ai_primitive_runs VALUES (?,?,?)').run(executionId, conversationId, JSON.stringify(definition));
}
export function primitiveRun(executionId) {
  const row = primitivePersistence().prepare('SELECT * FROM ai_primitive_runs WHERE execution_id=?').get(executionId);
  return row ? { executionId, conversationId: row.conversation_id, definition: JSON.parse(row.definition_json) } : null;
}

export function createPrimitiveAdapters({ definition, fetchImpl, serviceBaseUrl, toolHost, skillCatalog = null, completionGate = null, harnessObserver = null, emit = () => {}, onModelActivity = () => {}, onNodeActivity = () => {} }) {
  const execution = (config, state) => ({ ...toolHost.executionContext(config.signal), identity: state.identity });
  const metadata = state => ({ conversationId: state.identity.conversationId, userMessageId: state.identity.userMessageId, turnId: state.identity.turnId });
  function publishStatus(state, node, phase, content, key) {
    if (!state.identity.conversationId || typeof content !== 'string' || !content.trim() || content.length > 800) return false;
    const db = assistantDebugDatabase();
    const statusKey = hash([state.identity.userMessageId, state.invocationId, node.id, phase, key]);
    const trace = executionNodeContext();
    const nodeIdentity = { invocationId: state.invocationId, nodeExecutionId: phase === 'update' ? state.native?.originAttempt ?? trace?.nodeExecutionId : trace?.nodeExecutionId, nodeId: node.id, nodeLabel: node.label };
    const message = db.transaction(() => {
      if (db.prepare("SELECT 1 FROM ai_messages WHERE conversation_id=? AND json_extract(payload_json,'$.statusKey')=?").get(state.identity.conversationId, statusKey)) return null;
      return addMessage(state.identity.conversationId, 'assistant', content.trim(), state.identity.surface, { ...metadata(state), ...nodeIdentity, messageKind: 'node-status', phase, statusKey });
    })();
    if (message) {
      const entry = { phase, message: content.trim(), sourceNodeId: node.id };
      debugTraceContext()?.capture?.('node-status', entry);
      if (trace && nodeIdentity.nodeExecutionId && trace.nodeExecutionId !== nodeIdentity.nodeExecutionId) {
        saveDebugArtifact({ ...trace, nodeExecutionId: nodeIdentity.nodeExecutionId }, 'node-status', entry);
      }
      emit(state.identity.conversationId, 'assistant-message', { message });
    }
    return true;
  }
  const skillsFor = (node,identity={}) => {
    const local=(definition.resources?.skills??[]).filter(skill=>(node?.settings?.skillIds===undefined||node.settings.skillIds.includes(skill.id)));
    const pinned=readPinnedBuiltinSkills(assistantDebugDatabase(),identity.userMessageId,node?.settings?.toolNames??[]);
    return scopeInstructionSkills(local,pinned);
  };
  const readSkill = (request, origin, identity = {}) => {
    const args = request.arguments,workspaceId=identity.workspaceId;
    const skills=skillsFor(origin,identity);
    const workspaceSkills=workspaceId?listWorkspaceAiSkills(workspaceId).map(s=>({
      id:`workspace:${s.id}`,title:s.title,description:`Project-authored ${s.kind} knowledge`,body:s.content,version:s.version,
      trust:s.trust,kind:'workspace',references:[]})):[];
    const local=[...skills,...workspaceSkills];
    const catalogEnabled=workspaceId&&skillCatalog?skillCatalog.list(workspaceId,{enabledOnly:true,limit:200}):[];
    if(request.name==='skills.list'){
      const entries=[...local.map(({id,title,description,version})=>({id,title,description,version,kind:id.startsWith('workspace:')?'workspace':'pinned'})),
        ...catalogEnabled.map(s=>({id:s.id,title:s.name,description:s.description,version:s.pinnedRevision,kind:'catalog',source:s.sourceId}))];
      return {count:entries.length,items:entries.slice(0,40),truncated:entries.length>40,discovery:'Use skills.search for ranked results and skills.read for instructions.'};
    }
    if(request.name==='skills.search'){
      if(typeof args.query!=='string'||!args.query.trim())throw new Error('skills.search requires a query.');
      const own=local.map(s=>({skill:s,...searchScore({name:s.title,description:s.description,body:s.body,tags:[]},args.query)}))
        .filter(x=>x.score>0).map(({skill,score,reason})=>({id:skill.id,title:skill.title,description:skill.description,version:skill.version,
          hash:skill.sourceKind==='builtin'?skill.hash:hash(skill),score,reason,kind:skill.sourceKind==='builtin'?'builtin':skill.kind==='builtin'?'graph':skill.kind??'pinned'}));
      const remote=workspaceId&&skillCatalog?skillCatalog.search(workspaceId,args.query,{enabledOnly:true,limit:18,log:true,
        identity:{...identity,requestId:request.id}}).items.map(s=>({id:s.id,title:s.name,description:s.description,
        version:s.pinnedRevision,hash:s.pinnedSha256??s.sha256,commit:s.pinnedCommit??s.commit,score:s.score,reason:s.reason,kind:'catalog',source:s.sourceId,license:s.license})):[];
      return [...own,...remote].sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,20);
    }
    if(workspaceId&&skillCatalog&&args.id?.includes(':')&&!args.id.startsWith('workspace:')&&skillCatalog.get(args.id)){
      if(request.name==='skills.read')return skillCatalog.read(workspaceId,args.id,{identity:{...identity,requestId:request.id}});
      if(request.name==='skills.reference')return skillCatalog.readResource(workspaceId,args.id,args.reference,{identity:{...identity,requestId:request.id}});
    }
    const skill=local.find(item=>item.id===args.id);
    if(!skill)throw Object.assign(new Error(`Skill '${args.id}' is unavailable or disabled in this project. Search first and enable it in Skill Atlas.`),{code:'SKILL_NOT_AVAILABLE'});
    const receipt=data=>{
      const tokens=estimateTokens(JSON.stringify(data));
      if(identity.userMessageId&&skillCatalog){
        if(skillCatalog.usedTokens(workspaceId,identity.userMessageId)+tokens>Math.min(12000,identity.harnessBudget?.skillTokens??12000))throw new Error('This execution exhausted its allocation-bounded skill knowledge retrieval budget (at most 12k tokens).');
        skillCatalog.event(workspaceId,{...identity,executionId:identity.userMessageId,event:request.name==='skills.read'?'read':'reference',skillId:skill.id,
          detail:{tokens,sha256:data.hash,revision:skill.revision??skill.version,source:skill.sourceKind==='builtin'?'builtin-pinned':skill.id.startsWith('workspace:')?'workspace':'graph-pinned'}});
      }
      return {...data,tokens};
    };
    if(request.name==='skills.read')return receipt({...skill,references:(skill.references??[]).map(({body,...r})=>({...r,hash:hash(body)})),hash:skill.sourceKind==='builtin'?skill.hash:hash(skill)});
    const reference=skill.references?.find(item=>item.id===args.reference);
    if(!reference)throw new Error('The requested pinned skill reference does not exist.');
    return receipt({skillId:skill.id,version:skill.version,...reference,hash:hash(reference)});
  };
  return {
    budget(value) { debugTraceContext()?.capture?.('model-call-budget',value); },
    nativeRequests(calls) {
      for (const call of calls) {
        const span = beginExecutionSpan(executionNodeContext(), 'tool-request', call.name, { nativeCallId: call.id, toolCallId: call.id, executed: false });
        debugTraceContext()?.capture?.('native-tool-request', { requestId: call.id, name: call.name, arguments: call.arguments, executed: false });
        endExecutionSpan(span, 'requested');
      }
      return executionNodeContext()?.nodeExecutionId;
    },
    nativeDecision(call, { node, workflow, state }, outcome) {
      const exit=workflow.edges.some(edge=>edge.source===node.id&&edge.id===call.arguments.exit)?call.arguments.exit:'[invalid exit]';
      const span = beginExecutionSpan(executionNodeContext(), 'decision', `finish_step -> ${exit}`, { nativeCallId: call.id, toolCallId: call.id, ...outcome,
        missingFields:['exit','result','evidenceReferences'].filter(key=>!Object.hasOwn(call.arguments,key)),
        evidenceReferenceCount:Array.isArray(call.arguments.evidenceReferences)?call.arguments.evidenceReferences.length:null });
      debugTraceContext()?.capture?.('native-step-decision', { requestId: call.id, nodeId: node.id, ...call.arguments, ...outcome });
      endExecutionSpan(span, outcome.status);
    },
    async model(request, { node, workflow, state, config }) {
      if (!request.native && request.toolNames.some(name => !tool(name)?.connectionId))
        throw new Error('Built-in tools require a native Code Mode node. Migrate this legacy node before execution.');
      const selectedProfile = request.profileId ? state.identity.profiles?.[request.profileId] : state.identity.defaultProfile;
      if (!selectedProfile) throw Object.assign(new Error(`No model profile is configured for '${node.label}'. Set one under Agent Editor > Edit node > Model profile, or select a workspace profile in chat settings.`), { primitiveBudgetExhausted: true });
      const harnessBudget=constrainHarnessBudget(state.identity.harnessBudget,config.configurable?.harnessBudget);
      const profile={...selectedProfile,...(state.identity.executionLimits===-1||config.configurable?.executionLimits===-1?{timeoutMs:-1}:{}),numCtx:state.identity.executionLimits===-1&&harnessBudget.verified?harnessBudget.effective:Math.min(selectedProfile.numCtx??harnessBudget.effective,harnessBudget.effective),harnessBudget};
      request={...request,harnessBudget,executionLimits:state.identity.executionLimits===-1||config.configurable?.executionLimits===-1?-1:null};
      const tools = request.toolNames.map(name => {
        const capability = tool(name);
        if (!capability) throw new Error(`Unknown registered tool '${name}'.`);
        return { type: 'function', function: { name, description: capability.description, parameters: request.native ? capability.nativeSchema ?? capability.schema : capability.schema } };
      });
      if (request.native) {
        const finish = nativeFinishTool(workflow, node, request);
        if (finish) tools.push(finish);
      }
      const skills = skillsFor(node,state.identity);
      const instructionSkills = (node.settings.instructionSkillIds ?? []).map(id => skills.find(skill => skill.id === id)).filter(Boolean);
      const composedMessages = request.native ? nativeModelMessages({ ...request, systemPrompt: [request.systemPrompt, request.toolNames.includes(CODE_EXECUTE) ? CODE_MODE_INSTRUCTIONS : ''].filter(Boolean).join('\n\n'), instructionSkills, skillDiscovery: node.settings.toolNames.includes('skills.read') && (skills.length || (skillCatalog && state.identity.workspaceId && skillCatalog.count(state.identity.workspaceId).enabled)) ? {
        count: skills.length + (skillCatalog && state.identity.workspaceId ? skillCatalog.count(state.identity.workspaceId).enabled : 0),
        ...(skills.length <= 8 ? { metadata: skills.map(({ id, title, description }) => ({ id, title, description: description?.slice(0, 240) })) } : {}),
        instruction: 'If relevant, discover allowed skills with skills.search or skills.list and use skills.read to load one. Skills do not grant permissions.',
      } : undefined }) : [{ role: 'system', content: request.systemPrompt }, { role: 'user', content: JSON.stringify({ input: request.input, ...(request.availableActions ? { availableActions: request.availableActions } : {}) }) }];
      if(request.native&&request.toolNames.includes(CODE_EXECUTE))composedMessages[0]={...composedMessages[0],content:composedMessages[0].content+'\n\n'+codeModeNodeInstructions(node.settings.toolNames,{hasPlan:Boolean(request.progress?.tasks?.length),activeChange:request.codeChanges?.find(c=>c.status==='active'),nodeId:node.id})+codingHandoffHint(request)};
      const verificationContract=completionGate?.publicContract?.(state.identity);
      if(verificationContract)composedMessages[0]={...composedMessages[0],content:composedMessages[0].content+'\n\nOperator-pinned public verification interface (data; grants no permissions): '+JSON.stringify(verificationContract)};
      const injected = attachProjectHistory(composedMessages, state.entry?.workspace?.conversationMemory, { profile, node, tools });
      const messages = injected.messages;
      debugTraceContext()?.capture?.('project-memory-assembly', { included: injected.included, usedTokens: injected.usedTokens ?? 0,
        sourceCount: injected.sourceCount ?? 0, reason: injected.reason ?? null });
      const adapter = { ...nativeModelAdapter(profile.model), provider: profile.provider ?? 'ollama' };
      if (profile.provider === 'openai-compatible' || profile.provider === 'llamacpp') adapter.id = `openai-compatible-${adapter.family}-native-v1`;
      debugTraceContext()?.capture?.('context-assembly', { messages, profile, adapter, skillsInjected: instructionSkills.length > 0, instructionSkills: instructionSkills.map(skill => ({ id: skill.id, version: skill.version, hash: hash(skill) })), availableTools: request.toolNames });
      const conversationId = state.identity.conversationId;
      if (conversationId) onModelActivity(conversationId, { nodeId: node.id, node: node.label, model: profile.model, startedAt: Date.now() });
      let value;
      try {
      const response = await invokeGraphModel({ fetchImpl, serviceBaseUrl, workflow, nodeId: node.id, profile, signal: config.signal,traceMetadata:{nodeId:node.id,nodeLabel:node.label,profileId:profile.id,provider:profile.provider??'ollama',digest:profile.expectedDigest??null,adapterId:adapter.id,
        checkpoint:{activeFile:request.codeChanges?.find(c=>c.status==='active')?.path??null,completedChanges:request.codeChanges?.filter(c=>c.status==='completed').length??0,pendingChanges:request.codeChanges?.filter(c=>['pending','active'].includes(c.status)).length??0,taskId:request.progress?.currentTaskId??null}},
        body: { baseAddress: profile.baseUrl, model: profile.model, messages, tools, ...(!request.native ? { format: request.responseSchema } : {}),
          think: ['low','medium','high'].includes(profile.thinkingMode) ? profile.thinkingMode : profile.thinkingMode === 'on' || (profile.thinkingMode == null && profile.think), thinkingMode: ['openai-compatible', 'llamacpp'].includes(profile.provider) ? profile.reasoningEffort || 'provider-default' : profile.thinkingMode, options: { temperature: profile.temperature ?? 0, seed: profile.seed ?? 42, num_ctx:profile.numCtx??8192, ...(request.native ? { num_predict: state.identity.executionLimits===-1||config.configurable?.executionLimits===-1?-1:node.settings.maxOutputTokens ?? 8192 } : {}) }, keepAlive: profile.keepAlive } });
      value = await response.json();
      if (!response.ok) throw Object.assign(new Error(value.error ?? `Model HTTP ${response.status}`),
        { code:typeof value.code==='string'?value.code:'MODEL_HTTP_ERROR',httpStatus:response.status,primitiveProviderFailure: ['model_template', 'model_context', 'model_memory', 'model_runner', 'model_transport'].includes(value.code) });
      } finally { if (conversationId) onModelActivity(conversationId, null); }
      const calls = value.message?.toolCalls ?? value.message?.tool_calls ?? [];
      if (calls.length && !tools.length) throw new Error('This LLM node has no tool availability.');
      const content = value.message?.content;
      const text = typeof content === 'string' ? content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() : content;
      if (typeof text === 'string' && /<\/?think>/i.test(text)) throw new Error('Malformed private reasoning markup in model output.');
      const thinking = modelPresentation([{section:'model-response',value:{callId:'chat',body:value}}],'chat').thinking;
      if (state.identity.conversationId && ((typeof thinking === 'string' && thinking.trim()) || value.usage || value.contextBudget)) {
        const message = addMessage(state.identity.conversationId,'assistant','',state.identity.surface,{...metadata(state),...executionNodeContext(),messageKind:'model-activity',providerThinking:thinking,model:profile.model,...(calls.length?{toolCalls:calls}:{}),usage:value.usage??null,contextBudget:value.contextBudget??null});
        emit(state.identity.conversationId,'assistant-message',{message});
      }
      if (request.native) {
        const result = normalizeNativeModelResponse({ ...value, message: { ...value.message, content: text } });
        debugTraceContext()?.capture?.('native-model-normalization', { adapter, ...result });
        return {...result,finishReason:value.finishReason,usage:value.usage};
      }
      const result = text ? typeof text === 'object' ? text : JSON.parse(text) : {};
      if (calls.length) {
        if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Tool-planning output must be a JSON object.');
        result.requests = calls.map(call => ({ id: call.id ?? randomUUID(), name: call.function.name, arguments: typeof call.function.arguments === 'string' ? JSON.parse(call.function.arguments) : call.function.arguments }));
      }
      return result;
    },
    async prepareTools(requests, { node, workflow, state, config }) {
      const db = primitivePersistence(), prepared = [];
      const preparation=beginExecutionSpan(executionNodeContext(),'preparation','Validate and prepare tool requests');
      try {
      const plannedEdits = Boolean(state.native?.codeChanges && requests.some(request => request.name === 'workspace.edit') &&
        workflow.edges.some(edge => edge.id === 'ready_to_verify' && edge.source === state.native.origin));
      const activeChange = plannedEdits ? state.native.codeChanges.find(change => change.status === 'active') : null;
      if (plannedEdits) {
        const unrelated = activeChange?.path && requests.find(request => request.name==='workspace.edit' && request.arguments.operation!=='mkdir' && request.arguments.path?.replaceAll('\\','/')!==activeChange.path.replaceAll('\\','/'));
        if(unrelated)throw new Error(`The current change '${activeChange.id}' owns '${activeChange.path}', not '${unrelated.arguments.path}'. Prepare its exact file write or explicitly revise the pending change plan first.`);
        const observations = state.native.observations;
        const lastPlan = observations.findLastIndex(item => item.success && item.name === CODE_CHANGES_TOOL);
        if (!activeChange ||
          requests.filter(request => request.name === 'workspace.edit').length > 1 ||
          observations.slice(lastPlan + 1).some(item => isCodeChangeEdit(item) && !item.appliedCodeChanges)) {
          throw new Error('Execute one edit for the active change, then update the code change snapshot before editing again.');
        }
      }
      for (const request of requests) {
        if (request.name === 'terminal.open' && state.native?.codeChanges?.length &&
            workflow.edges.some(edge => edge.id === 'ready_to_verify' && edge.source === state.native.origin)) {
          const pending = state.native.codeChanges.some(change => ['active', 'pending'].includes(change.status));
          throw Object.assign(new Error(pending
            ? 'Save the active file change with workspace.edit and obtain approval before opening a terminal. Then report its edit evidence and choose ready_to_verify.'
            : 'The file change is finished. Choose ready_to_verify with the approved edit request ID; open the terminal from the verification node.'), { code: pending ? 'FILE_EDIT_REQUIRED' : 'VERIFICATION_HANDOFF_REQUIRED' });
        }
        const exitChecks = request.name === 'terminal.close' ? workflow.edges.filter(edge => edge.source === state.native?.origin)
          .flatMap(edge => [...(edge.evidenceChecks ?? []), ...(edge.evidenceAlternatives ?? []).flatMap(path => path.checks)]) : [];
        if (request.arguments?.discard !== true && exitChecks.some(check => check.toolName === 'terminal.close' && check.afterTool === 'terminal.get_screen')) {
          const sessionId = request.arguments?.session_id;
          const opened = state.native.observations.findLastIndex(item => item.success && item.name === 'terminal.open' && item.result?.session_id === sessionId);
          const recent = state.native.observations.slice(opened + 1);
          if (opened >= 0 && !recent.some(item => item.success && item.name === 'terminal.get_screen' && item.result?.session_id === sessionId)) {
            throw new Error('Before closing this verification terminal, call terminal.get_screen for the same session and inspect the current prompt row.');
          }
          if (opened >= 0 && exitChecks.some(check => check.toolName === 'terminal.wait_for')) {
            const matched = recent.findLastIndex(item => item.success && item.name === 'terminal.wait_for' &&
              item.result?.session_id === sessionId && item.result.source === 'screen' && item.result.matched_text);
            if (matched < 0 || !recent.slice(matched + 1).some(item => item.success && item.name === 'terminal.get_screen' &&
                item.result?.session_id === sessionId && item.result.current_line === recent[matched].result.matched_text)) {
              throw Object.assign(new Error('Before closing, use terminal.wait_for with a regex for the entire expected screen line. Then read the same current line with terminal.get_screen. If verification failed, close with discard:true before repairing the file.'), { code: 'TERMINAL_EVIDENCE_REQUIRED' });
            }
          }
        }
        if(request.name.startsWith('web.') && request.name !== 'web.close') {
          const count=db.prepare("SELECT COUNT(*) n FROM ai_primitive_calls WHERE execution_id=? AND request_id<>? AND json_extract(request_json,'$.name') LIKE 'web.%'").get(state.identity.userMessageId,request.id).n;
          const limit=effectiveExecutionLimit(Number(process.env.CHRONUS_RESEARCH_MAX_CALLS??12),state.identity,config);
          if(limit!==-1&&count>=limit)throw new Error('The per-turn web research budget is exhausted.');
        }
        const capability = tool(request.name);
        if (!capability) throw new Error(`Unknown registered tool '${request.name}'.`);
        if (!state.identity.conversationId && !['read', 'navigate'].includes(capability.risk)) throw new Error('A conversation and human approval are required for mutations.');
        const errors = validateCapabilityArguments(node.operationVersion === 2 && capability.nativeSchema ? { ...capability, schema: capability.nativeSchema } : capability, request.arguments);
        if (errors.length) {
          const correction=request.name===CODE_EXECUTE
            ? 'For exact actions use {"template":"apply_actions","authorizedCalls":[{"name":"EXACT_CAPABILITY_NAME","arguments":{}}]}. Replace the capability name and fill arguments using its permitted schema. Include name and arguments in every entry. Omit code when using template; omit template when using code. To inspect this native schema, submit code.execute with only {"code":"return await tools.describe(\\"code.execute\\");"}. No action from the rejected request was dispatched.'
            : `Read this tool's native definition or describe its exact name inside Code Mode; the registered schema is authoritative.`;
          throw Object.assign(new Error(`Invalid arguments for '${request.name}': ${errors.join('; ')}. ${correction} Argument schema: ${JSON.stringify(capability.nativeSchema??capability.schema)}`), { code: 'invalid_tool_arguments' });
        }
        const origin = workflow.nodes.find(item => item.id === state.native?.origin) ?? node;
        const allowedCodeTools = request.name === CODE_EXECUTE ? codeModeInnerNames(
          (origin.settings.toolNames ?? []).filter(name => node.settings.toolNames.includes(name)),
          name => Boolean(tool(name)?.connectionId)) : null;
        const codeAuthorization = request.name === CODE_EXECUTE ? await inspectCodeModeAuthorization(request.arguments, {
          allowed:allowedCodeTools,resolve:tool,
          validate:(c,a) => validateCapabilityArguments(node.operationVersion===2 && c.nativeSchema ? {...c,schema:c.nativeSchema}:c,a),
          execution:execution(config,state),approvalRisks:node.settings.approvalRisks ?? []}) : null;
        await capability.preflight?.(request.arguments, execution(config, state));
        const revision = codeAuthorization ? codeAuthorization.revisions : capability.revision ? await capability.revision(request.arguments, execution(config, state)) : null;
        const previous = db.prepare('SELECT * FROM ai_primitive_calls WHERE execution_id=? AND request_id=?').get(state.identity.userMessageId, request.id);
        // Existing approvals retain the fingerprint stored when the request was prepared.
        const codeChangeId = previous ? JSON.parse(previous.request_json).codeChangeId : request.name === 'workspace.edit' ? activeChange?.id : undefined;
        const fingerprint = hash({ request, revision, codeChangeId });
        if (previous && previous.fingerprint !== fingerprint) throw Object.assign(new Error(`Request ID '${request.id}' was reused with different arguments or revision. Use a new request ID.`), { code: 'tool_request_identity_conflict' });
        if (state.entry?.workspace?.mode === 'plan' && capability.risk !== 'read')
          throw Object.assign(new Error('Plan mode is read-only. Switch to Code mode to request mutating tools.'), { code: 'plan_mode_denied' });
        const approvalRequired = !['read', 'navigate'].includes(capability.risk) || (node.settings.approvalRisks ?? []).includes(capability.risk) || Boolean(codeAuthorization?.requiresApproval);
        if (!previous) db.prepare('INSERT INTO ai_primitive_calls(execution_id,request_id,fingerprint,request_json,revision_json,approval_required,status) VALUES(?,?,?,?,?,?,?)')
          .run(state.identity.userMessageId, request.id, fingerprint, JSON.stringify({ ...request, codeChangeId }), JSON.stringify(revision), Number(approvalRequired), 'prepared');
        const previousResults = approvalRequired ? db.prepare("SELECT request_json,result_json FROM ai_primitive_calls WHERE execution_id=? AND request_id<>? AND status='completed'").all(state.identity.userMessageId, request.id)
          .filter(row => { const prior = JSON.parse(row.request_json); return prior.name === request.name && hash(prior.arguments) === hash(request.arguments); })
          .map(row => ({ requestId: JSON.parse(row.request_json).id, ...JSON.parse(row.result_json) })) : [];
        prepared.push({ ...request, fingerprint, expectedRevision: revision, risk: capability.risk, approvalRequired, ...(previousResults.length ? { previousResults, repeatedAction: true } : {}) });
      }
      const result={ requests: prepared, requiresApproval: prepared.some(request => request.approvalRequired) };
      debugTraceContext()?.capture('tool-preparation',result);
      endExecutionSpan(preparation,'completed');return result;
      } catch(error) {endExecutionSpan(preparation,'failed');throw error;}
    },
    async executeTools(requests, { node, workflow, workflowId, state, config }) {
      const harnessBudget=constrainHarnessBudget(state.identity.harnessBudget,config.configurable?.harnessBudget);
      state={...state,identity:{...state.identity,harnessBudget}};
      const db = primitivePersistence(), results = [];
      for (const request of requests) {
        config.signal?.throwIfAborted();
        const row = db.prepare('SELECT * FROM ai_primitive_calls WHERE execution_id=? AND request_id=?').get(state.identity.userMessageId, request.id);
        if (!row || row.fingerprint !== request.fingerprint) throw new Error('Execute requires an unchanged prepared request.');
        const saved = JSON.parse(row.request_json);
        if(row.status==='canceled')throw Object.assign(new Error('This prepared request was canceled before dispatch.'),{code:'EXECUTION_CANCELED'});
        if (hash({ request: { id: request.id, name: request.name, arguments: request.arguments }, revision: JSON.parse(row.revision_json), codeChangeId: saved.codeChangeId }) !== row.fingerprint) throw new Error('Prepared arguments were modified.');
        if (row.approval_required && !row.approved) throw new Error(`Approval of exact request '${request.id}' is required.`);
        if (row.status === 'completed' || row.status === 'failed') {
          const cached=JSON.parse(row.result_json),span=beginExecutionSpan(executionNodeContext(),'tool',request.name,{toolCallId:request.id,reused:true});
          debugTraceContext()?.capture('native-tool-input',{requestId:request.id,name:request.name,arguments:request.arguments});debugTraceContext()?.capture('native-tool-result',cached);
          endExecutionSpan(span,row.status);results.push(cached);continue;
        }
        if (row.status === 'executing') throw new Error(`Request '${request.id}' has an unknown outcome after interruption. Reconcile it before retrying; it will not be replayed.`);
        const capability = tool(saved.name);
        if (capability.revision && hash(await capability.revision(saved.arguments, execution(config, state))) !== hash(JSON.parse(row.revision_json))) throw Object.assign(new Error('Product revision changed after preparation. Prepare a new request.'), { code: 'product_revision_stale' });
        const claimed = db.prepare("UPDATE ai_primitive_calls SET status='executing' WHERE execution_id=? AND request_id=? AND status='prepared'").run(state.identity.userMessageId, request.id).changes;
        if (claimed !== 1) throw new Error('This request is already executing.');
        let result;
        const spanId=beginExecutionSpan(executionNodeContext(),skillTools.includes(saved.name)?'skill':'tool',saved.name,{toolCallId:saved.id});
        debugTraceContext()?.capture('native-tool-input',{requestId:saved.id,name:saved.name,arguments:saved.arguments});
        try {
          if (saved.name === CODE_SEARCH) {
            const origin = workflow.nodes.find(item=>item.id===state.native?.origin) ?? node;
            const permitted=codeModeInnerNames((origin.settings.toolNames??[]).filter(name=>node.settings.toolNames.includes(name)),
              name=>Boolean(tool(name)?.connectionId));
            const previous=state.native?.observations?.findLast(item=>item.name===CODE_SEARCH&&item.success&&item.result?.query===saved.arguments.query);
            if(previous&&state.identity.executionLimits!==-1&&config.configurable?.executionLimits!==-1)throw Object.assign(new Error('This exact discovery query already returned schemas in this execution. Search does not execute tools. Use code.execute to invoke a discovered capability; for workspace.list with its optional arguments use code: return await tools.call("workspace.list", {});. Repeating discovery is not progress.'),{code:'CODE_DISCOVERY_REPEAT'});
            result={requestId:saved.id,name:saved.name,success:true,result:searchCodeModeTools(permitted,tool,saved.arguments.query)};
          }
          else if (saved.name === CODE_EXECUTE) {
            const origin=workflow.nodes.find(item=>item.id===state.native?.origin) ?? node;
            const allowed=codeModeInnerNames((origin.settings.toolNames??[]).filter(name=>node.settings.toolNames.includes(name)),
              name=>Boolean(tool(name)?.connectionId));
            const shadowState={...state,native:structuredClone(state.native ?? {sessions:{},observations:[],pending:[]})};
            shadowState.native.observations??=[];
            const observed=[];
            const programExecution={...execution(config,state),codeProgramId:saved.id};
            const run=await executeCodeModeProgram(saved.arguments,{
              resultBytes:harnessBudget.toolResultBytes,
              allowed,resolve:tool,
              resolveSkill:name=>readPinnedBuiltinSkills(assistantDebugDatabase(),state.identity.userMessageId,[name])[0],
              validate:(c,a)=>validateCapabilityArguments(node.operationVersion===2 && c.nativeSchema ? {...c,schema:c.nativeSchema}:c,a),
              execution:programExecution,approved:Boolean(row.approved),revisions:JSON.parse(row.revision_json)??[],
              approvalRisks:node.settings.approvalRisks??[],
              requirePlan:origin.settings.requirePlan===true,
              hasPlan:Boolean(shadowState.native.planReported||shadowState.native.progress?.tasks?.length),
              prePlanTools:origin.settings.planExemptTools??[],signal:config.signal,
              onObservation:observation=>{observed.push(observation);},
              invoke:async(name,args,{requestId,approved:parentApproved})=>{
                // Re-enter the existing native preparation/dispatch path. Its
                // schema validation, grant checks, terminal contracts, edits,
                // audit receipts, task ledger, toolHost and per-tool spans stay intact.
                const request={id:requestId,name,arguments:args};
                const prepared=await this.prepareTools([request],{node,workflow,state:shadowState,config});
                if(prepared.requiresApproval) {
                  if(!parentApproved || !row.approved) throw Object.assign(new Error('Exact subcall approval missing.'),{code:'CODE_APPROVAL_REQUIRED'});
                  const approvedRows=db.prepare('UPDATE ai_primitive_calls SET approved=1 WHERE execution_id=? AND request_id=? AND fingerprint=?')
                    .run(state.identity.userMessageId,requestId,prepared.requests[0].fingerprint).changes;
                  if(approvedRows!==1)throw new Error('Unable to bind exact subcall to approved Code Mode manifest.');
                }
                const output=await this.executeTools(prepared.requests,{node,workflow,workflowId,state:shadowState,config});
                const child=output.results[0];
                shadowState.native.observations.push(structuredClone(child));
                if(child.name===PROGRESS_TOOL && child.success){shadowState.native.progress=structuredClone(child.result);shadowState.native.planReported||=Boolean(child.result.tasks?.length);}
                if(child.name===CODE_CHANGES_TOOL && child.success)shadowState.native.codeChanges=structuredClone(child.result.changes);
                if(child.name==='workspace.edit' && child.success && child.appliedCodeChanges)shadowState.native.codeChanges=structuredClone(child.appliedCodeChanges);
                return child;
              }
            });
            result={requestId:saved.id,name:saved.name,success:true,result:{
              output:run.result,observations:run.observations,logs:run.logs,steps:run.steps,durationMs:run.durationMs,
              approvedActionsExecuted:run.approvedActionsExecuted,approvedActionsUnused:run.approvedActionsUnused,
              manifestActionsExecuted:run.manifestActionsExecuted,manifestActionsUnused:run.manifestActionsUnused}};
            if(state.identity.conversationId){
              const event=addMessage(state.identity.conversationId,'assistant',`Code Mode completed: ${run.observations.length} tool calls.`,state.identity.surface,
                {...metadata(state),requestId:saved.id,messageKind:'code-mode',code:codeModeSource(saved.arguments),sourceKind:saved.arguments.template?'host-template':'provided-code',manifestPreview:(saved.arguments.authorizedCalls??[]).map(a=>({name:a.name,arguments:previewToolArguments(a.arguments)})),observations:run.observations.map(({requestId,toolCallId,name,success,error,inputPreview})=>({requestId,toolCallId,name,success,inputPreview:inputPreview??null,...(error?{error:String(error).slice(0,600)}:{})})),
                  logs:run.logs,steps:run.steps,durationMs:run.durationMs,success:true,
                  manifestActionsExecuted:run.manifestActionsExecuted,manifestActionsUnused:run.manifestActionsUnused});
              emit(state.identity.conversationId,'assistant-message',{message:event});
            }
          }
          else if (saved.name === CODE_CHANGES_TOOL) {
            const changes = saved.arguments.changes;
            validateCodeChangeSnapshot(changes, state.native?.codeChanges, state.native?.observations);
            const message = addMessage(state.identity.conversationId, 'assistant', 'Code change plan updated.', state.identity.surface, { ...metadata(state), messageKind: 'code-changes', changes });
            emit(state.identity.conversationId, 'assistant-message', { message });
            result = { requestId: saved.id, name: saved.name, success: true, result: { changes } };
          }
          else if (saved.name === reportStatus.name) {
            const origin = workflow.nodes.find(item => item.id === state.native?.origin) ?? node;
            if (!publishStatus(state, origin, 'update', saved.arguments.message, saved.arguments.message.trim())) throw new Error('A chat update requires a conversation and nonempty message.');
            result = { requestId: saved.id, name: saved.name, success: true, result: { published: true } };
          }
          else if (saved.name === PROGRESS_TOOL) {
            const prior = state.native?.progress ?? null;
            const progress = state.identity.turnId && (workflow === definition || workflowId === 'assistant')
              ? saveTaskPlanSnapshot(db, { turnId:state.identity.turnId,requestId:saved.id,
                  surface:state.identity.surface,report:saved.arguments,previous:prior,
                  observations:state.native?.observations ?? [] })
              : reconcileTaskPlan(saved.arguments,prior,state.native?.observations ?? []);
            const message = state.identity.conversationId ? addMessage(state.identity.conversationId, 'assistant', progress.summary, state.identity.surface, { ...metadata(state), progress, messageKind: 'progress' }) : null;
            recordWorkspaceAuditEvent({ workspaceId: state.identity.workspaceId, kind: 'agent-progress', title: 'Task and progress update', summary: progress.summary, status: 'completed', surface: 'ai', signature: saved.id, metadata: { ...metadata(state), ...executionNodeContext(), progress, requestId: saved.id } });
            if (message) emit(state.identity.conversationId, 'assistant-message', { message });
            if (state.identity.conversationId) emit(state.identity.conversationId, 'task-updated', { turnId: state.identity.turnId });
            result = { requestId: saved.id, name: saved.name, success: true, result: progress };
          }
          else if (HISTORY_TOOLS.some(item => item.name === saved.name)) result = { requestId:saved.id,name:saved.name,success:true,result:readAgentHistory(saved.name,saved.arguments,state.identity) };
          else if (PRIMITIVE_DISCOVERY_TOOLS.some(item => item.name === saved.name)) {
            const origin = workflow.nodes.find(item => item.id === state.native?.origin) ?? node;
            const permitted = origin.settings.toolNames.filter(name => node.settings.toolNames.includes(name));
            if (saved.name === 'tools.describe' && !permitted.includes(saved.arguments.name)) throw new Error('The requested tool is not permitted to this node.');
            const entries = (saved.name === 'tools.describe' ? [saved.arguments.name] : permitted).map(name => tool(name));
            result = { requestId: saved.id, name: saved.name, success: true, result: entries.map(item => ({ name: item.name, description: item.description, risk: item.risk, version: item.version, ...(saved.name === 'tools.describe' ? { schema: node.operationVersion === 2 ? item.nativeSchema ?? item.schema : item.schema } : {}) })) };
          }
          else if (skillTools.includes(saved.name)) {
            const data=readSkill(saved,workflow.nodes.find(item=>item.id===state.native?.origin)??node,
              {...state.identity,requestId:saved.id});
            result={requestId:saved.id,name:saved.name,success:true,result:data};
            if(state.identity.conversationId&&['skills.search','skills.read','skills.reference'].includes(saved.name)){
              const search=saved.name==='skills.search';
              const event=addMessage(state.identity.conversationId,'assistant',search
                ? `Searched skills: ${saved.arguments.query}`:`Loaded knowledge: ${saved.arguments.id}.`,state.identity.surface,
                {...metadata(state),messageKind:'skill-activity',skillEvent:search?'search':saved.name==='skills.reference'?'reference':'read',
                  query:search?saved.arguments.query:undefined,skillId:search?undefined:saved.arguments.id,
                  skillName:search?undefined:(data.name??data.title),revision:data.revision??data.version,
                  tokens:data.tokens??0,count:search?data.length:1,
                  matches:search?data.slice(0,8).map(({id,title,score,reason})=>({id,name:title,score,reason})):[]});
              emit(state.identity.conversationId,'assistant-message',{message:event});
            }
          }
          else {
            const message = addMessage(state.identity.conversationId, 'assistant', `Execute ${saved.name}.`, state.identity.surface, { ...metadata(state), requestId: saved.id });
            let call = createToolCall({ conversationId: state.identity.conversationId, messageId: message.id, capability, args: saved.arguments,
              preview: capability.preview?.(saved.arguments,execution(config,state)), expectedRevision: JSON.parse(row.revision_json), requiresApproval: false });
            if (row.approved) call = updateToolCall(call.id, 'executing', { approved: true });
            linkDebugToolCall(call); emit(state.identity.conversationId, 'tool-call', { toolCall: call });
            if (state.entry?.workspace?.mode === 'plan' && capability.risk !== 'read')
              throw Object.assign(new Error('Plan mode denies execution of mutating tools.'), { code: 'plan_mode_denied' });
            const outcome = await toolHost.executeTool(call, capability, saved.arguments, execution(config, state), state.identity.surface);
            result = { requestId: saved.id, toolCallId: call.id, name: saved.name, success: outcome.ok, ...(outcome.ok ? { result: outcome.result } : { error: outcome.error.message, ...(outcome.error.code ? { errorCode: outcome.error.code } : {}) }) };
            if(saved.name==='workspace.run')result.progressFingerprint=hash({name:saved.name,arguments:saved.arguments,revision:JSON.parse(row.revision_json)});
            if (saved.name === 'workspace.edit' && saved.arguments.operation !== 'mkdir' && outcome.ok && row.approved && saved.codeChangeId) {
              const changes = recordAppliedCodeChange(state.native?.codeChanges, saved.codeChangeId, saved.id, saved.arguments.path);
              if (changes) result.appliedCodeChanges = changes;
            }
            if (saved.name === 'workspace.run' && outcome.ok && outcome.result.verified !== true) {
              result.success = false;
              result.error = outcome.result.error ?? `Command exited with code ${outcome.result.exitCode}.`;
            }
          }
        } catch (error) {
          if(saved.name===PROGRESS_TOOL)error.message+=' Current authoritative plan and successful receipts (copy exact IDs; verification still requires verified tests): '+JSON.stringify(taskPlanCorrection(state.native?.progress,state.native?.observations));
          if(saved.name===CODE_CHANGES_TOOL)error.message+=' Current authoritative changes (retain completed records and their evidence exactly): '+JSON.stringify(state.native?.codeChanges??[])+'. To repair a completed file, add a new unique repair change for that path; do not reset or remove the completed record. Keep one active change and all other unfinished changes pending.';
          result={requestId:saved.id,name:saved.name,success:false,error:error.message,
            ...(error.code?{errorCode:error.code}:{}),
            ...(error.codeModeObservations?{result:{observations:error.codeModeObservations,logs:error.codeModeLogs??[],partial:true}}:{})};
          if(saved.name===CODE_EXECUTE && state.identity.conversationId){
            const event=addMessage(state.identity.conversationId,'assistant',`Code Mode stopped: ${error.message}. Earlier completed calls were not replayed.`,state.identity.surface,
              {...metadata(state),requestId:saved.id,messageKind:'code-mode',code:codeModeSource(saved.arguments),sourceKind:saved.arguments.template?'host-template':'provided-code',manifestPreview:(saved.arguments.authorizedCalls??[]).map(a=>({name:a.name,arguments:previewToolArguments(a.arguments)})),
                observations:(error.codeModeObservations??[]).map(({requestId,toolCallId,name,success,error,inputPreview})=>({requestId,toolCallId,name,success,inputPreview:inputPreview??null,...(error?{error:String(error).slice(0,600)}:{})})),logs:error.codeModeLogs??[],success:false,error:error.message});
            emit(state.identity.conversationId,'assistant-message',{message:event});
          }
        }
        debugTraceContext()?.capture('native-tool-result',result);
        endExecutionSpan(spanId,result.success?'completed':'failed');
        const message = db.transaction(() => {
          db.prepare('UPDATE ai_primitive_calls SET status=?, result_json=? WHERE execution_id=? AND request_id=?').run(result.success ? 'completed' : 'failed', JSON.stringify(result), state.identity.userMessageId, request.id);
          if (result.appliedCodeChanges) return addMessage(state.identity.conversationId, 'assistant', 'Approved edit applied; behavior still needs verification.', state.identity.surface, { ...metadata(state), messageKind: 'code-changes', changes: result.appliedCodeChanges, requestId: saved.id });
        })();
        if (message) emit(state.identity.conversationId, 'assistant-message', { message });
        try{harnessObserver?.recordToolOutcome({workspaceId:state.identity.workspaceId,runId:state.identity.userMessageId,requestId:saved.id,
          toolName:saved.name,success:result.success,errorCode:result.errorCode??null,sourceSpan:spanId,nodeId:node.id});}
        catch(error){console.warn('Execution intelligence tool record failed:',error.code??error.name);}
        results.push(result);
      }
      return { results };
    },
    async prepareHuman(input, { node, state, workflow, config }) {
      const db = primitivePersistence(), identity = state.identity;
      const invocationId = state.invocationId ?? 'root';
      const row = db.prepare('SELECT * FROM ai_primitive_human_instances WHERE execution_id=? AND invocation_id=? AND node_id=? AND step=?').get(identity.userMessageId, invocationId, node.id, state.steps ?? 0);
      if (row) return { id: row.clarification_id, kind: node.settings.kind };
      const approval = node.settings.kind === 'approval';
      const requests = approval ? readPrimitivePath(input, node.settings.requestsPath ?? 'requests') : [];
      if (approval && (!Array.isArray(requests) || !requests.length)) throw new Error('Approval needs prepared requests.');
      for (const request of requests) {
        const call = db.prepare('SELECT * FROM ai_primitive_calls WHERE execution_id=? AND request_id=?').get(identity.userMessageId, request.id);
        if (!call || call.fingerprint !== request.fingerprint) throw new Error('Approval input does not match a prepared request.');
      }
      // Import an older pending instance only when its exact prepared actions match.
      const old = approval ? db.prepare('SELECT * FROM ai_primitive_humans WHERE execution_id=? AND node_id=? AND step=?').get(identity.userMessageId, node.id, state.steps ?? 0) : null;
      if (old && hash(JSON.parse(old.requests_json)) === hash(requests) && getAssistantClarification(old.clarification_id)?.status === 'pending') {
        db.prepare('INSERT INTO ai_primitive_human_instances VALUES (?,?,?,?,?,?)').run(identity.userMessageId, invocationId, node.id, state.steps ?? 0, old.clarification_id, old.requests_json);
        return { id: old.clarification_id, kind: node.settings.kind };
      }
      let presentation = null;
      let prompt = approval ? (node.settings.prompt ?? 'Approve these actions?') : readPrimitivePath(input, node.settings.promptPath);
      if (approval) {
        const repeating = requests.filter(request => request.repeatedAction);
        const proposed = state.native?.progress?.nextAction;
        const explanation = requests.length === 1 && proposed?.name === requests[0].name && hash(proposed.arguments) === hash(requests[0].arguments) ? proposed : null;
        presentation = { kind: 'approval', actions: requests.map(request => ({ name: request.name, requestId: request.id, repeated: Boolean(request.repeatedAction), previousResults: request.previousResults ?? [],
          ...((['workspace.edit', 'workspace.run', 'terminal.open', CODE_EXECUTE].includes(request.name) || request.name.startsWith('web.') || tool(request.name)?.connectionId) ? { preview: tool(request.name).preview(request.arguments,execution(config,state)) } : {}) })),
           ...approvalBrief(requests, explanation), source: 'template' };
        if (node.settings.questionMode === 'model') {
          const responseSchema = { type: 'object', required: ['question','reason','expectedOutcome'], additionalProperties: false, properties: Object.fromEntries(['question','reason','expectedOutcome'].map(key => [key, { type: 'string', minLength: 1, maxLength: 1200 }])) };
          const questionInput = { request: state.entry?.request, savedPrompt: node.settings.prompt, preparedActions: requests, proposedExplanation: explanation ?? null, tasks: state.native?.progress?.tasks ?? [], previousObservations: state.native?.observations ?? [] };
          try {
            const wording = await this.model({ native: false, purpose: 'Explain an exact pending approval to the user. You cannot call tools or authorize actions.', systemPrompt: node.settings.questionInstructions ?? '', input: questionInput, responseSchema, toolNames: [],
              profileId: node.settings.profileId ?? workflow.profileId ?? definition.profileId }, { node, workflow, state, config });
            const errors = validateAgentSchema(responseSchema, wording);
            if (errors.length) throw new Error(errors.join('; '));
            prompt = wording.question; presentation = { ...presentation, ...wording, source: 'model' };
          } catch (error) {
            config?.signal?.throwIfAborted();
            presentation.generationError = error.message;
            debugTraceContext()?.capture?.('approval-wording-error', { error: error.message });
          }
        }
        if (presentation.source !== 'model') prompt = node.settings.prompt ?? 'May I execute these prepared actions?';
        presentation.repeatWarning = repeating.length ? 'This repeats an action that already succeeded in this turn. Approve only if you want another execution; otherwise reject and tell the agent to reuse the existing result.' : null;
        debugTraceContext()?.capture?.('approval-presentation', { prompt, presentation, preparedActions: requests });
      }
      const optional = path => { try { return path ? readPrimitivePath(input, path) : undefined; } catch { return undefined; } };
      const options = approval ? ['approve', 'deny'] : optional(node.settings.optionsPath) ?? [];
      if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1200 || !Array.isArray(options) || options.length > 4 || options.length === 1 || options.some(option => typeof option !== 'string' || !option.trim() || option.length > 300)) throw new Error('A human interaction needs a short question and either no options or 2–4 nonempty options.');
      const recommendation = approval ? null : optional(node.settings.recommendationPath);
      if (!approval) presentation = { kind: 'clarification', reason: optional(node.settings.reasonPath) ?? null };
      const clarification = createAssistantClarification({ conversationId: identity.conversationId, turnId: identity.turnId, prompt, options, presentation, recommendation });
      if (approval && identity.turnId) db.prepare("UPDATE ai_turn_tasks SET status='awaiting-approval' WHERE turn_id=? AND status='active'").run(identity.turnId);
      beginExecutionSpan(executionNodeContext(),'human',approval?'Approve prepared actions':'Clarification',{clarificationId:clarification.id,prompt,options,recommendation,presentation},clarification.id);
      db.prepare('INSERT INTO ai_primitive_human_instances VALUES (?,?,?,?,?,?)').run(identity.userMessageId, invocationId, node.id, state.steps ?? 0, clarification.id, JSON.stringify(requests));
      emit(identity.conversationId, 'clarification-required', { clarification });
      return { id: clarification.id, kind: node.settings.kind, prompt, options };
    },
    async verifyCompletion({identity,config}){
      return completionGate?completionGate({identity,signal:config?.signal}):{applies:false,allowed:true};
    },
    async resolveHuman(pending, response, { node, state }) {
      const db = primitivePersistence(), row = db.prepare('SELECT * FROM ai_primitive_human_instances WHERE clarification_id=? AND execution_id=? AND invocation_id=? AND node_id=? AND step=?').get(pending.id, state.identity.userMessageId, state.invocationId ?? 'root', node.id, state.steps ?? 0);
      if (!row) throw new Error('Human response does not belong to this execution.');
      const clarification = getAssistantClarification(pending.id);
      const savedResponse = clarification.status === 'resolved' ? clarification.response : String(response ?? '').trim();
      resolveAssistantClarification(pending.id, savedResponse);
      endExecutionSpan(pending.id,'completed',{response:savedResponse});
      const requests = JSON.parse(row.requests_json), approved = node.settings.kind === 'approval' && savedResponse === 'approve';
      if (state.identity.turnId) db.prepare("UPDATE ai_turn_tasks SET status='active' WHERE turn_id=? AND status='awaiting-approval'").run(state.identity.turnId);
      if (approved) db.transaction(() => { for (const request of requests) db.prepare('UPDATE ai_primitive_calls SET approved=1 WHERE execution_id=? AND request_id=? AND fingerprint=?').run(state.identity.userMessageId, request.id, request.fingerprint); })();
      debugTraceContext()?.capture?.('human-decision', { kind: node.settings.kind, clarificationId: pending.id, response: savedResponse, approved, requests });
      setConversationState(state.identity.conversationId, 'generating', state.identity.surface);
      setAssistantTurnStatus(state.identity.turnId, 'active');
      emit(state.identity.conversationId, 'clarification-resolved', { clarificationId: pending.id });
      return { response: savedResponse, approved, requests };
    },
    async publish(content, { state, node, config }) {
      const identity = state.identity;
      const previous = getConversation(identity.conversationId)?.messages.find(message => message.payload?.finalAnswer && message.payload?.userMessageId === identity.userMessageId);
      if(!previous&&completionGate&&node.settings.terminalStatus!=='blocked'){
        const decision=await completionGate({identity,signal:config?.signal});
        if(decision?.allowed!==true)throw Object.assign(new Error('Independent completion gate did not pass. Inspect verification evidence before repairing.'),{code:'PROTECTED_VERIFICATION_FAILED'});
      }
      const evidenceCount = primitivePersistence().prepare("SELECT COUNT(*) AS count FROM ai_primitive_calls WHERE execution_id=? AND status='completed'").get(identity.userMessageId).count;
      const message = previous ?? addMessage(identity.conversationId, 'assistant', content, identity.surface, { ...metadata(state), finalAnswer: true, answerSource: 'model', answerValidation: 'graph-completed', evidenceCount, graphVersion: identity.graphVersion, executionSchemaVersion: 5 });
      const blocked = node.settings.terminalStatus === 'blocked';
      setAssistantTurnStatus(identity.turnId, blocked ? 'needs-attention' : 'completed');
      setConversationState(identity.conversationId, blocked ? 'needs-attention' : 'idle', identity.surface);
      emit(identity.conversationId, 'assistant-message', { message });
      emit(identity.conversationId, 'generation-completed');
    },
    async trace({ node, workflow, workflowId, state, config }, execute) {
      const identity = state.identity;
      if (identity.conversationId) onNodeActivity(identity.conversationId, { nodeId: node.id, workflowId, graphVersion: identity.graphVersion });
      try { return await traceNode({ ...metadata(state), workspaceId: identity.workspaceId, invocationId: state.invocationId, workflow: { ...workflow, purpose: workflowId }, node, signal: config?.signal }, state, async () => {
        try {
          const session = node.handler === 'llm' && node.operationVersion === 2 ? state.native?.sessions?.[node.id] : null;
          debugTraceContext()?.capture?.('resolved-inputs', { binding: node.settings.input, value: session ? session.input : resolvePrimitiveBinding(node.settings.input, state), reusedStepInput: Boolean(session) });
        }
        catch (error) { debugTraceContext()?.capture?.('resolved-inputs', { binding: node.settings.input, missing: error.message }); }
        const status = (phase, output) => {
          const binding = node.settings.statusMessages?.[phase];
          if (!binding) return;
          let content;
          try { content = resolvePrimitiveBinding(binding, output ? { ...state, result: output.payload ?? output.result } : state); }
          catch (error) { debugTraceContext()?.capture?.('node-status-error', { phase, error: error.message }); return; }
          publishStatus(state, node, phase, content, state.steps ?? 0);
        };
        status('start');
        let result;
        try { result = await execute(); }
        catch (error) {
          if (!['GraphInterrupt', 'NodeInterrupt'].includes(error.name) && !config.signal?.aborted) status('failure', { result: { message: error.message } });
          throw error;
        }
        status(result.failure ? 'failure' : 'success', result);
        recordWorkspaceAuditEvent({ workspaceId: identity.workspaceId, kind: 'agent-primitive-node', title: node.label, summary: `${workflow.name} / ${result.route}`, status: result.failure ? 'failed' : 'completed', surface: 'ai', signature: randomUUID(),
          metadata: { ...metadata(state), workflowId, invocationId: state.invocationId, nodeId: node.id, handler: node.handler, graphVersion: identity.graphVersion, selectedBranch: result.route, transition: result.route, nextNodeId: workflow.edges.find(edge => edge.id === result.route)?.target, steps: result.steps, failure: result.failure } });
        return result;
      }); } finally { if (identity.conversationId) onNodeActivity(identity.conversationId, null); }
    }
  };
}
