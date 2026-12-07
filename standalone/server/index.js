import { createHash, timingSafeEqual } from 'node:crypto';
import { statSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createAssistantRuntime } from './assistantGraph.js';
import { ConsiliumToolHost } from './assistantAgent.js';
import { createAssistantRouter } from './routes/assistant.js';
import { createUiAcceptance } from './uiAcceptance.js';
import { createAssistantDesignRouter } from './routes/assistantDesign.js';
import { interruptActiveConversations, provisionLocalCodingAgent, recordWorkspaceAuditEvent, getConversation } from './assistantStore.js';
import { localModelGateway } from './modelGateway.js';
import {randomUUID} from 'node:crypto';
import {inferenceArtifact} from './inferenceArtifact.js';
import {runtimeSourceManifest,toolContractManifest} from './runtimeSourceManifest.js';
import {createRecoveryService} from './recoveryService.js';
import {createProtectedVerificationService} from './protectedVerificationService.js';
import {digestJson} from './deterministicHarness.js';
import {formatCodeModeSource} from './codeModeFormatter.js';
import {createHarnessPhaseController} from './harnessPhaseController.js';
import { ASSISTANT_CAPABILITIES, mcpConnections, refreshMcpConnection, saveMcpConnection } from './assistantCapabilities.js';
import { exportAgentPackage, importAgentPackage } from './agentPackage.js';
import { encodeAgentZip, decodeAgentZip, PACKAGE_LIMIT } from './agentZip.js';
import { createMultiRootWorkspace } from './multiRootWorkspace.js';
import {observeLlamaBudget} from './observedLlamaBudget.js';
import { protectProjectToolCapabilities } from './projectGrantGuard.js';
import { createWindowsCodeTools } from './windowsCodeTools.js';
import { createWindowsTerminalObserveTools } from './windowsTerminalObserve.js';
import { createWindowsUiSuite } from './windowsUiMcp.js';
import { createInteractiveWindowsBrowser } from './windowsInteractiveBrowser.js';
import { createWindowsToolsRouter } from './windowsToolsRouter.js';
import { createConversationMemory } from './conversationMemory.js';
import { createMemoryRouter } from './memoryRouter.js';
import { createMemoryCapabilities } from './memoryCapabilities.js';
import { createAgentExperienceStore, createExperienceCapabilities } from './agentExperienceStore.js';
import { createAgentExperienceRouter } from './agentExperienceRouter.js';
import { createSkillCatalogStore } from './skillCatalogStore.js';
import { createSkillCatalogGitHub } from './skillCatalogGitHub.js';
import { createSkillCatalogRouter } from './skillCatalogRouter.js';
import { createBuiltinSkillStore } from './builtinToolSkills.js';
import { createBuiltinToolSkillsRouter } from './builtinToolSkillsRouter.js';
import { PRIMITIVE_REGISTERED_TOOLS,primitiveRun } from './primitiveAgentAdapters.js';
import { createRuntimeHarness, createIntentClassifier } from './harnessRuntimeIntegration.js';
import { modelConnectionForProfile } from './assistantStore.js';
import { createGraphEvolutionService } from './graphEvolutionService.js';
import { createGraphEvolutionRouter } from './graphEvolutionRouter.js';
import { activeAssistantWorkflow, saveAssistantWorkflowDraft } from './assistantStore.js';
import { validatePrimitiveAgent } from '../shared/primitiveAgentModel.js';
import { assistantDebugDatabase } from './assistantStore.js';
import { createProjectStore, createProjectRouter,rehydrateProjectGrants } from './workspaceProjects.js';
import { createSkillsRouter } from './agentSkills.js';
import { saveWorkspaceAiSkill } from './assistantStore.js';
import { createLlamaServerManager, createLlamaRouter } from './llamaServerManager.js';
import { researchCapabilities, researchMcp } from './researchMcp.js';
import { createWindowsTerminal, windowsTerminalDrivers } from './windowsTerminal.js';
import { inferenceDefaults, INKLING_MODEL, INKLING_ENDPOINT } from './inferenceConfig.js';

/** One application instance per process. Constructor injection supports declared
 * deterministic transports; no HTTP/environment option can install a transport. */
export async function startStandaloneService({modelGateway=localModelGateway,budgetResolver=observeLlamaBudget,artifactResolver=inferenceArtifact,recoveryRuntimeRevision=null,compatibilityDecisions=[],workspaceOptions={}}={}){
process.env.LANGVISION_AGENT_EXECUTION_LIMITS??='-1';
const root = fileURLToPath(new URL('..', import.meta.url));
const dataDir = path.resolve(process.env.LANGVISION_DATA_DIR ?? path.join(root, 'data'));
// Ensure the data directory exists for the SQLite workspace database.
mkdirSync(dataDir, { recursive: true });
const dist = path.join(root, 'dist');
if (!statSync(path.join(dist, 'index.html'), { throwIfNoEntry: false })?.isFile()) {
  console.error('xp-evolution UI is not built. Run npm run setup from the repository root, or npm ci and npm run build from standalone/.');
  process.exit(1);
}
const port = Number(process.env.PORT ?? 8780);
const host = process.env.LANGVISION_BIND ?? '127.0.0.1';
const password = process.env.LANGVISION_OPERATOR_PASSWORD;
const externalOrigin = process.env.LANGVISION_PUBLIC_ORIGIN;
const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host);
if ((!loopback || externalOrigin) && (!password || password.length < 24 || !externalOrigin ||
    new URL(externalOrigin).protocol !== 'https:' || new URL(externalOrigin).origin !== externalOrigin)) {
  throw new Error('Remote access requires an HTTPS public origin and a private operator password of at least 24 characters.');
}
process.env.CHRONOSQL_WORKSPACE_DB = process.env.LANGVISION_DB ?? path.join(dataDir, 'langvision.sqlite');
process.env.CHRONOSQL_AI_DEBUG_CAPTURE = process.env.LANGVISION_DEBUG_CAPTURE ?? 'off';
// Must initialize after CHRONOSQL_WORKSPACE_DB is selected, so memory shares
// the authoritative agent SQLite database and its project boundaries.
const conversationMemory = createConversationMemory({ db: assistantDebugDatabase() });
const memoryCapabilities = createMemoryCapabilities(conversationMemory);
const agentExperiences = createAgentExperienceStore({ db: assistantDebugDatabase() });
const experienceCapabilities = createExperienceCapabilities(agentExperiences);
const skillCatalog = createSkillCatalogStore(assistantDebugDatabase());
const skillGithub = createSkillCatalogGitHub({store:skillCatalog});
// Never self-publish or activate a graph. An isolated evaluator must be
// explicitly installed before a shadow candidate can pass promotion gates.
const evolution = createGraphEvolutionService({ db: assistantDebugDatabase(),
  loadBase: activeAssistantWorkflow, validate: validatePrimitiveAgent,
  saveDraft: saveAssistantWorkflowDraft });
const app = express();
app.disable('x-powered-by');
const hash = value => createHash('sha256').update(value).digest();
const verify = password ? hash('Basic ' + Buffer.from('operator:' + password).toString('base64')) : null;
const hosts = new Set(['127.0.0.1:' + port, 'localhost:' + port, '[::1]:' + port, ...(externalOrigin ? [new URL(externalOrigin).host] : [])]);
app.use((req, res, next) => {
  const origin = req.get('origin');
  const requestHost = req.get('host') ?? '';
  if (!hosts.has(requestHost) || (origin && origin !== externalOrigin && origin !== 'http://' + requestHost)) return res.sendStatus(403);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (req.get('sec-fetch-site') === 'cross-site' || !(req.is('application/json') ||
        (req.method === 'POST' && req.path === '/api/agent-packages' && req.is('application/zip'))))) return res.sendStatus(403);
  if (verify && !timingSafeEqual(hash(req.get('authorization') ?? ''), verify)) return res.set('WWW-Authenticate', 'Basic realm="xp-evolution", charset="UTF-8"').sendStatus(401);
  res.set('X-Content-Type-Options', 'nosniff');
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});
// Parse JSON bodies for standard agent package imports and other API calls.
app.use(express.json({ limit: '4mb', strict: true }));
const serviceBaseUrl = 'http://langvision.local';
const contextBroker = {};
// Imported graphs/profiles cannot change the deployment's inference provider.
const fetchImpl = async (resource, options = {}) => {
  if (new URL(resource).pathname.startsWith('/api/ai/')) {
    const input = JSON.parse(options.body ?? '{}');
    if (input.connection?.provider !== 'llamacpp' || input.model && input.model !== INKLING_MODEL ||
        (input.connection?.baseUrl ?? input.baseAddress) !== INKLING_ENDPOINT)
      return Response.json({ error: 'xp-evolution uses local llama.cpp and Inkling-2-Mini only.' }, { status: 422 });
  }
  return modelGateway(resource, options, {managedModel:llamaManager.status().config});
};
const projects = createProjectStore({ filename: path.join(dataDir, 'projects.json') });
const coding = createMultiRootWorkspace({...workspaceOptions,protectedRoots:[dataDir,path.join(root,'data'),...(workspaceOptions.protectedRoots??[])],onLeaseEvent:event=>{
  if(event.reason==='invalid-root'&&projects.list().some(project=>project.id===event.workspaceId&&project.folders.some(folder=>folder.id===event.folderId)))projects.authorizeFolder(event.workspaceId,event.folderId,null);
  recordWorkspaceAuditEvent({workspaceId:event.workspaceId,kind:'folder-lease',title:'Folder access '+event.reason,
  summary:event.error??event.reason,status:event.reason==='granted'?'completed':'revoked',surface:'ai',signature:randomUUID(),metadata:{folderId:event.folderId,reason:event.reason,duration:event.duration,expiresAt:event.expiresAt}});
}});
const llamaManager = createLlamaServerManager();
if (process.env.LANGVISION_LLAMA_AUTOSTART === '1')await llamaManager.start(inferenceDefaults).catch(error=>console.warn('llama.cpp autostart unavailable:',error.message));
const terminalDrivers = process.platform === 'win32' && loopback && !externalOrigin
  ? await windowsTerminalDrivers().catch(error => { console.warn('Windows terminal unavailable:', error.message); return null; }) : null;
const terminal = terminalDrivers ? createWindowsTerminal({
  ...((process.env.LANGVISION_AGENT_EXECUTION_LIMITS??'-1')==='-1'?{idleMs:-1}:{}),
  drivers: async () => terminalDrivers,
  authorize: (workspaceId,folderId) => coding.terminalGrant(workspaceId,folderId),
  onLifecycle: (identity, event) => recordWorkspaceAuditEvent({
    workspaceId: identity.workspaceId, kind: 'agent-terminal-session', title: 'Windows terminal', summary: event.reason ?? event.shell,
    status: event.state, surface: identity.surface, signature: `${event.session_id}:${event.state}`,
    metadata: { ...event, conversationId: identity.conversationId, userMessageId: identity.userMessageId },
  }),
}) : null;
const research = loopback && !externalOrigin ? researchCapabilities(process.env.LANGVISION_SEARCH_URL, { browser: process.env.LANGVISION_WEB_BROWSER === '1' }) : [];
if(loopback&&!externalOrigin)rehydrateProjectGrants(projects,coding,{terminalAvailable:Boolean(terminal)});
const windowsOnly = process.platform === 'win32' && loopback && !externalOrigin;
const codeTools = windowsOnly ? createWindowsCodeTools({ workspace: coding }) : [];
const terminalObserve = windowsOnly && terminal ? createWindowsTerminalObserveTools(terminal) : [];
const desktopUi = createWindowsUiSuite({ enabled: windowsOnly && process.env.LANGVISION_WINDOWS_UI_ENABLED === '1', exe: process.env.LANGVISION_FLAUI_MCP_EXE,
  captureDir: path.join(dataDir, 'windows-captures') });
const browserUi = createInteractiveWindowsBrowser({ enabled: windowsOnly && process.env.LANGVISION_BROWSER_INTERACTIVE === '1',
  captureDir: path.join(dataDir, 'browser-captures') });
const priorResearchShutdown = research.shutdown?.bind(research), priorResearchCleanup = research.cleanupTurn?.bind(research);
research.shutdown = async () => Promise.allSettled([priorResearchShutdown?.(), desktopUi.shutdown(), browserUi.shutdown()]);
research.cleanupTurn = async id => Promise.allSettled([priorResearchCleanup?.(id), browserUi.cleanupTurn(id)]);
if (loopback && !externalOrigin) {
  ASSISTANT_CAPABILITIES.push(...coding.tools, ...research, ...(terminal?.tools ?? []), ...codeTools, ...terminalObserve, ...desktopUi.tools, ...browserUi.tools, ...memoryCapabilities, ...experienceCapabilities);
  provisionLocalCodingAgent(process.env, { terminal: Boolean(terminal) });
}
coding.bindTools([...(terminal?.tools ?? []), ...codeTools, ...terminalObserve, ...desktopUi.tools, ...browserUi.tools]);
protectProjectToolCapabilities([...coding.tools, ...(terminal?.tools ?? []), ...codeTools, ...terminalObserve, ...desktopUi.tools, ...browserUi.tools], (args,context) => coding.authorization(args,context));
const toolHost = new ConsiliumToolHost({ contextBroker, fetchImpl, serviceBaseUrl });
const harnessPhases=createHarnessPhaseController({db:assistantDebugDatabase(),onStop:(workspaceId,{reason}={})=>{harnessObserver.cancelWorkspace(workspaceId);if(reason!=='purge')evolution.setEnabled(workspaceId,false);}});
const harnessObserver=createRuntimeHarness({db:assistantDebugDatabase(),validate:validatePrimitiveAgent,fetchImpl,serviceBaseUrl,connectionForProfile:modelConnectionForProfile,evolution,canLearn:workspaceId=>harnessPhases.learnerAllowed(workspaceId)});
const intentClassifier=createIntentClassifier({fetchImpl,serviceBaseUrl,connectionForProfile:modelConnectionForProfile});
const sourceManifest=await runtimeSourceManifest();
const recovery=createRecoveryService({db:assistantDebugDatabase(),directory:path.join(dataDir,'recovery'),coding,resolveDefinition:id=>primitiveRun(id)?.definition,conversationForId:getConversation,runtimeRevision:recoveryRuntimeRevision??sourceManifest.sha256,compatibilityDecisions,inferenceProvenance:modelGateway===localModelGateway?'local-llamacpp':'declared-fixture',resolveVerification:(identity,roots)=>verification.checkpointEvidence(identity,roots),toolContractRevision:createHash('sha256').update(JSON.stringify(toolContractManifest([...ASSISTANT_CAPABILITIES,...PRIMITIVE_REGISTERED_TOOLS]))).digest('hex')});
const verification=createProtectedVerificationService({db:assistantDebugDatabase(),coding,conversationForId:getConversation,
  isRunning:id=>agent.turnControllers.has(id),onReport:receipt=>recordWorkspaceAuditEvent({workspaceId:receipt.identity.workspaceId,
   kind:'agent-protected-verification',title:'Protected completion verification',summary:receipt.allowed?'Required protected checks passed.':'Required protected checks did not pass.',
   status:receipt.allowed?'completed':'failed',surface:'ai',signature:receipt.id,metadata:receipt})});
const agent = createAssistantRuntime({ toolHost, contextBroker, fetchImpl, serviceBaseUrl, mode: 'langgraph', terminal, research, memory: conversationMemory, evolution, skillCatalog,harnessObserver,intentClassifier,resolveBudget:budgetResolver,resolveArtifact:artifactResolver,sourceManifest,
 recovery,completionGate:verification.completionGate,resolveWorkspaceManifest:workspaceId=>{
  const snapshot=coding.manifestSnapshot(workspaceId);
  return {...snapshot,roots:snapshot.roots.map(({files,...root})=>({...root,files:files.map(file=>({path:file.path,sha256:createHash('sha256').update(file.contents).digest('hex')}))}))};
 } });
interruptActiveConversations();
for (const connection of mcpConnections().filter(item => item.enabled)) {
  try { await refreshMcpConnection(connection.id); } catch { console.warn('Unavailable MCP connection:', connection.id); }
}
const wrap = fn => async (req, res) => {
  try { await fn(req, res); } catch (error) { res.status(error.status ?? 422).json({ error: error.message }); }
};
app.get('/api/ready', (_req, res) => res.json({ ready: true }));
app.get('/api/runtime/status',(_req,res)=>res.json({ready:true,executionLimits:agent.executionLimits,running:agent.turnControllers.size,
  active:[...agent.turnControllers.keys()].slice(0,100).map(conversationId=>({conversationId,workspaceId:assistantDebugDatabase().prepare('SELECT workspace_id FROM ai_conversations WHERE conversation_id=?').get(conversationId)?.workspace_id??null,nodeId:agent.activeNode(conversationId)?.nodeId??null})),truncated:agent.turnControllers.size>100}));
app.post('/api/code-mode/format',wrap(async(req,res)=>res.json(formatCodeModeSource(req.body?.source))));
if (loopback && !externalOrigin) {
  const codingStatus = workspaceId => ({ ...coding.status(workspaceId), terminalAvailable: Boolean(terminal) });
  const phaseProject=id=>{if(id!=='default')projects.get(id);return id;};
  app.get('/api/evolution/phase',wrap(async(req,res)=>{const workspaceId=phaseProject(req.query.workspaceId);res.json({phase:harnessPhases.get(workspaceId),audit:harnessPhases.audit(workspaceId),learnerAllowed:harnessPhases.learnerAllowed(workspaceId),advancementAvailable:false});}));
  app.post('/api/evolution/phase',wrap(async(req,res)=>res.json({phase:harnessPhases.transitionOperator(phaseProject(req.body?.workspaceId),req.body)})));
  app.post('/api/verification/plans',wrap(async(req,res)=>res.json(verification.register(req.body))));
  app.get('/api/verification/conversations/:id',wrap(async(req,res)=>{
   const conversation=getConversation(req.params.id);
   if(!conversation||conversation.workspaceId!==req.query.workspaceId)return res.sendStatus(404);
   const identity={conversationId:conversation.id,workspaceId:conversation.workspaceId};
   res.json({plan:verification.plan(identity),reports:verification.reports(identity)});
  }));
  app.get('/api/coding-workspace', (req, res) => res.json(codingStatus(req.query.workspaceId)));
  app.get('/api/coding-workspace/tools', (_req, res) => res.json([...coding.tools, ...research, ...(terminal?.tools ?? [])].map(({ name, description, risk, schema }) => ({ name, description, risk, schema }))));
  app.put('/api/coding-workspace', wrap(async (req, res) => { coding.grant(req.body.path, req.body.write, Boolean(terminal) && req.body.terminal === true, 'default',undefined,{duration:req.body.duration}); res.json(codingStatus('default')); }));
  app.post('/api/coding-workspace/revoke', (_req, res) => { coding.revokeProject('default','explicit-revoke'); res.json(codingStatus('default')); });
  app.use('/api/projects', createProjectRouter({ store: projects, coding, terminalAvailable: Boolean(terminal), memory: conversationMemory, onDelete: id => {
    for(const conversationId of agent.turnControllers.keys())if(getConversation(conversationId)?.workspaceId===id)agent.cancel(conversationId);
    evolution.deleteWorkspace(id);agentExperiences.purge(id);skillCatalog.purge(id);verification.purge(id);harnessPhases.purge(id);harnessObserver.purge(id);void recovery.purge(id).catch(error=>console.warn('Recovery purge needs reconciliation:',error.code??error.name));
  } }));
  app.use('/api/projects', createSkillsRouter({ store: projects, saveWorkspaceSkill: saveWorkspaceAiSkill }));
  app.use('/api/llama', createLlamaRouter({ manager: llamaManager, isBusy: () => agent.turnControllers.size > 0 }));
  app.use('/api/windows-tools', createWindowsToolsRouter({ ui: desktopUi, browser: browserUi, terminal,
    grant: workspaceId => coding.status(workspaceId), audit: recordWorkspaceAuditEvent }));
  if (process.env.LANGVISION_SEARCH_URL) app.post('/mcp/research', wrap(researchMcp(process.env.LANGVISION_SEARCH_URL)));
}
app.get('/api/mcp-connections', (_req, res) => res.json(mcpConnections()));
app.put('/api/mcp-connections', wrap(async (req, res) => res.json(saveMcpConnection(req.body))));
app.post('/api/mcp-connections/:id/discover', wrap(async (req, res) => res.json(await refreshMcpConnection(req.params.id))));
app.get('/api/agent-packages/:id', wrap(async (req, res) => {
  const value = exportAgentPackage(req.params.id);
  if (req.query.format === 'json') return res.attachment('agent.langvision.json').json(value);
  res.attachment('agent.langvision.zip').send(await encodeAgentZip(value));
}));
app.post('/api/agent-packages', express.raw({ type: 'application/zip', limit: PACKAGE_LIMIT, inflate: false }), wrap(async (req, res) => {
  const value = req.is('application/zip') ? await decodeAgentZip(req.body) : req.body;
  res.status(201).json(importAgentPackage(value));
}));
if(loopback&&!externalOrigin)app.use('/api/assistant',recovery.router());
app.use('/api/assistant', createAssistantRouter({ agent, fetchImpl, serviceBaseUrl, memory: conversationMemory }));
if (loopback && !externalOrigin) app.use('/api/acceptance', createUiAcceptance({db:assistantDebugDatabase(),agent,verification,recovery}).router);
if (loopback && !externalOrigin) app.use('/api/memory', createMemoryRouter({ memory: conversationMemory, projects, agent }));
if (loopback && !externalOrigin) {
  app.use('/api/evolution', createGraphEvolutionRouter({ evolution,canEnable:workspaceId=>!harnessPhases.get(workspaceId).killed }));
  app.use('/api/experiences', createAgentExperienceRouter({ experiences: agentExperiences }));
  app.use('/api/skill-catalog', createSkillCatalogRouter({catalog:skillCatalog,github:skillGithub,experiences:agentExperiences}));
  const builtins=createBuiltinSkillStore(assistantDebugDatabase(),()=>[...ASSISTANT_CAPABILITIES,...PRIMITIVE_REGISTERED_TOOLS]);
  app.use('/api/builtin-tool-skills',createBuiltinToolSkillsRouter(builtins));
  app.get('/api/evolution/learner-candidates',wrap(async(req,res)=>{
    const workspaceId=String(req.query.workspaceId??'');if(workspaceId!=='default')projects.get(workspaceId);
    res.json({candidates:harnessObserver.candidates.list(workspaceId)});
  }));
  app.get('/api/evolution/evidence',wrap(async(req,res)=>{
    const workspaceId=String(req.query.workspaceId??'');if(workspaceId!=='default')projects.get(workspaceId);
    const filters=Object.fromEntries(['kind','runId','caseId','graphHash','nodeId','toolName','author','reviewer','failureSignature','from','to'].filter(key=>req.query[key]!==undefined).map(key=>[key,req.query[key]]));
    if(req.query.cursor!==undefined)filters.cursor=Number(req.query.cursor);if(req.query.limit!==undefined)filters.limit=Number(req.query.limit);
    res.json(harnessObserver.ledger.queryPage(workspaceId,filters));
  }));
}
app.use('/api/assistant', createAssistantDesignRouter({ agent, contextBroker, fetchImpl, serviceBaseUrl }));
app.use(express.static(dist));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  res.status(error.status ?? 500).json({ error: error.status && error.status < 500 ? error.message : 'xp-evolution request failed.' });
});
const server=app.listen(port, host, () => console.log('xp-evolution listening on ' + host + ':' + port)).on('error', error => {
  console.error('xp-evolution could not bind its local port:', error.code);
  llamaManager.stop();
  process.exitCode = 1;
});
async function close(){
 for(const conversationId of agent.turnControllers.keys())agent.cancel(conversationId,{reasonCode:'SERVICE_RESTART',message:'Service restart interrupted this execution. Recovery checkpoints remain available.'});
 await Promise.allSettled([terminal?.shutdown(),research.shutdown?.(),Promise.resolve(llamaManager.stop())]);
 await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{const deadline=setTimeout(()=>process.exit(1),12000).unref();void close().finally(()=>{clearTimeout(deadline);process.exit(0);});});
await new Promise((resolve,reject)=>{if(server.listening)resolve();else{server.once('listening',resolve);server.once('error',reject);}});
if(port===0){const boundPort=server.address().port;for(const name of ['127.0.0.1','localhost','[::1]'])hosts.add(name+':'+boundPort);}
return {app,server,agent,recovery,projects,coding,sourceManifest,close};
}
if(process.argv[1]&&path.resolve(process.argv[1]).toLowerCase()===fileURLToPath(import.meta.url).toLowerCase())await startStandaloneService();
