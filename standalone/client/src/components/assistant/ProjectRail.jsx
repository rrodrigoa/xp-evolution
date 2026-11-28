import React, { useCallback, useEffect, useRef,useState } from 'react';
import { Bot, Folder, FolderOpen, GitBranch, History, Library, Package, Plug, Plus, Settings2, SquarePen, Terminal, Trash2, X, Database, Search, GitPullRequest, GraduationCap } from 'lucide-react';
import { assistantApi } from './assistantApi.ts';
import { useAssistantStore } from '../../stores/assistantStore.ts';

async function api(url, method = 'GET', value) {
  const response = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: method==='GET'?undefined:JSON.stringify(value??{}) });
  const data = response.headers.get('content-type')?.includes('application/json')?await response.json():{};
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status}).`);
  return data;
}
const fmt = value => {
  try { return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
  catch { return ''; }
};
const short = path => String(path).replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? path;
const DEFAULT = { id: 'default', name: 'General workspace', folders: [], activeFolderId: null };

export function ProjectRail({ workspaceId, view, onWorkspaceChange, onViewChange }) {
  const [projects, setProjects] = useState([]);
  const [threads, setThreads] = useState({workspaceId:null,items:[]});
  const [grantStatus,setGrantStatus]=useState(null);
  const workspaceRef=useRef(workspaceId),threadsEpoch=useRef(0);workspaceRef.current=workspaceId;
  const visibleThreads=threads.workspaceId===workspaceId?threads.items:[];
  const [dialog, setDialog] = useState('');
  const [projectName, setProjectName] = useState('');
  const [status, setStatus] = useState('');
  const [working, setWorking] = useState(false);
  const conversation = useAssistantStore(state => state.conversation);
  const openConversation = useAssistantStore(state => state.openConversation);
  const busy = useAssistantStore(state => state.loading);

  const refreshProjects = useCallback(async () => {
    const [result,access]=await Promise.all([api('/api/projects'),api('/api/coding-workspace')]);
    setProjects(result.projects ?? []);
    setGrantStatus(access);
  }, []);
  const refreshThreads = useCallback(async () => {
    const epoch=++threadsEpoch.current;
    const result = await assistantApi.listConversations(workspaceId);
    if(workspaceRef.current===workspaceId&&epoch===threadsEpoch.current)setThreads({workspaceId,items:result.conversations??[]});
  }, [workspaceId]);
  useEffect(() => {const update=()=>void refreshProjects().catch(error=>setStatus(error.message));update();const timer=setInterval(update,5000);window.addEventListener('xp-evolution:projects-changed',update);return()=>{clearInterval(timer);window.removeEventListener('xp-evolution:projects-changed',update);};}, [refreshProjects]);
  useEffect(() => { void refreshThreads().catch(error => setStatus(error.message)); }, [refreshThreads, conversation?.id]);

  async function action(work) {
    if (working) return;
    setWorking(true); setStatus('');
    try { await work(); }
    catch (error) { setStatus(error.message); }
    finally { setWorking(false); }
  }
  async function createProject() {
    const project = await api('/api/projects', 'POST', { name: projectName });
    await refreshProjects();
    onWorkspaceChange(project.id);
    setProjectName(''); setDialog('');
  }
  async function createThread() {
    if (busy) return;
    const created = await assistantApi.createConversation(workspaceId, 'ai');
    await openConversation(created.id);
    await refreshThreads();
    onViewChange('Agent');
  }


  return <aside className="lv-rail" aria-label="Projects and conversations">
    <div className="lv-rail-brand"><div className="lv-brand-symbol"><Bot size={20}/></div>
      <div><strong>xp-evolution</strong><span>Agent workspace</span></div>
      <button type="button" title="Project settings" aria-label="Project settings" onClick={() => onViewChange('Projects')}><Settings2 size={17}/></button>
    </div>
    <button type="button" className="lv-new-chat" onClick={() => void action(createThread)} disabled={busy || working}>
      <SquarePen size={16}/> New conversation <span>+</span>
    </button>
    <div className="lv-rail-scroll">
      <div className="lv-rail-section-header"><span>WORKSPACES</span><button type="button" aria-label="Create project" title="Create project" onClick={() => setDialog('project')}><Plus size={16}/></button></div>
      <div className="lv-project-list" role="group" aria-label="Projects">
        {[DEFAULT, ...projects].map(item => <button key={item.id} type="button" className={'lv-project-item' + (workspaceId === item.id ? ' is-selected' : '')}
          aria-current={workspaceId === item.id ? 'page' : undefined} onClick={() => { onWorkspaceChange(item.id); onViewChange('Agent'); }}>
          {workspaceId === item.id ? <FolderOpen size={15}/> : <Folder size={15}/>}<span title={item.name}>{item.name}</span>
          {(grantStatus?.roots??[]).some(root=>root.granted&&root.workspaceId===item.id)&&<span className="lv-project-live" aria-hidden="true" title="Folder access is currently granted">•</span>}
        </button>)}
      </div>
      <div className="lv-rail-section-header"><span>FOLDERS IN PROJECT</span></div>
      <div>{projects.find(project => project.id === workspaceId)?.folders?.slice(0,3).map(folder => <div key={folder.id} className="lv-rail-project-folder" title={folder.path}><Folder size={12}/>{folder.name}</div>)}
        {(projects.find(project => project.id === workspaceId)?.folders?.length ?? 0) > 3 && <span className="lv-rail-project-extra">+{projects.find(project=>project.id===workspaceId).folders.length-3} more folders</span>}
        {!projects.find(project=>project.id===workspaceId)?.folders?.length && <div className="lv-sidebar-empty">No folders attached</div>}
      </div>
      <div className="lv-rail-section-header"><span>RECENT THREADS</span><button type="button" onClick={() => void refreshThreads()} title="Refresh conversations"><History size={14}/></button></div>
      <button type="button" className="lv-memory-badge" onClick={() => onViewChange('Memory')}><Search size={13}/> Find previous work in this project</button>
      <div className="lv-thread-list" role="group" aria-label="Conversations">
        {visibleThreads.map(item => <button type="button" key={item.id} className={'lv-thread-item' + (conversation?.id === item.id ? ' is-selected' : '')}
          disabled={busy} onClick={() => void action(async () => { await openConversation(item.id); onViewChange('Agent'); })}>
          <span>{item.title || item.messages?.find(message => message.role === 'user')?.content?.slice(0, 42) || 'New conversation'}</span>
          <small>{fmt(item.updatedAt ?? item.createdAt)}</small>
        </button>)}
        {!visibleThreads.length && <div className="lv-sidebar-empty">Start a conversation for this workspace.</div>}
      </div>
    </div>
    <nav className="lv-rail-navigation" aria-label="Workspace tools">
      <button type="button" onClick={() => onViewChange('Agent Editor')} aria-pressed={view === 'Agent Editor'}><GitBranch size={16}/> Agent graph</button>
      <button type="button" onClick={() => onViewChange('Historia')} aria-pressed={view === 'Historia'}><History size={16}/> Historia</button>
      <button type="button" onClick={() => onViewChange('Projects')} aria-pressed={view === 'Projects'}><Folder size={16}/> Project folders</button>
      <button type="button" onClick={() => onViewChange('Skills')} aria-pressed={view === 'Skills'}><Library size={16}/> Agent skills</button>
      <button type="button" onClick={() => onViewChange('Memory')} aria-pressed={view === 'Memory'}><Database size={16}/> Project memory</button>
      <button type="button" onClick={() => onViewChange('Graph Lab')} aria-pressed={view === 'Graph Lab'}><GitPullRequest size={16}/> Graph Lab · Experiments</button>
      <button type="button" onClick={() => onViewChange('Model')} aria-pressed={view === 'Model'}><Settings2 size={16}/> Local models</button>
      <button type="button" onClick={() => onViewChange('Windows Tools')} aria-pressed={view === 'Windows Tools'}><Terminal size={16}/> Windows tools</button>
      <button type="button" onClick={() => onViewChange('MCP connections')} aria-pressed={view === 'MCP connections'}><Plug size={16}/> MCP connections</button>
      <button type="button" onClick={() => onViewChange('Packages')} aria-pressed={view === 'Packages'}><Package size={16}/> Agent packages</button>
      <button type="button" onClick={() => onViewChange('Coding Workspace')} aria-pressed={view === 'Coding Workspace'}><Terminal size={16}/> Legacy workspace</button>
    </nav>
    {status && <div className="lv-rail-status" role="status">{status}</div>}
    {dialog === 'project' && <div className="lv-dialog-overlay" role="presentation"><div className="lv-dialog" role="dialog" aria-modal="true" aria-labelledby="lv-new-project-title">
      <header><h2 id="lv-new-project-title">Create a project</h2><button type="button" aria-label="Close" onClick={() => setDialog('')}><X size={17}/></button></header>
      <p>A project keeps its agent conversations and workspace context separate.</p>
      <label>Project name<input autoFocus maxLength={100} value={projectName} onChange={event => setProjectName(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && projectName.trim()) void action(createProject); }} placeholder="e.g. xp-libs-langvision"/></label>
      <footer><button type="button" onClick={() => setDialog('')}>Cancel</button><button type="button" className="lv-primary" disabled={!projectName.trim() || working} onClick={() => void action(createProject)}>Create project</button></footer>
    </div></div>}
  </aside>;
}

export function ProjectFolders({ workspaceId }) {
  const [project, setProject] = useState(null), [folder, setFolder] = useState('');
  const [write, setWrite] = useState(false), [terminal, setTerminal] = useState(false);
  const [duration,setDuration]=useState('session');
  const [grant, setGrant] = useState(null), [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [folderDialog,setFolderDialog] = useState(null);
  const [folderName,setFolderName]=useState('');
  const closeFolderDialog=()=>{setFolderDialog(null);setFolder('');setWrite(false);setTerminal(false);};
  const refresh = useCallback(async () => {
    if (workspaceId === 'default') { setProject(DEFAULT); }
    else setProject(await api('/api/projects/' + encodeURIComponent(workspaceId)));
    setGrant(await api('/api/coding-workspace').catch(() => null));
  }, [workspaceId]);
  useEffect(() => {const update=()=>void refresh().catch(error=>setStatus(error.message));update();const timer=setInterval(update,5000);return()=>clearInterval(timer);}, [refresh]);
  async function run(fn) { setBusy(true); setStatus(''); try { await fn(); await refresh();window.dispatchEvent(new Event('xp-evolution:projects-changed')); } catch (error) { setStatus(error.message); } finally { setBusy(false); } }
  const folderLease=item=>grant?.workspaceId===workspaceId?(grant.roots?.find(r=>r.folderId===item.id)??(grant.root===item.path?grant:null)):null;
  const folderStatus=item=>{
    const lease=folderLease(item);if(lease)return lease.duration==='session'?'Granted until revoked or service restart':'Grant expires '+new Date(lease.expiresAt).toLocaleString();
    const last=grant?.recentRevocations?.find(event=>event.workspaceId===workspaceId&&event.folderId===item.id);
    return last?.reason==='expired'?'The one-hour grant expired. Grant access again with your chosen duration.':last?.reason==='project-switch'?'Access revoked when leaving this project.':'Access not granted';
  };
  return <section className="lv-project-settings">
    <div className="lv-page-title"><span className="lv-eyebrow">WORKSPACE</span><h2>Project folders</h2><p>Grant access separately for each folder. Multiple granted roots require an explicit folder ID for tool actions.</p></div>
    {workspaceId === 'default' ? <div className="lv-info-card">Create a project from the left sidebar to attach folders. Legacy coding-workspace controls remain available under <strong>Coding Workspace</strong>.</div> : <>
      <div className="lv-card"><h3>{project?.name ?? 'Project'}</h3><div className="lv-folder-list">
        {project?.folders?.map(item => <div key={item.id} className="lv-folder-row"><Folder size={18}/><div><strong>{item.name}</strong><small title={item.path}>{item.path}</small><small>{folderStatus(item)}</small></div>
          <button type="button" disabled={busy} title="Configure this folder's access" onClick={()=>{
            const active=folderLease(item);
            setDuration(active?.duration??'session');setWrite(active?.write===true);setTerminal(active?.terminal===true);setFolderName(item.name);setFolderDialog(item);
          }}>{folderLease(item)?.granted ? 'Edit granted access' : 'Grant access'}</button>
          {folderLease(item)?.granted&&<button type="button" disabled={busy} onClick={()=>void run(()=>api(`/api/projects/${workspaceId}/folders/${item.id}/revoke`,'POST',{}))}>Revoke access</button>}
          <button type="button" disabled={busy} className="lv-danger-ghost" title="Remove folder reference (does not delete files)" onClick={() => { if (window.confirm(`Remove ${item.name} from this project? Files on disk are not deleted.`)) void run(() => api(`/api/projects/${workspaceId}/folders/${item.id}`, 'DELETE')); }}><Trash2 size={16}/></button>
        </div>)}
        {!project?.folders?.length && <p className="lv-muted">No folders yet. Add a project root to begin.</p>}
      </div>
      <button type="button" disabled={busy} onClick={()=>{setFolder('');setFolderDialog('add');}}><Plus size={16}/> Add folder</button>
      {folderDialog && <div className="lv-dialog-overlay"><div className="lv-dialog lv-folder-dialog" role="dialog" aria-modal="true" aria-label={folderDialog==='add'?'Add folder':'Edit folder access'}>
        <header><h2>{folderDialog==='add'?'Add folder':'Edit folder access'}</h2><button type="button" aria-label="Close" onClick={closeFolderDialog}><X size={16}/></button></header>
        {folderDialog==='add'?<form onSubmit={event=>{event.preventDefault();void run(async()=>{await api(`/api/projects/${workspaceId}/folders`,'POST',{path:folder});closeFolderDialog();});}}>
          <label>Absolute local folder path<input autoFocus required value={folder} onChange={e=>setFolder(e.target.value)}/></label><p>Registration alone grants no access.</p><footer><button type="button" onClick={closeFolderDialog}>Cancel</button><button type="submit" disabled={busy||!folder.trim()}>Add folder</button></footer>
        </form>:<><p>{folderDialog.path}</p><label>Folder display name<input value={folderName} onChange={e=>setFolderName(e.target.value)}/></label><button type="button" disabled={busy||!folderName.trim()||folderName===folderDialog.name} onClick={()=>void run(async()=>{await api(`/api/projects/${workspaceId}/folders/${folderDialog.id}`,'PUT',{name:folderName});closeFolderDialog();})}>Save name only</button><div className="lv-permission-grid"><label><input type="checkbox" checked={write} onChange={e=>setWrite(e.target.checked)}/> Allow editing (separate approval required)</label><label><input type="checkbox" checked={terminal} onChange={e=>setTerminal(e.target.checked)} disabled={!grant?.terminalAvailable}/> Allow terminal (not a sandbox)</label></div><label>Grant duration<select aria-label="Grant duration" value={duration} onChange={event=>setDuration(event.target.value)}><option value="session">Until revoked or service restart</option><option value="1h">One hour</option></select></label><p>Access applies only to this folder and does not replace other granted roots. Tool actions must identify the folder when multiple roots are granted.</p><footer><button type="button" onClick={closeFolderDialog}>Cancel</button><button type="button" disabled={busy} onClick={()=>void run(async()=>{await api(`/api/projects/${workspaceId}/folders/${folderDialog.id}/grant`,'POST',{write,terminal,duration});closeFolderDialog();setStatus('Folder access granted.');})}>Grant access</button></footer></>}
        {status && <p role="alert">{status}</p>}
      </div></div>}
      <p className="lv-muted">Adding a folder only registers it. Grant duration is explicit and access ends on service restart. Edits still require exact approval. Terminal access runs with your Windows account and is not sandboxed.</p>
      <button type="button" disabled={!grant?.granted || busy} onClick={() => void run(async () => { await api('/api/projects/active/revoke', 'POST', {}); setStatus('Coding workspace access revoked.'); })}>Revoke all access</button>
      </div>
    </>}
    {status && <p role="status" className="lv-info-card">{status}</p>}
  </section>;
}

export function SkillsLibrary({ workspaceId }) {
  const [skills, setSkills] = useState([]), [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  async function load() {
    if (workspaceId === 'default') { setSkills([]); return; }
    const result = await api(`/api/projects/${encodeURIComponent(workspaceId)}/skills`);
    setSkills(result.skills);
  }
  useEffect(() => { void load().catch(error => setStatus(error.message)); }, [workspaceId]);
  return <section className="lv-project-settings"><div className="lv-page-title"><span className="lv-eyebrow">OPEN AGENT SKILLS</span><h2>Skill library</h2>
    <p>Discover local SKILL.md definitions in project folders. Only license-verified Apache-2.0 or MIT instructions can be imported. Scripts are never executed.</p></div>
    <button type="button" disabled={loading} onClick={() => void load().catch(error => setStatus(error.message))}>Rescan project</button>
    {skills.map(item => <div key={`${item.relativePath}:${item.id}`} className="lv-card lv-skill-row"><div><h3>{item.id}</h3><p>{item.description || item.relativePath}</p><small>{item.relativePath} · {item.license}</small></div>
      <button disabled={loading || !['Apache-2.0','MIT'].includes(item.license)} onClick={() => void (async () => { setLoading(true); setStatus(''); try {
        const result = await api(`/api/projects/${workspaceId}/skills/import`, 'POST', { skillId: item.id, relativePath: item.relativePath });
        setStatus(result.warning);
      } catch (error) { setStatus(error.message); } finally { setLoading(false); }
      })()}>Import instructions</button></div>)}
    {!skills.length && <div className="lv-info-card">No valid skills found under .agents/skills, .claude/skills, or skills in your project folders.</div>}
    {status && <p role="status" className="lv-info-card">{status}</p>}
  </section>;
}
