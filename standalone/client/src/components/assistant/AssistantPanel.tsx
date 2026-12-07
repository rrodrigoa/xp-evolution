import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Bot, Check, Circle, CircleAlert, Cpu, Link2, Maximize2, Minimize2, Send, Settings2, Square, X, Trash2 } from "lucide-react";
import { canClearAssistantConversation,canCancelAssistantConversation } from '../../../../shared/assistantHistoryPolicy.js';
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ActivityIndicator } from "../ActivityIndicator";
import { cachedSelectionStatus } from '../../../../shared/assistantModelPresets.js';
import { useAssistantStore } from "../../stores/assistantStore";
import { assistantApi, type AssistantSurface } from "./assistantApi";
import { ConnectionValueField } from '../ConnectionValueField.jsx';
import { applyAssistantClientAction, assistantConversationItems, assistantGpuStatus, assistantPanelPresentation, assistantTaskPlan } from "./assistantUiModel.js";
import { createAssistantScrollFollower } from './assistantScroll.js';
import { mergeHistoryWindow } from '../../../../shared/chatPresentation.js';
import { ExecutionActivity, ReviewApproval } from './ExecutionActivity.jsx';
import { RecoveryCanvas } from './RecoveryCanvas.jsx';
import { TaskOverview } from './TaskTimeline.jsx';
import { ConversationMemoryBadge } from './ProjectMemoryPanel.jsx';
import { ConversationChanges } from './FileChanges.jsx';
import ModelUsage from './ModelUsage.jsx';

type Props = {
  workspaceId: string;
  surface: AssistantSurface;
  context: Record<string, unknown>;
  allowProfileAdmin?: boolean;
  compact?: boolean;
  surfaceLabel?: string;
  onClose?: () => void;
  onEditAgent?: () => void;
  onToggleExpanded?: () => void;
  expanded?: boolean;
};

function AssistantMarkdown({ children }: { children: string }) {
  return (
    <div className="assistant-markdown" data-testid="assistant-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: ({ alt }) => <span>{alt || 'Image omitted'}</span>,
          a: ({ children: linkChildren, ...props }) => (
            <a {...props} target="_blank" rel="noreferrer noopener">{linkChildren}</a>
          )
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

export function ProfileSettings({ workspaceId, initiallyOpen = false }: { workspaceId: string; initiallyOpen?: boolean }) {
  const profiles = useAssistantStore(state => state.profiles);
  const activeProfile = useAssistantStore(state => state.activeProfile);
  const saveProfile = useAssistantStore(state => state.saveProfile);
  const testProfile = useAssistantStore(state => state.testProfile);
  const deleteProfile = useAssistantStore(state => state.deleteProfile);
  const selectProfile = useAssistantStore(state => state.selectProfile);
  const workspaceContext = useAssistantStore(state => state.workspaceContext);
  const saveWorkspaceContext = useAssistantStore(state => state.saveWorkspaceContext);
  const deleteWorkspaceContext = useAssistantStore(state => state.deleteWorkspaceContext);
  const workspaceSkills = useAssistantStore(state => state.workspaceSkills);
  const saveWorkspaceSkill = useAssistantStore(state => state.saveWorkspaceSkill);
  const deleteWorkspaceSkill = useAssistantStore(state => state.deleteWorkspaceSkill);
  const [draft, setDraft] = useState({
    id: undefined as string | undefined,
    provider: 'llamacpp', baseUrlSource: 'value', baseUrlEnvironmentVariable: '',
    authMode: 'none', apiKey: '', apiKeySource: 'value', apiKeyEnvironmentVariable: '',
    tokenLimitParameter: 'max_tokens', sendSampling: true, reasoningEffort: '',
    timeoutMs: null as number | null, maxConcurrency: 1,
    displayName: "",
    baseUrl: "http://127.0.0.1:18781/v1",
    model: "",
    numCtx: 16384,
    temperature: 0,
    seed: 42,
    think: false,
    thinkingMode: "off",
    keepAlive: "30m",
    expectedDigest: ""
  });
  const [contextDraft, setContextDraft] = useState({ title: "Workspace domain context", content: "" });
  const [skillDraft, setSkillDraft] = useState({ title: "", kind: "domain", content: "" });
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [open, setOpen] = useState(initiallyOpen);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [cancelVersion,setCancelVersion]=useState(0);
  const [modelInfo,setModelInfo]=useState<{capabilities:string[];thinking:{values:(string|boolean)[];default?:string|boolean}|null}|null>(null);
  const [settingsError, setSettingsError] = useState("");
  function editProfile(activeProfile: any) {
    if (!activeProfile) return;
    setConfirmDelete(false);
    setDraft({ id: activeProfile.id, displayName: activeProfile.displayName,
      provider: activeProfile.provider ?? 'ollama', baseUrlSource: activeProfile.baseUrlSource ?? 'value', baseUrlEnvironmentVariable: activeProfile.baseUrlEnvironmentVariable ?? '',
      authMode: activeProfile.authMode ?? 'none', apiKey: '', apiKeySource: activeProfile.apiKeySource ?? 'value', apiKeyEnvironmentVariable: activeProfile.apiKeyEnvironmentVariable ?? '',
      tokenLimitParameter: activeProfile.tokenLimitParameter ?? 'max_tokens', sendSampling: activeProfile.sendSampling ?? true, reasoningEffort: activeProfile.reasoningEffort ?? '',
      timeoutMs: activeProfile.timeoutMs, maxConcurrency: activeProfile.maxConcurrency ?? 1,
      baseUrl: activeProfile.baseUrl, model: activeProfile.model, numCtx: activeProfile.numCtx ?? 16384,
      temperature: activeProfile.temperature ?? 0, seed: activeProfile.seed ?? 42,
      think: activeProfile.think ?? false, thinkingMode: activeProfile.thinkingMode ?? (activeProfile.think ? 'on' : 'off'),
      keepAlive: activeProfile.keepAlive ?? '30m', expectedDigest: activeProfile.expectedDigest ?? '' });
  }
  useEffect(() => { if (!draft.id) editProfile(activeProfile); }, [activeProfile?.id]);
  useEffect(() => { editProfile(profiles.find(profile => profile.id === draft.id) ?? activeProfile); }, [cancelVersion]);
  const [models, setModels] = useState<{ name: string; digest?: string;size?:number }[]>([]);
  const [modelsLoaded,setModelsLoaded]=useState(false);
  const [modelSearch,setModelSearch]=useState('');
  useEffect(()=>{let canceled=false;setModelInfo(null);if(draft.provider==='ollama')assistantApi.inspectModel(draft.baseUrl,draft.model).then(value=>{if(!canceled)setModelInfo(value);}).catch(()=>{if(!canceled)setModelInfo(null);});return()=>{canceled=true;};},[draft.baseUrl,draft.model,draft.provider,cancelVersion]);
  const thinkingModes=modelInfo?.thinking?.values?.map(value=>value===true?'on':value===false?'off':String(value))??['off','on','low','medium','high'];
  const thinkingInvalid=Boolean(modelInfo?.thinking&&!thinkingModes.includes(draft.thinkingMode));
  const discoveryGeneration = useRef(0);
  useEffect(() => { discoveryGeneration.current++; setModels([]);setModelsLoaded(false); }, [draft.baseUrl,draft.provider,draft.authMode,draft.apiKey,draft.apiKeySource,draft.apiKeyEnvironmentVariable,draft.baseUrlSource,draft.baseUrlEnvironmentVariable]);
  useEffect(() => () => { discoveryGeneration.current++; }, []);
  useEffect(() => {
    if (!open || draft.provider !== 'ollama' || !draft.baseUrl) return;
    const generation = ++discoveryGeneration.current;
    const timer = setTimeout(() => {
      assistantApi.discoverModels(draft.baseUrl, draft).then(result => {
        if (generation === discoveryGeneration.current) { setModels(result.models); setModelsLoaded(true); }
      }).catch(error => { if (generation === discoveryGeneration.current) setSettingsError(error instanceof Error ? error.message : 'Model discovery failed.'); });
    }, 250);
    return () => { clearTimeout(timer); discoveryGeneration.current++; };
  }, [open, draft.id, draft.baseUrl, draft.provider, cancelVersion]);
  const selectedProfile = profiles.find(profile => profile.id === draft.id);
  function selectModel(model: string) {
    const installed = models.find(item => item.name === model);
    setDraft(current => ({ ...current, model, expectedDigest: installed?.digest ?? "" }));
  }
  async function settingsAction(work: () => Promise<unknown>) {
    if (settingsBusy) return;
    setSettingsBusy(true); setSettingsError("");
    try { await work(); } catch (error) { setSettingsError(error instanceof Error ? error.message : "Settings could not be saved."); }
    finally { setSettingsBusy(false); }
  }
  useEffect(() => {
    setContextDraft({
      title: workspaceContext?.title ?? "Workspace domain context",
      content: workspaceContext?.content ?? ""
    });
  }, [workspaceContext?.contentHash, workspaceId]);
  const gpu = assistantGpuStatus(activeProfile);
  const cacheStatus=cachedSelectionStatus(draft.model,draft.expectedDigest,models,modelsLoaded);
  return (
    <details className="assistant-profile-settings" data-testid="assistant-profile-settings" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><Settings2 size={14} /> Agent model connection</summary>
      {profiles.length ? (
        <label>Saved connection
          <select value={draft.id ?? ""} disabled={settingsBusy} onChange={event => { setSettingsError(''); editProfile(profiles.find(profile => profile.id === event.target.value)); }}>
            <option value="" disabled>New connection</option>
            {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.displayName} / {profile.model}</option>)}
          </select>
        </label>
      ) : null}
      <fieldset className="creatio-settings-category"><legend>Connection</legend><div className="assistant-profile-grid">
        <label>Name<input data-testid="assistant-profile-name" readOnly={draft.id === 'langvision-default-plan'} value={draft.displayName} onChange={event => setDraft({ ...draft, displayName: event.target.value })} /></label>
        <label>Provider<select data-testid="assistant-profile-provider" value={draft.provider} onChange={event=>setDraft(current=>({...current,provider:event.target.value,baseUrlSource:'value',baseUrl:event.target.value==='llamacpp'?'http://127.0.0.1:18781/v1':event.target.value==='openai-compatible'?'http://127.0.0.1:11434/v1/':'http://127.0.0.1:11434',expectedDigest:'',authMode:'none',apiKey:''}))}><option value="llamacpp">llama.cpp (managed/local)</option></select></label>
        {draft.provider==='ollama'?<label>Endpoint<input data-testid="assistant-profile-endpoint" value={draft.baseUrl} onChange={event => setDraft({ ...draft, baseUrl: event.target.value })} /></label>:<ConnectionValueField config={draft} name="baseUrl" label="API base URL" testId="assistant-profile-endpoint" onChange={patch=>setDraft(current=>({...current,...patch}))} />}
        {['openai-compatible','llamacpp'].includes(draft.provider)&&<>
          <label>Authentication<select data-testid="assistant-profile-auth" value={draft.authMode} onChange={event=>setDraft(current=>({...current,authMode:event.target.value,apiKey:''}))}><option value="none">None (local endpoint)</option><option value="bearer">API key (Bearer)</option><option value="api-key">API key (api-key header)</option></select></label>
          {draft.authMode !== 'none' && <ConnectionValueField config={draft} name="apiKey" label="API key" testId="assistant-profile-api-key" secret
            onChange={patch => setDraft(current => ({ ...current, ...patch }))}
            onReveal={async () => {
              if (!draft.id) return true;
              try {
                const result = await assistantApi.revealCredential(draft.id);
                setDraft(current => ({ ...current, apiKey: result.value }));
                return true;
              } catch (error) {
                setSettingsError(error instanceof Error ? error.message : 'Credential unavailable.');
                return false;
              }
            }} />}
          {activeProfile?.credentialReference&&draft.id===activeProfile.id&&draft.authMode!=='none'&&draft.apiKeySource==='value'&&<small>Saved key is retained if left blank. Enter a value to replace it.</small>}
        </>}
      </div></fieldset>
      <fieldset className="creatio-settings-category"><legend>Model and generation</legend><div className="assistant-profile-grid">
        {['openai-compatible','llamacpp'].includes(draft.provider)&&<>
          <label>Model / deployment<input data-testid="assistant-profile-model-name" value={draft.model} onChange={event=>setDraft(current=>({...current,model:event.target.value}))}/></label>
          <label>Output token parameter<select data-testid="assistant-profile-token-parameter" value={draft.tokenLimitParameter} onChange={event=>setDraft(current=>({...current,tokenLimitParameter:event.target.value}))}><option value="max_tokens">max_tokens</option><option value="max_completion_tokens">max_completion_tokens</option></select></label>
          <label>Reasoning effort<select data-testid="assistant-profile-reasoning" value={draft.reasoningEffort} onChange={event=>setDraft(current=>({...current,reasoningEffort:event.target.value}))}><option value="">Provider default (omit parameter)</option>{['none','low','medium','high'].map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="model-sampling-toggle"><input type="checkbox" checked={draft.sendSampling} onChange={event=>setDraft(current=>({...current,sendSampling:event.target.checked}))}/> Send temperature and seed</label>
        </>}
        <label>{draft.provider==='ollama'?'Find cached model':'Find available model'}<input type="search" aria-label="Find cached model" value={modelSearch} onChange={event=>setModelSearch(event.target.value)}/></label>
        <label>{draft.provider==='ollama'?'Cached model':'Available models'}<select data-testid="assistant-profile-model" value={draft.model} onChange={event=>selectModel(event.target.value)}><option value={draft.model}>{draft.model || 'Select a model'}</option>{models.filter(model=>model.name!==draft.model&&model.name.toLowerCase().includes(modelSearch.toLowerCase())).map(model=><option key={model.name} value={model.name}>{model.name}{model.size?` / ${(model.size/1024**3).toFixed(1)} GiB`:''}</option>)}</select></label>
        <label>Request timeout (seconds; -1 unlimited)<input type="number" min={-1} max={7200} placeholder="Use server default" value={draft.timeoutMs == null ? '' : draft.timeoutMs===-1?-1:draft.timeoutMs / 1000} onChange={event=>setDraft(current=>({...current,timeoutMs:event.target.value === '' ? null : Number(event.target.value)===-1?-1:Number(event.target.value)*1000}))}/></label>
        {draft.provider==='ollama'&&<label>Thinking<select data-testid="assistant-profile-thinking" value={draft.thinkingMode} onChange={event => setDraft({ ...draft, thinkingMode: event.target.value, think: event.target.value !== "off" })}>{thinkingInvalid&&<option value={draft.thinkingMode}>{draft.thinkingMode} / unsupported by this model</option>}{thinkingModes.map(mode => <option key={mode} value={mode}>{mode}</option>)}</select></label>}
      </div>
      </fieldset>
      <p>Changes apply to future executions. llama.cpp model memory and context are set in Local models before the server launches.</p>
      <p className="subtle-copy">{modelInfo?`Capabilities: ${modelInfo.capabilities.join(', ')||'not reported'}. ${modelInfo.thinking?'Thinking controls reported by Ollama.':'Thinking support is unknown; test this model before use.'}`:'Model capabilities unavailable; refresh models and test the connection.'}{modelInfo&&!modelInfo.capabilities.includes('tools')?' Native tool support is not confirmed.':''}</p>
      {thinkingInvalid&&<p role="status">Select a supported thinking mode before saving. This model may not permit thinking to be disabled.</p>}
      {draft.provider==='ollama'&&<><p className="subtle-copy">Pinned digest: <code>{draft.expectedDigest||'Not selected from cache'}</code></p>
      {cacheStatus.missing&&<p role="status">This model is no longer cached at this endpoint. Choose an installed model; no download will be attempted.</p>}
      {cacheStatus.digestChanged&&<p role="status">The cached tag now points to a different digest. <button type="button" onClick={()=>setDraft(current=>({...current,expectedDigest:cacheStatus.digest!}))}>Use refreshed digest</button></p>}
      </>}
      {['openai-compatible','llamacpp'].includes(draft.provider)&&<p className="subtle-copy">Use the API base URL including /v1/ or /openai/v1/. In Docker, localhost is the container; use host.docker.internal for a local llama-server running on the host. Model discovery may be unavailable: enter the deployment name directly. Context is a client budget, not a remote allocation. Reasoning controls depend on the server.</p>}
      <div className="assistant-profile-actions">
        <button type="button" className="ghost-button" data-testid="assistant-profile-new" disabled={settingsBusy} onClick={() => { setConfirmDelete(false); setSettingsError(''); setModelSearch(''); setDraft(current => ({ ...current, id: undefined, displayName: '', model: '', apiKey: '', expectedDigest: '', thinkingMode: 'off', think: false })); }}>New connection</button>
        <button type="button" className="ghost-button" data-testid="assistant-profile-discover" disabled={settingsBusy} onClick={() => void settingsAction(async () => {
          const generation = ++discoveryGeneration.current;
          const result = await assistantApi.discoverModels(draft.baseUrl,draft);
          if (generation === discoveryGeneration.current) {setModels(result.models);setModelsLoaded(true);}
        })}>Refresh models</button>
        <button type="button" className="ghost-button" data-testid="assistant-profile-save" disabled={settingsBusy||!draft.displayName.trim()||!draft.model.trim()||(draft.provider==='ollama'&&(thinkingInvalid||cacheStatus.missing||cacheStatus.digestChanged))} onClick={() => void settingsAction(async()=>{const saved=await saveProfile({...draft,expectedUpdatedAt:selectedProfile?.updatedAt});editProfile(saved);})}>Save connection</button>
        <button type="button" className="ghost-button" disabled={settingsBusy} onClick={()=>{setDraft(current=>({...current,apiKey:''}));setCancelVersion(value=>value+1);setSettingsError('');}}>Cancel changes</button>
        {selectedProfile && <button type="button" className="ghost-button" disabled={settingsBusy} onClick={() => void settingsAction(() => testProfile(selectedProfile.id))}>Test connection</button>}
        {selectedProfile && selectedProfile.id !== activeProfile?.id && <button type="button" className="ghost-button" disabled={settingsBusy} onClick={() => void settingsAction(() => selectProfile(selectedProfile.id))}>Use as workspace profile</button>}
        {selectedProfile && selectedProfile.id !== 'langvision-default-plan' && <button type="button" className="ghost-button" onClick={() => setConfirmDelete(true)}>Delete connection</button>}
      </div>
      {confirmDelete && selectedProfile && <div role="group" aria-label="Confirm connection deletion"><p>Delete {selectedProfile.displayName}?</p><button onClick={() => setConfirmDelete(false)}>Keep connection</button><button disabled={settingsBusy} onClick={() => void settingsAction(async () => {
        await deleteProfile(selectedProfile.id); editProfile(profiles.find(profile => profile.id === 'langvision-default-plan'));
      })}>Confirm delete</button></div>}
      {activeProfile?.capability ? (
        <div className="assistant-profile-capability" data-testid="assistant-profile-capability"
          data-gpu-residency={activeProfile.capability.gpuResidency ?? 0}
          data-context-length={activeProfile.capability.contextLength ?? 0}
          data-acceptance-ready={activeProfile.capability.acceptanceReady ? "1" : "0"}>
          <Cpu size={13} /> {activeProfile.provider==='openai-compatible'?(activeProfile.capability.toolCapable?'Connected / native tools verified':'Connected / tool support not verified'):`${gpu.loaded ? 'Loaded' : 'Installed'} / ${gpu.label}`}
        </div>
      ) : null}
      <details className="assistant-workspace-context" data-testid="assistant-workspace-context">
        <summary>Workspace notes</summary>
        <p>Optional terminology and schema notes. After saving, select this guide in a node's Additional context section. Notes cannot add tools, bypass approvals, or change security policy.</p>
        <label>Title<input data-testid="assistant-context-title" maxLength={120} value={contextDraft.title}
          onChange={event => setContextDraft({ ...contextDraft, title: event.target.value })} /></label>
        <label>Markdown guidance<textarea data-testid="assistant-context-content" maxLength={20_000} rows={7} value={contextDraft.content}
          placeholder="Describe domain terms, stream meanings, units, and analytical conventions for this workspace."
          onChange={event => setContextDraft({ ...contextDraft, content: event.target.value })} /></label>
        <div className="assistant-profile-actions">
          <button type="button" className="ghost-button" data-testid="assistant-context-save"
            disabled={settingsBusy || !contextDraft.content.trim()} onClick={() => void settingsAction(() => saveWorkspaceContext(contextDraft))}>Save context</button>
          {workspaceContext ? <button type="button" className="ghost-button" data-testid="assistant-context-clear"
            disabled={settingsBusy} onClick={() => void settingsAction(() => deleteWorkspaceContext())}>Clear</button> : null}
        </div>
      </details>
      <details className="assistant-workspace-context" data-testid="assistant-workspace-skills">
        <summary>Additional context guides</summary>
        <p>Optional Markdown guides for your terminology, business rules, or preferred workflows. These give the agent information, not permissions. Attach a saved guide in a node's Additional context section.</p>
        <label>Title<input data-testid="assistant-skill-title" maxLength={120} value={skillDraft.title}
          onChange={event => setSkillDraft({ ...skillDraft, title: event.target.value })} /></label>
        <label>Kind<select data-testid="assistant-skill-kind" value={skillDraft.kind}
          onChange={event => setSkillDraft({ ...skillDraft, kind: event.target.value })}>
          <option value="domain">Domain</option><option value="terminology">Terminology</option>
          <option value="workflow">Workflow</option><option value="preference">Preference</option>
        </select></label>
        <label>Markdown guide<textarea data-testid="assistant-skill-content" maxLength={20_000} rows={5} value={skillDraft.content}
          onChange={event => setSkillDraft({ ...skillDraft, content: event.target.value })} /></label>
        <button type="button" className="ghost-button" data-testid="assistant-skill-save"
          disabled={settingsBusy || !skillDraft.title.trim() || !skillDraft.content.trim()}
          onClick={() => void settingsAction(async () => { await saveWorkspaceSkill(skillDraft); setSkillDraft({ title: "", kind: "domain", content: "" }); })}>Add guide</button>
        {workspaceSkills.length ? <ul className="assistant-skill-list">
          {workspaceSkills.filter(skill => !String(skill.id).startsWith("legacy:")).map(skill => (
            <li key={skill.id} data-testid="assistant-skill-item" data-skill-id={skill.id} data-skill-version={skill.version}>
              <div><strong>{skill.title}</strong><span>{skill.kind} / v{skill.version}</span></div>
              <button type="button" className="ghost-button" disabled={settingsBusy} onClick={() => void settingsAction(() => deleteWorkspaceSkill(skill.id))}>Remove</button>
            </li>
          ))}
        </ul> : null}
      </details>
      {settingsBusy && <ActivityIndicator label="Updating settings" />}
      {settingsError && <p role="alert" data-testid="assistant-settings-error">{settingsError}</p>}
    </details>
  );
}

function ExecutionSupervision({workspaceId,conversationId}:{workspaceId:string,conversationId?:string}){
 const [policy,setPolicy]=useState<number|null|undefined>(),[progress,setProgress]=useState<any>(null);
 useEffect(()=>{let active=true;setProgress(null);const update=async()=>{try{const runtime=await fetch('/api/runtime/status').then(response=>response.json());if(active)setPolicy(runtime.executionLimits);if(conversationId){const response=await fetch(`/api/assistant/conversations/${encodeURIComponent(conversationId)}/progress?workspaceId=${encodeURIComponent(workspaceId)}`);if(response.ok&&active)setProgress(await response.json());}}catch{/* Connection state is displayed by the existing service controls. */}};void update();const timer=setInterval(()=>void update(),15000);return()=>{active=false;clearInterval(timer);};},[workspaceId,conversationId]);
 return <><span title="Operator execution policy; grants and protected verification remain required">Execution limits: {policy===-1?'disabled (-1)':policy===null?'saved':'checking'}</span>{progress?.executionId&&<span role={progress.reviewRecommended?'status':undefined} title={`Observed outcomes from the latest ${progress.windowResults??0} tool results; this is not completion evidence`}>{progress.reviewRecommended?'Review repeated observations':progress.status} · {progress.successfulWrites??0} writes · {progress.passingTestRuns??0} test runs (recent)</span>}</>;
}

export function AssistantPanel({
  workspaceId,
  surface,
  context,
  allowProfileAdmin = false,
  compact = false,
  surfaceLabel,
  onClose,
  onEditAgent, onToggleExpanded, expanded
}: Props) {
  const initialize = useAssistantStore(state => state.initialize);
  const conversation = useAssistantStore(state => state.conversation);
  const activeProfile = useAssistantStore(state => state.activeProfile);
  const loading = useAssistantStore(state => state.loading);
  const error = useAssistantStore(state => state.error);
  const send = useAssistantStore(state => state.send);
  const cancel = useAssistantStore(state => state.cancel);
  const clarify = useAssistantStore(state => state.clarify);
  const refresh = useAssistantStore(state => state.refresh);
  const clearConversation = useAssistantStore(state => state.clearConversation);
  const [confirmClear,setConfirmClear]=useState(false);
  const [checkpointView,setCheckpointView]=useState(false);
  useEffect(()=>setCheckpointView(false),[workspaceId,conversation?.id]);
  const [input, setInput] = useState("");
  useEffect(()=>{
    const draft=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail.workspaceId===workspaceId&&detail.conversationId===conversation?.id)setInput(detail.prompt);};
    window.addEventListener('xp-evolution:composer-draft',draft);
    return()=>window.removeEventListener('xp-evolution:composer-draft',draft);
  },[workspaceId,conversation?.id]);
  // Run-level shadow mode is always off by default. Project-level consent is
  // an independent requirement enforced again by the server.
  const [evolutionMode,setEvolutionMode] = useState<'off'|'shadow'>('off');
  const [evolutionAvailable,setEvolutionAvailable] = useState(false);
  useEffect(() => {
    setEvolutionMode('off');let canceled=false;
    fetch('/api/evolution/settings?workspaceId='+encodeURIComponent(workspaceId))
      .then(response=>response.ok?response.json():{enabled:false})
      .then(value=>{if(!canceled)setEvolutionAvailable(Boolean(value.enabled));})
      .catch(()=>{if(!canceled)setEvolutionAvailable(false)});
    return ()=>{canceled=true};
  },[workspaceId]);
  const reviewComposerRef = useRef<HTMLTextAreaElement>(null);
  const addRevisionRequest = (reference: string) => {
    // Reviewing a diff only edits the draft, NEVER sends or approves an action.
    setInput(current => [current.trim(), reference].filter(Boolean).join('\n\n'));
    reviewComposerRef.current?.focus();
  };
  const [detail, setDetail] = useState<'summary' | 'normal' | 'verbose'>(() => {
    try { const value = localStorage.getItem('langvision:activity-detail'); return value === 'summary' || value === 'verbose' ? value : 'normal'; }
    catch { return 'normal'; }
  });
  const changeDetail = (next: 'summary' | 'normal' | 'verbose') => {
    setDetail(next); try { localStorage.setItem('langvision:activity-detail', next); } catch {}
  };
  const [modelActivity, setModelActivity] = useState<{ node: string; model: string; startedAt: number } | null>(null);
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!modelActivity) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [modelActivity]);
  const messagesRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const scrollFollower = useRef(createAssistantScrollFollower());
  const [detached,setDetached] = useState(false);
  const [frozen,setFrozen] = useState<any[]|null>(null);
  const [hasOlder,setHasOlder] = useState(true);
  const [hasNewer,setHasNewer] = useState(true);
  const [historyError,setHistoryError] = useState('');
  const historyBusy = useRef(false);
  const historyAbort = useRef<AbortController|null>(null);
  const historyEpoch = useRef(0);
  const anchor = useRef<{id:string|null;offset:number;top:number}|null>(null);
  const persisted=(messages:any[])=>messages.filter(m=>Number.isSafeInteger(m.sequence));
  function detachChat(){scrollFollower.current.detach();setDetached(true);setFrozen(current=>current??persisted(conversation?.messages??[]));}
  useLayoutEffect(()=>{
    historyAbort.current?.abort();historyAbort.current=null;
    historyEpoch.current++;historyBusy.current=false;anchor.current=null;setFrozen(null);setHasOlder(true);setHasNewer(true);setHistoryError('');setDetached(false);
  },[workspaceId,conversation?.id]);
  const allMessages=frozen??conversation?.messages??[];
  async function loadPage(direction:'older'|'newer'){
    const cursor=direction==='older'?allMessages[0]?.sequence:allMessages.at(-1)?.sequence;
    if(!conversation?.id||historyBusy.current||!Number.isSafeInteger(cursor)||cursor<1||(direction==='older'&&(!hasOlder||cursor===1))||(direction==='newer'&&!hasNewer))return;
    detachChat();const epoch=historyEpoch.current;historyBusy.current=true;setHistoryError('');
    const controller=new AbortController();historyAbort.current=controller;
    try{
      const url=`/api/assistant/conversations/${encodeURIComponent(conversation.id)}/history?workspaceId=${encodeURIComponent(workspaceId)}&${direction==='older'?'before':'after'}=${cursor}&limit=60`;
      const response=await fetch(url,{signal:controller.signal});if(!response.ok)throw new Error('Unable to load conversation history.');const page=await response.json();if(epoch!==historyEpoch.current)return;
      const el=messagesRef.current;if(el){const bounds=el.getBoundingClientRect();const item=Array.from(el.querySelectorAll<HTMLElement>('[data-memory-message-id]')).find(e=>e.getBoundingClientRect().bottom>=bounds.top);anchor.current={id:item?.dataset.memoryMessageId??null,offset:item?item.getBoundingClientRect().top-bounds.top:0,top:el.scrollTop};}
      const merged=mergeHistoryWindow(persisted(allMessages),page.messages,{direction,limit:240});
      setFrozen(merged.messages);if(direction==='older'){setHasOlder(page.hasMore===true);if(merged.evictedNewer)setHasNewer(true);}else{setHasNewer(page.hasMore===true);if(merged.evictedOlder)setHasOlder(true);}
    }catch(error){if(epoch===historyEpoch.current&&!controller.signal.aborted)setHistoryError(error instanceof Error?error.message:String(error));}
    finally{if(historyAbort.current===controller)historyAbort.current=null;if(epoch===historyEpoch.current)historyBusy.current=false;}
  }
  useLayoutEffect(()=>{const el=messagesRef.current,prior=anchor.current;if(el&&prior){const item=prior.id?el.querySelector<HTMLElement>(`[data-memory-message-id="${CSS.escape(prior.id)}"]`):null;el.scrollTop=item?el.scrollTop+item.getBoundingClientRect().top-el.getBoundingClientRect().top-prior.offset:prior.top;anchor.current=null;}},[frozen]);
  useEffect(()=>{if(frozen&&(conversation?.messages?.at(-1)?.sequence??0)>(frozen.at(-1)?.sequence??0))setHasNewer(true);},[conversation?.messages,frozen]);
  useEffect(()=>()=>historyAbort.current?.abort(),[]);
  function jumpLatest(){historyAbort.current?.abort();historyAbort.current=null;historyEpoch.current++;historyBusy.current=false;anchor.current=null;setFrozen(null);setHasOlder(true);setHasNewer(true);setHistoryError('');setDetached(false);scrollFollower.current.reset();scrollFollower.current.follow(messagesRef.current);}
  async function locateCheckpoint(checkpoint:any){
    setCheckpointView(false);if(useAssistantStore.getState().conversation?.id!==checkpoint.conversationId)await useAssistantStore.getState().openConversation(checkpoint.conversationId);
    historyAbort.current?.abort();const controller=new AbortController();historyAbort.current=controller;const epoch=++historyEpoch.current;historyBusy.current=true;
    try{const response=await fetch(`/api/assistant/conversations/${encodeURIComponent(checkpoint.conversationId)}/history?workspaceId=${encodeURIComponent(workspaceId)}&around=${encodeURIComponent(checkpoint.messageId)}&limit=60`,{signal:controller.signal});if(!response.ok)throw new Error('The original chat card is unavailable; its immutable checkpoint remains inspectable.');const page=await response.json();if(epoch!==historyEpoch.current||useAssistantStore.getState().conversation?.id!==checkpoint.conversationId)return;setFrozen(page.messages);setHasOlder(page.hasOlder);setHasNewer(page.hasNewer);setDetached(true);setHistoryError('');requestAnimationFrame(()=>requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent('langvision:focus-memory-message',{detail:{messageId:checkpoint.messageId}}))));}
    catch(error){if(!controller.signal.aborted)setHistoryError(error instanceof Error?error.message:String(error));}finally{if(historyAbort.current===controller)historyAbort.current=null;if(epoch===historyEpoch.current)historyBusy.current=false;}
  }
  useEffect(() => {
    const focus = event => {
      const id = event.detail?.messageId;
      if (!id || typeof CSS === 'undefined') return;
      messagesContentRef.current?.querySelector(`[data-memory-message-id="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior:'smooth', block:'center' });
    };
    window.addEventListener('langvision:focus-memory-message', focus);
    return () => window.removeEventListener('langvision:focus-memory-message', focus);
  }, []);
  const presentation = assistantPanelPresentation(activeProfile, conversation, loading);
  const canCancel=canCancelAssistantConversation(conversation,loading);

  useEffect(() => { void initialize(workspaceId, surface); }, [initialize, surface, workspaceId]);
  useEffect(()=>{setInput('');setConfirmClear(false);},[workspaceId,conversation?.id]);
  useEffect(() => {
    const id = conversation?.id;
    if (!id) return undefined;
    const events = new EventSource(`/api/assistant/conversations/${id}/events`);
    events.addEventListener('model-activity', event => setModelActivity(JSON.parse((event as MessageEvent).data).activity ?? null));
    const update = () => void refresh().catch(() => {});
    events.addEventListener('open', update);
    ["assistant-message", "tool-call", "tool-completed", "tool-failed", "approval-required", "clarification-required", "clarification-resolved", "task-plan-created", "task-updated", "task-needs-attention", "answer-synthesis-started", "generation-completed", "generation-failed", "generation-interrupted",'runtime-state'].forEach(name => events.addEventListener(name, update));
    events.addEventListener("client-action", event => {
      const action = JSON.parse((event as MessageEvent).data).action;
      const debugBridge = (window as any).__chronoscope_debug;
      applyAssistantClientAction(action, debugBridge);
    });
    return () => { events.close(); setModelActivity(null); };
  }, [conversation?.id, refresh]);

  const conversationItems = useMemo(() => assistantConversationItems(conversation ? {...conversation,messages:allMessages} : conversation), [conversation,allMessages]);
  const taskPlan = useMemo(() => assistantTaskPlan(conversation), [conversation]);
  useLayoutEffect(() => { scrollFollower.current.reset(); }, [conversation?.id]);
  useLayoutEffect(() => {
    scrollFollower.current.follow(messagesRef.current);
    const frame = window.requestAnimationFrame(() => scrollFollower.current.follow(messagesRef.current));
    return () => window.cancelAnimationFrame(frame);
  }, [conversationItems, loading, conversation?.clarification?.id]);
  useEffect(() => {
    const element = messagesRef.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => scrollFollower.current.follow(element));
    });
    observer.observe(element);
    if (messagesContentRef.current) observer.observe(messagesContentRef.current);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, []);
  const submit = async () => {
    const value = input;
    setInput("");
    await send(value, { ...context, evolutionMode: evolutionAvailable ? evolutionMode : 'off' });
  };
  const visibleSurface = surfaceLabel ?? surface;
  const openHistoria = (actionId?: string, executionId?: string, attemptId?: string) => window.dispatchEvent(new CustomEvent("chronosql:open-historia", { detail: { actionId, executionId, attemptId } }));

  return (
    <section className={`assistant-panel${compact ? " is-compact" : ""}`} data-testid={`assistant-panel-${surface}`}
      data-surface={surface} data-conversation-id={conversation?.id ?? ""} data-state={presentation.state}
      data-pending-approval-count={presentation.pendingCount} data-has-conversation={presentation.hasConversation ? "1" : "0"}
      data-active-profile-id={activeProfile?.id ?? ""} data-active-model={activeProfile?.model ?? ""}>
      <header>
        <div><Bot size={17} /><strong>xp-evolution Agent</strong><span>{visibleSurface}</span></div>
        <label className="lv-chat-view-setting" title="Choose how much tool activity appears in this chat">Activity <select aria-label="Chat activity detail" value={detail} onChange={event => changeDetail(event.target.value as any)}><option value="summary">Summary</option><option value="normal">Normal</option><option value="verbose">Verbose</option></select></label>
        <div>
          {onToggleExpanded && <button type="button" className="ghost-button lv-chat-expand" aria-label={expanded ? 'Restore chat width' : 'Expand chat'} onClick={onToggleExpanded}>{expanded ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button>}
          {onEditAgent && <button type="button" className="ghost-button" data-testid="assistant-edit-agent" onClick={onEditAgent}><Settings2 size={14} /> Edit Agent</button>}
          <button type="button" className="ghost-button" data-testid="assistant-clear-chat" disabled={!canClearAssistantConversation(conversation,loading)} title="Clear chat after the agent finishes or is canceled" onClick={()=>setConfirmClear(true)}><Trash2 size={14}/> Clear chat</button>
          {loading ? <ActivityIndicator size={15} /> : null}
          {onClose ? (
            <button type="button" className="assistant-close-button" onClick={()=>{setInput('');setConfirmClear(false);onClose();}} aria-label="Close xp-evolution Agent">
              <X size={16} />
            </button>
          ) : null}
        </div>
      </header>
      {confirmClear&&<div className="assistant-clear-confirm" role="group" aria-label="Confirm clear chat"><p>Start a new conversation? Previous messages remain in Historia until AI history is cleared. Agent definitions and model profiles are kept.</p><button type="button" onClick={()=>setConfirmClear(false)}>Cancel</button><button type="button" data-testid="assistant-clear-chat-confirm" disabled={!canClearAssistantConversation(conversation,loading)} onClick={()=>{setInput('');setConfirmClear(false);void clearConversation();}}>Clear conversation</button></div>}
      {allowProfileAdmin ? <details className="lv-profile-drawer"><summary><Cpu size={13}/> Model connection settings</summary><ProfileSettings workspaceId={workspaceId} /></details> : (
        <div className="assistant-profile-summary"><Cpu size={13} /> {presentation.profileLabel}</div>
      )}
      <div className="lv-evolution-chat-mode" role="group" aria-label="Graph evolution for this run"><span>Graph evolution</span>
        <button type="button" aria-pressed={evolutionMode==='off'} onClick={()=>setEvolutionMode('off')}>Off</button>
        <button type="button" disabled={!evolutionAvailable} aria-pressed={evolutionMode==='shadow'} onClick={()=>setEvolutionMode('shadow')}>Shadow experiment</button>
        <small title="Proposes a candidate after failure; never alters the active graph">{evolutionMode==='shadow'&&evolutionAvailable?'Candidate only — no active graph mutation':'Active graph stays unchanged'}</small>
      </div>
      <div className="assistant-context-strip" data-testid="assistant-context-strip">
        <span>{workspaceId}</span><span>{visibleSurface}</span>{context.activeRun ? <span>run attached</span> : null}
        <ModelUsage workspaceId={workspaceId} conversationId={conversation?.id}/>
        <ExecutionSupervision workspaceId={workspaceId} conversationId={conversation?.id}/>
      </div>
      <ConversationChanges conversation={conversation} onHistoria={id => openHistoria(id)} onRequestRevision={addRevisionRequest}/>
      <TaskOverview plan={taskPlan} working={conversation?.state==='generating'}/>
      <div className="lv-recovery-toolbar" role="group" aria-label="Conversation view"><button type="button" aria-pressed={!checkpointView} onClick={()=>setCheckpointView(false)}>Chat</button><button type="button" aria-pressed={checkpointView} onClick={()=>setCheckpointView(true)}>Checkpoints</button></div>
      {checkpointView&&<RecoveryCanvas workspaceId={workspaceId} conversation={conversation} items={conversationItems} Markdown={AssistantMarkdown} onHistoria={openHistoria} onLocate={locateCheckpoint}/>}
      {!checkpointView&&<div className="assistant-messages" aria-live="polite" ref={messagesRef} data-testid="assistant-messages"
        onScroll={event=>{const el=event.currentTarget;const gap=el.scrollHeight-el.clientHeight-el.scrollTop;if(frozen){scrollFollower.current.detach();if(gap<40&&hasNewer)void loadPage('newer');}else if(gap>24){detachChat();}else{scrollFollower.current.onScroll(el);setDetached(false);}if(el.scrollTop<80)void loadPage('older');}}
        onWheel={event=>{if(event.deltaY<0){detachChat();if(event.currentTarget.scrollTop<80)void loadPage('older');}}}
        onClickCapture={event => { if ((event.target as HTMLElement).closest('summary')) detachChat(); }}>
        <div ref={messagesContentRef}>
        {hasOlder && (allMessages[0]?.sequence??0)>1 && <div className="lv-chat-history-status"><button type="button" onClick={()=>void loadPage('older')}>Load earlier messages</button>{historyError && <p role="alert">{historyError}</p>}</div>}
        {conversationItems.map((item: any) => <ExecutionActivity key={item.id} item={item} conversation={conversation} detail={detail} Markdown={AssistantMarkdown} onHistoria={openHistoria} onRequestRevision={addRevisionRequest}/>) }
        {loading ? (
          <article className="assistant-message is-processing" data-testid="assistant-processing-state" aria-live="polite">
            <ActivityIndicator size={15} /><div><strong>{modelActivity?.node ?? presentation.processingTitle}</strong><span data-testid="assistant-processing-detail">{modelActivity ? `${modelActivity.model} · ${Math.max(0, Math.floor((clock - modelActivity.startedAt) / 1000))}s elapsed` : presentation.processingDetail}</span></div>
          </article>
        ) : null}
        {!conversation?.messages?.length ? <div className="assistant-empty">Describe a task, inspect your project, or ask the agent to propose an implementation plan.</div> : null}
        {frozen&&hasNewer&&<div className="lv-chat-history-status"><button type="button" onClick={()=>void loadPage('newer')}>Load newer messages</button></div>}
        </div>
      </div>}
      {!checkpointView&&detached && <div className="lv-chat-jump"><button type="button" aria-label="Jump to latest message and follow new messages" onClick={jumpLatest}>↓ Latest</button></div>}
      {!checkpointView&&conversation?.clarification && <ReviewApproval key={conversation.clarification.id} clarification={conversation.clarification} busy={loading} Markdown={AssistantMarkdown} onResolve={clarify} onInspect={() => openHistoria(undefined, conversation?.messages?.filter(message => message.role === 'user').at(-1)?.id)}/> }
      {error ? <div className="assistant-error"><CircleAlert size={14} /> {error}</div> : null}
      <div className="lv-memory-chat-strip"><ConversationMemoryBadge workspaceId={workspaceId} conversationId={conversation?.id} onOpenMemory={() => window.dispatchEvent(new CustomEvent('langvision:open-memory'))}/></div>
      <footer>
        <textarea data-testid="assistant-message-input" ref={reviewComposerRef} value={input} onChange={event => setInput(event.target.value)} aria-label="Agent message" placeholder={"Ask xp-evolution to work on your project..."}
          onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submit(); } }} />
        {canCancel ? <button type="button" className="ghost-button" onClick={()=>void cancel()} aria-label="Stop assistant" title="Cancel active or paused agent work"><Square size={15} /></button>
          : <button type="button" className="primary-button" disabled={!input.trim() || !presentation.canSend} onClick={() => void submit()} aria-label="Send to assistant"><Send size={15} /></button>}
      </footer>
      <small className="lv-chat-footnote">Enter to send · Shift+Enter for a new line · All mutations require explicit approval.</small>
    </section>
  );
}
