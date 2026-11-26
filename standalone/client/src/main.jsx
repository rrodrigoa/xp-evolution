import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AgentDesigner } from './components/assistant/AgentDesigner.jsx';
import { AssistantPanel } from './components/assistant/AssistantPanel.tsx';
import { UiControlBridge } from './components/assistant/UiControlBridge.jsx';
import { ProjectRail, ProjectFolders, SkillsLibrary } from './components/assistant/ProjectRail.jsx';
import { LlamaPanel } from './components/assistant/LlamaPanel.jsx';
import { WindowsToolsPanel } from './components/assistant/WindowsToolsPanel.jsx';
import { ProjectMemoryPanel } from './components/assistant/ProjectMemoryPanel.jsx';
import { EvolutionPanel } from './components/assistant/EvolutionPanel.jsx';
import { SkillLibraryPanel } from './components/assistant/SkillLibraryPanel.jsx';
import { useAssistantStore } from './stores/assistantStore.ts';
import { Folder, Cpu, ShieldCheck } from 'lucide-react';
import { AgentExecutionTrace } from './components/assistant/AgentExecutionTrace.jsx';
import { HistoriaSplit } from './components/assistant/HistoriaSplit.jsx';
import './styles.css';
import './shell.css';
import './desktop.css';
import './shipready.css';
import './windowsTools.css';
import './memory.css';
import './review.css';
import './executionTheme.css';
import './taskTimeline.css';
import './codeMode.css';
import './skillAtlas.css';
import './evolution.css';
import './xpEvolution.css';

// Workspaces are now selected per-project by the desktop shell.
const read = async (path, method = 'GET', value) => {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: value === undefined ? undefined : JSON.stringify(value) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? 'Request failed.');
  return payload;
};
function Historia({ target, workspaceId = 'default' }) {
  const [entries, setEntries] = useState([]), [cursor, setCursor] = useState(null);
  const [selected, setSelected] = useState(target?.executionId ?? null), [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  async function load(after = null) {
    try {
      const result = await read('/api/assistant/executions?workspaceId=' + encodeURIComponent(workspaceId) + (after ? '&cursor=' + encodeURIComponent(after) : ''));
      setEntries(current => after ? [...current, ...result.entries] : result.entries);
      setCursor(result.nextCursor);
      setSelected(current => current ?? result.entries[0]?.actionId ?? null);
    } catch (failure) { setError(failure.message); }
  }
  useEffect(() => { void load(); }, []);
  return <section className="lv-history"><header className="workspace-toolbar"><div><h2>Historia</h2><small>Session trajectory, graph and execution evidence</small></div><button onClick={() => load()}>Refresh</button></header>
    {error && <p role="alert">{error}</p>}
    <HistoriaSplit className="lv-history-split">
      <aside aria-label="Agent turns"><div className="lv-history-filter"><label htmlFor="lv-history-search">Find an execution</label><input id="lv-history-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by title, status or ID"/><select aria-label="Filter by execution status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All executions</option><option value="failed">Failed</option><option value="completed">Completed</option><option value="awaiting-approval">Awaiting approval</option></select></div>{entries.filter(entry => (statusFilter === 'all' || String(entry.status).toLowerCase() === statusFilter) && (!query.trim() || [entry.title,entry.status,entry.actionId,entry.id].some(value => String(value ?? '').toLowerCase().includes(query.trim().toLowerCase())))).map(entry => <button type="button" key={entry.id} aria-pressed={selected === entry.actionId}
        onClick={() => setSelected(entry.actionId)}><strong>{entry.title}</strong><small>{entry.status} · {entry.createdAt}</small></button>)}
        {cursor && <button onClick={() => load(cursor)}>Load older turns</button>}{!entries.length && <p>No agent turns yet.</p>}</aside>
      <article>{selected && <><header className="workspace-toolbar">
        <label>Run ID <input aria-label="Run ID" readOnly value={selected} onFocus={event => event.target.select()} /></label>
        <button onClick={async () => {
          try { await navigator.clipboard.writeText(selected); setCopied(selected); }
          catch { setCopied(''); setError('Clipboard unavailable. Select the Run ID and copy it manually.'); }
        }}>{copied === selected ? 'Copied' : 'Copy run ID'}</button>
      </header><AgentExecutionTrace key={selected} workspaceId={workspaceId} actionId={selected} initialSelection={selected === target?.executionId ? target : undefined} /></>}</article>
    </HistoriaSplit>
  </section>;
}
function Connections({ onUpdated }) {
  const [connections, setConnections] = useState([]);
  const [form, setForm] = useState({ id: '', url: '', tools: [], tokenEnv: '', enabled: false });
  const [message, setMessage] = useState('');
  async function list() { setConnections(await read('/api/mcp-connections')); }
  useEffect(() => { void list().catch(error => setMessage(error.message)); }, []);
  const update = event => setForm({ ...form, [event.target.name]: event.target.value });
  return <section className="lv-settings"><h2>MCP connections</h2>
    <p>Connect an HTTP MCP server and allowlist the exact tools this instance may use. All external tool calls require local approval.</p>
    <label>Saved connection<select value={connections.some(item => item.id === form.id) ? form.id : ''} onChange={event => setForm(connections.find(item => item.id === event.target.value) ?? { id: '', url: '', tools: [], tokenEnv: '', enabled: false })}>
      <option value="">New connection</option>{connections.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}</select></label>
    <label>Connection ID<input name="id" value={form.id} onChange={update} /></label>
    <label>MCP endpoint<input name="url" value={form.url} onChange={update} /></label>
    <label>Bearer token environment variable<input name="tokenEnv" value={form.tokenEnv} onChange={update} placeholder="LANGVISION_SECRET_MCP_TOKEN" /></label>
    <label>Allowed tool names, comma separated<input value={form.tools.join(',')} onChange={event => setForm({ ...form, tools: event.target.value.split(',') })} /></label>
    <label><input type="checkbox" checked={form.enabled} onChange={event => setForm({ ...form, enabled: event.target.checked })} /> Trust and enable this endpoint</label>
    <div className="lv-actions"><button onClick={async () => {
      try {
        const saved = await read('/api/mcp-connections', 'PUT', { ...form, tools: form.tools.map(tool => tool.trim()).filter(Boolean) });
        setForm(saved); await list(); setMessage('Connection saved. Refresh tools to use the allowlist.'); onUpdated();
      } catch (error) { setMessage(error.message); }
    }}>Save connection</button><button onClick={async () => {
      try {
        const result = await read('/api/mcp-connections/' + encodeURIComponent(form.id) + '/discover', 'POST', {});
        setMessage('Discovered: ' + result.available.join(', ') + '. Enabled: ' + (result.enabled.join(', ') || 'none') + '.'); onUpdated();
      } catch (error) { setMessage(error.message); }
    }}>Refresh tools</button></div><p role="status">{message}</p>
  </section>;
}
function Packages({ onImported, workspaceId = 'default' }) {
  const [agents, setAgents] = useState([]), [selected, setSelected] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { read('/api/assistant/workflows?workspaceId=' + encodeURIComponent(workspaceId)).then(value => {
    setAgents(value.workflows); setSelected(value.activeId ?? '');
  }).catch(error => setStatus(error.message)); }, []);
  return <section className="lv-settings"><h2>Agent packages</h2>
    <p>Export the graph and non-secret resources as one file. Imports create inactive drafts with disabled MCP endpoints.</p>
    <label>Agent<select value={selected} onChange={event => setSelected(event.target.value)}>
      {agents.map(item => <option key={item.id} value={item.id}>{item.definition.name}</option>)}</select></label>
    {selected && <a download href={'/api/agent-packages/' + encodeURIComponent(selected)}>Download agent ZIP</a>}
    <label>Import package<input type="file" accept=".zip,.json,application/zip,application/json" onChange={async event => {
      const file = event.target.files[0]; if (!file) return;
      try {
        if (file.size > 4 * 1024 * 1024) throw new Error('Package exceeds the 4 MiB limit.');
        let result;
        if (/\.zip$/i.test(file.name)) {
          const response = await fetch('/api/agent-packages', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: file });
          result = await response.json();
          if (!response.ok) throw new Error(result.error ?? 'Import failed.');
        } else result = await read('/api/agent-packages', 'POST', JSON.parse(await file.text()));
        setStatus('Draft imported. Bind a local model and enable only trusted MCP endpoints before activation.');
        onImported(result.id);
      } catch (error) { setStatus(error.message); }
      finally { event.target.value = ''; }
    }} /></label><p role="status">{status}</p>
  </section>;
}
function CodingWorkspace() {
  const [folder, setFolder] = useState(''), [write, setWrite] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const [grant, setGrant] = useState(null), [error, setError] = useState('');
  const [tools, setTools] = useState([]);
  useEffect(() => {
    read('/api/coding-workspace').then(setGrant).catch(error => setError(error.message));
    read('/api/coding-workspace/tools').then(setTools).catch(error => setError(error.message));
  }, []);
  async function change(revoke) {
    setError('');
    try {
      setGrant(await read(revoke ? '/api/coding-workspace/revoke' : '/api/coding-workspace', revoke ? 'POST' : 'PUT', revoke ? {} : { path: folder, write, terminal }));
    } catch (error) { setError(error.message); }
  }
  return <section className="lv-settings"><h2>Coding Workspace</h2>
    <p>Choose a dedicated project folder on this computer. Access lasts one hour or until revoked. Edits and commands still need separate approval.</p>
    <label>Local folder<input value={folder} onChange={event => setFolder(event.target.value)} /></label>
    <label><input type="checkbox" checked={write} onChange={event => setWrite(event.target.checked)} /> Allow the agent to request file edits</label>
    {grant?.terminalAvailable && <><label><input type="checkbox" checked={terminal} onChange={event => setTerminal(event.target.checked)} /> Allow agent-controlled PowerShell</label>
      <p>Each terminal needs one approval. After that the agent can type arbitrary commands as your Windows account. The project folder is a starting location, not a sandbox. Do not enter credentials.</p></>}
    <div className="lv-actions"><button disabled={!folder.trim()} onClick={() => change(false)}>Grant access</button>
      <button disabled={!grant?.granted} onClick={() => change(true)}>Revoke access</button></div>
    {error && <p role="alert">{error}</p>}
    <p role="status">{grant?.granted ? (grant.write ? 'Read and propose edits: ' : 'Read only: ') + grant.root : 'No folder granted.'}</p>
    {grant?.terminal && <p>Agent-controlled PowerShell is enabled for this grant.</p>}
    <h3>Built-in coding tools</h3>
    <p>These run inside xp-evolution. No MCP server is needed for local project work. Optional external tools are configured under MCP connections.</p>
    {tools.map(tool => <details key={tool.name}><summary><code>{tool.name}</code> · {tool.risk === 'read' ? 'Read only' : tool.risk === 'navigate' ? 'Approved session required' : 'Approval required'}</summary>
      <p>{tool.description}</p><pre>{JSON.stringify(tool.schema, null, 2)}</pre>
    </details>)}
  </section>;
}
function App() {
  const [workspaceId, setWorkspaceId] = useState(() => localStorage.getItem('langvision-active-project') || 'default');
  const [tab, setTab] = useState('Agent');
  const [inspection, setInspection] = useState(null);
  const [revision, setRevision] = useState(0);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [mode, setMode] = useState('code');
  const [projectError, setProjectError] = useState('');
  const openConversation = useAssistantStore(state => state.openConversation);
  const updated = () => setRevision(value => value + 1);
  const activeProfile = useAssistantStore(state => state.activeProfile);
  const conversation = useAssistantStore(state => state.conversation);
  const [projects, setProjects] = useState([]);
  useEffect(() => { fetch('/api/projects').then(r => r.json()).then(r => setProjects(r.projects ?? [])).catch(() => {}); }, [workspaceId]);
  const project = projects.find(item => item.id === workspaceId);
  const projectName = project?.name ?? (workspaceId === 'default' ? 'General workspace' : workspaceId);
  const openMemoryConversation = async (id, messageId = null) => {
    try {
      await openConversation(id); setTab('Agent'); setProjectError('');
      if (messageId) setTimeout(() => window.dispatchEvent(new CustomEvent('langvision:focus-memory-message', { detail: { messageId } })), 150);
    } catch (error) { setProjectError(error.message); }
  };

  async function selectWorkspace(id) {
    if (id === workspaceId) return;
    // The coding workspace has a single active root and each tool enforces its bound project ID.
    // Revoke the previous lease proactively before switching projects.
    try {
      const response = await fetch('/api/projects/active/revoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (!response.ok && response.status !== 404) throw new Error('Could not revoke the previous coding folder.');
    } catch (error) { setProjectError(error.message); return; }
    localStorage.setItem('langvision-active-project', id);
    setWorkspaceId(id); setInspection(null); setHistoryTarget(null); setProjectError('');
  }
  useEffect(() => {
    const inspect = event => { setInspection(event.detail); setTab('Agent Editor'); };
    window.addEventListener('consilium-inspect-execution', inspect);
    const history = async event => {
      const { actionId, executionId, attemptId } = event.detail;
      try { setHistoryTarget(actionId ? await read('/api/assistant/historia-link/' + encodeURIComponent(actionId)) : { executionId, attemptId }); }
      catch { setHistoryTarget(executionId ? { executionId } : null); }
      setTab('Historia');
    };
    window.addEventListener('chronosql:open-historia', history);
    const memory = () => setTab('Memory');
    window.addEventListener('langvision:open-memory', memory);
    return () => {
      window.removeEventListener('consilium-inspect-execution', inspect);
      window.removeEventListener('chronosql:open-historia', history);
      window.removeEventListener('langvision:open-memory', memory);
    };
  }, []);
  return <main className="lv-desktop" data-testid="langvision-desktop">
    <ProjectRail workspaceId={workspaceId} view={tab} onWorkspaceChange={id => void selectWorkspace(id)} onViewChange={setTab}/>
    <section className="lv-desk-body">
      <UiControlBridge workspaceId={workspaceId} view={tab} onOpen={async id=>{await selectWorkspace(id);setTab('Agent');setMode('code');}}/>
      <header className="lv-desk-header">
        <div className="lv-breadcrumb"><small>{tab === 'Agent' ? 'AGENT WORKSPACE' : 'XP-EVOLUTION / ' + tab.toUpperCase()}</small><strong>{projectName}</strong></div>
        <div className="lv-header-actions">
          <nav className="lv-top-tabs" aria-label="xp-evolution views">
            {['Agent', 'Agent Editor', 'Historia'].map(item => <button key={item} aria-pressed={tab === item}
              onClick={() => { setTab(item); setInspection(null); }}>{item === 'Agent Editor' ? 'Graph' : item}</button>)}
          </nav>
          {tab === 'Agent' && <div className="lv-mode-switch" role="group" aria-label="Agent execution mode">
            <button aria-pressed={mode === 'plan'} onClick={() => setMode('plan')} type="button">Plan</button>
            <button aria-pressed={mode === 'code'} onClick={() => setMode('code')} type="button">Code</button>
          </div>}
        </div>
      </header>
      {projectError && <div role="alert" className="lv-error">{projectError}</div>}
      <div className={'lv-desk-view' + (tab === 'Agent' ? ' is-agent' : '')}>
        {tab === 'Agent' && <div className="lv-agent-workbench">
          <section className="lv-agent-main">
            <div className="lv-agent-heading"><h2>{conversation?.title || 'Agent conversation'}</h2><span>{mode === 'plan' ? 'Planning / read-only' : 'Code / approvals enforced'} · {activeProfile?.model ?? 'No model configured'}</span></div>
            <AssistantPanel key={workspaceId} workspaceId={workspaceId} surface="ai" context={{ projectId: workspaceId, mode }}
              allowProfileAdmin={false} onEditAgent={() => setTab('Agent Editor')}/>
          </section>
          <aside className="lv-agent-inspector" aria-label="Agent workspace details">
            <div className="lv-inspector-section"><div className="lv-inspector-title">Environment <small>Local</small></div>
              <div className="lv-inspector-card"><div className="lv-inspector-row"><Folder size={14}/> Project <strong>{projectName}</strong></div>
                <p>Project resources are explicitly granted. No source folder is granted simply by opening a project.</p></div>
              <div className="lv-inspector-card"><div className="lv-inspector-row"><Cpu size={14}/> Model <strong>{activeProfile?.provider === 'llamacpp' ? 'llama.cpp' : (activeProfile?.provider ?? 'Unset')}</strong></div>
                <p>{activeProfile?.model ?? 'Select a model profile under Local models.'}</p></div>
              <div className="lv-inspector-card"><div className="lv-inspector-row"><ShieldCheck size={14}/> Approval policy <strong>Active</strong></div>
                <p>Writes and terminal actions require explicit approval. Plan mode rejects mutating tools at the server.</p></div>
            </div>
            <div className="lv-inspector-section"><div className="lv-inspector-title">Shortcuts</div><div className="lv-inspector-actions">
              <button type="button" onClick={() => setTab('Agent Editor')}>Edit agent graph</button>
              <button type="button" onClick={() => setTab('Historia')}>Inspect execution history</button>
              <button type="button" onClick={() => setTab('Projects')}>Manage folders and grants</button>
              <button type="button" onClick={() => setTab('Model')}>Model runtime</button>
              <button type="button" onClick={() => setTab('Memory')}>Search project memory</button>
            </div></div>
          </aside>
        </div>}
        {tab === 'Agent Editor' && <AgentDesigner key={`${workspaceId}-${revision}`} workspaceId={workspaceId} inspection={inspection}
          onInspectionClose={() => setInspection(null)} onClose={() => setTab('Historia')}/>}
        {tab === 'Historia' && <Historia key={`${workspaceId}-${historyTarget?.attemptId ?? historyTarget?.executionId ?? 'recent'}`} target={historyTarget} workspaceId={workspaceId}/>}
        {tab === 'Projects' && <ProjectFolders key={workspaceId} workspaceId={workspaceId}/>}
        {tab === 'Skills' && <SkillLibraryPanel key={workspaceId} workspaceId={workspaceId}/>}
        {tab === 'Model' && <LlamaPanel workspaceId={workspaceId}/>}
        {tab === 'Windows Tools' && <WindowsToolsPanel key={workspaceId} workspaceId={workspaceId}/>}
        {tab === 'Graph Lab' && <EvolutionPanel key={workspaceId} workspaceId={workspaceId} onViewAgent={() => setTab('Agent Editor')}/>}
        {tab === 'Memory' && <ProjectMemoryPanel key={workspaceId} workspaceId={workspaceId} conversationId={conversation?.id} onOpenConversation={(id, messageId) => void openMemoryConversation(id, messageId)}/>}
        {tab === 'MCP connections' && <Connections onUpdated={updated}/>}
        {tab === 'Coding Workspace' && <CodingWorkspace/>}
        {tab === 'Packages' && <Packages workspaceId={workspaceId} onImported={id => { localStorage.setItem(`consilium-designer-${workspaceId}`, id); updated(); }}/>}
      </div>
    </section>
  </main>;
}
createRoot(document.getElementById('root')).render(<App />);
