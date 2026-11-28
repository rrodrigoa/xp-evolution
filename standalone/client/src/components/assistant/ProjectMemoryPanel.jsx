import React, { useCallback, useEffect, useState } from 'react';
import { Archive, BookOpen, Check, ChevronRight, Clock3, Database, FileText, FolderSearch, Link2, Lock, Pin, Plus, RefreshCw, Search, ShieldCheck, Trash2 } from 'lucide-react';

export async function memoryApi(workspaceId, path, method = 'GET', body) {
  const url = `/api/memory/${encodeURIComponent(workspaceId)}${path}`;
  const response = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Project memory operation failed.');
  return value;
}
const date = value => { try { return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };

function SourcePreview({ workspaceId, match, onOpenConversation }) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    if (!match?.conversationId) return;
    let active = true;
    setData(null); setError('');
    memoryApi(workspaceId, `/threads/${encodeURIComponent(match.conversationId)}?aroundSequence=${match.sequence || 1}&limit=8`)
      .then(value => { if (active) setData(value); }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [workspaceId, match?.conversationId, match?.messageId]);
  return <div className="lv-memory-source" aria-label="Previous conversation source">
    {!match?.conversationId ? <p>This is a user-pinned project note.</p> : <>
      <div className="lv-memory-source-heading"><strong>{data?.title || match.title}</strong><span>Source messages, read-only</span></div>
      {data?.messages?.map(message => <div className="lv-memory-source-message" key={message.id}>
        <small>{message.role === 'user' ? 'You' : 'Agent'} · #{message.sequence}</small><p>{message.content}</p>
      </div>)}
      {!data && !error && <p>Loading source excerpt…</p>}{error && <p role="alert">{error}</p>}
      <button type="button" onClick={() => onOpenConversation?.(match.conversationId, match.messageId)}><Link2 size={14}/> Open conversation</button>
    </>}
  </div>;
}

export function ProjectMemoryPanel({ workspaceId, conversationId, onOpenConversation }) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState([]);
  const [selected, setSelected] = useState(null);
  const [stats, setStats] = useState(null);
  const [pins, setPins] = useState([]);
  const [draft, setDraft] = useState({ title:'', content:'' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [purge, setPurge] = useState('');
  const refresh = useCallback(async () => {
    const [state, existing] = await Promise.all([memoryApi(workspaceId, `/status${conversationId ? '?conversationId=' + encodeURIComponent(conversationId) : ''}`), memoryApi(workspaceId, '/pins')]);
    setStats(state); setPins(existing.pins || []);
  }, [workspaceId, conversationId]);
  useEffect(() => {
    let mounted = true; setStats(null); setMatches([]); setSelected(null); setMessage('');
    refresh().catch(error => { if (mounted) setMessage(error.message); });
    return () => { mounted = false; };
  }, [refresh]);
  async function run(fn) {
    if (busy) return;
    setBusy(true); setMessage('');
    try { await fn(); await refresh(); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function search() {
    const term = query.trim();
    if (term.length < 2) {setMatches([]);return;}
    await run(async () => { const result = await memoryApi(workspaceId, `/search?q=${encodeURIComponent(term)}&limit=12`); setMatches(result.matches || []); setSelected(null); });
  }
  const settings = stats?.settings;
  return <section className="lv-memory-page" aria-label="Project memory" data-testid="project-memory">
    <header className="lv-memory-page-header"><div><span className="lv-eyebrow">PROJECT KNOWLEDGE</span><h2>Conversation memory</h2>
      <p>Use what this project has learned across its conversations. Original messages remain available and every retrieved excerpt links back to its source.</p></div>
      <button type="button" title="Refresh memory" onClick={() => void run(refresh)} disabled={busy}><RefreshCw size={16}/> Refresh</button></header>
    <div className="lv-memory-metrics"><div><Database size={17}/><strong>{stats?.indexedMessages ?? '—'}</strong><small>Indexed sources</small></div>
      <div><Pin size={17}/><strong>{stats?.pins ?? '—'}</strong><small>Pinned notes</small></div>
      <div><BookOpen size={17}/><strong>{stats?.checkpoint ? `#${stats.checkpoint.throughSequence}` : '—'}</strong><small>Compacted through</small></div>
      <div><ShieldCheck size={17}/><strong>{settings?.enabled ? 'On' : 'Off'}</strong><small>Project isolation</small></div></div>
    <div className="lv-memory-grid"><div className="lv-memory-main">
      <section className="lv-memory-card"><header><div><h3>Find a previous decision</h3><small>Project conversations and pinned notes, ranked by local full-text search</small></div><Search size={17}/></header>
        <form className="lv-memory-search" onSubmit={event => {event.preventDefault();void search();}}><input type="search" aria-label="Search project history" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search fixes, errors, files or decisions…" maxLength={240}/><button type="submit" disabled={busy || query.trim().length<2}>Search</button></form>
        {matches.map(match => <article key={match.id} className="lv-memory-result" aria-current={selected?.id===match.id}>
          <button type="button" onClick={() => setSelected(selected?.id===match.id?null:match)}><span className="lv-memory-result-icon">{match.kind==='pin'?<Pin size={16}/>:<FileText size={16}/>}</span>
            <span><strong>{match.title}</strong><small>{match.kind==='pin'?'Project note':date(match.createdAt)} · {match.conversationId ? `message #${match.sequence}`:'Pinned'}</small><em>{match.excerpt}</em></span><ChevronRight size={15}/></button>
          {selected?.id===match.id && <SourcePreview workspaceId={workspaceId} match={match} onOpenConversation={onOpenConversation}/>}
        </article>)}
        {!matches.length && <div className="lv-memory-empty"><FolderSearch size={24}/><strong>Find what this project already discussed</strong><p>Search earlier implementations, architectural decisions, errors, or unresolved tasks. The agent can also call <code>history.search</code> when it needs more context.</p></div>}
      </section>
      <section className="lv-memory-card"><header><div><h3>Pinned project context</h3><small>Deliberately preserved notes are included ahead of retrieved chat snippets</small></div><Pin size={16}/></header>
        {pins.map(pin=><div className="lv-memory-pin" key={pin.id}><div><strong>{pin.title}</strong><p>{pin.content}</p></div><button type="button" aria-label={`Remove ${pin.title}`} onClick={()=>void run(async()=>{await memoryApi(workspaceId,`/pins/${encodeURIComponent(pin.id)}`,'DELETE');})} disabled={busy}><Trash2 size={14}/></button></div>)}
        <form className="lv-memory-pin-form" onSubmit={event=>{event.preventDefault();void run(async()=>{await memoryApi(workspaceId,'/pins','POST',draft);setDraft({title:'',content:''});});}}>
          <input aria-label="Note title" maxLength={120} placeholder="Decision or project convention" value={draft.title} onChange={event=>setDraft({...draft,title:event.target.value})}/>
          <textarea aria-label="Pinned context" rows={3} maxLength={3000} placeholder="A verified project fact or coding convention…" value={draft.content} onChange={event=>setDraft({...draft,content:event.target.value})}/>
          <button type="submit" disabled={busy || !draft.title.trim() || !draft.content.trim()}><Plus size={14}/> Pin note</button>
        </form>
      </section>
    </div>
    <aside className="lv-memory-aside"><section className="lv-memory-card"><header><div><h3>Context policy</h3><small>Applies only to this project</small></div><Lock size={16}/></header>
      <label className="lv-memory-toggle"><input type="checkbox" checked={settings?.enabled??true} onChange={event=>void run(()=>memoryApi(workspaceId,'/settings','PUT',{enabled:event.target.checked}))} disabled={busy}/> Enable conversation memory</label>
      <label className="lv-memory-toggle"><input type="checkbox" checked={settings?.autoRecall??true} onChange={event=>void run(()=>memoryApi(workspaceId,'/settings','PUT',{autoRecall:event.target.checked}))} disabled={busy || !settings?.enabled}/> Suggest relevant past conversations</label>
      <label className="lv-memory-toggle"><input type="checkbox" checked={settings?.includeArchived??false} onChange={event=>void run(()=>memoryApi(workspaceId,'/settings','PUT',{includeArchived:event.target.checked}))} disabled={busy || !settings?.enabled}/> Include archived conversations</label>
      <label>Maximum memory context <strong>{settings?.contextTokens??2600} tokens</strong><input type="range" min={384} max={65536} step={128} value={settings?.contextTokens??2600} onChange={event=>setStats(s=>({...s,settings:{...s.settings,contextTokens:Number(event.target.value)}}))} onPointerUp={()=>void run(()=>memoryApi(workspaceId,'/settings','PUT',{contextTokens:settings?.contextTokens??2600}))} onKeyUp={event=>{if (['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(event.key)) void run(()=>memoryApi(workspaceId,'/settings','PUT',{contextTokens:settings?.contextTokens??2600}));}}/></label>
      <p>Recalled chats are read-only references. They never inherit another thread’s approvals or workspace grants.</p>
    </section>
    <section className="lv-memory-card"><header><div><h3>Compaction</h3><small>Checkpoint earlier turns, retain the originals</small></div><Archive size={16}/></header>
      <p>{stats?.checkpoint ? `Saved through message #${stats.checkpoint.throughSequence} on ${date(stats.checkpoint.updatedAt)}.` : 'No checkpoint yet. Long conversations compact automatically before model calls.'}</p>
      <button type="button" disabled={busy || !conversationId || !settings?.enabled} onClick={()=>void run(async()=>{const result=await memoryApi(workspaceId,'/compact','POST',{conversationId});setMessage(result.compacted?`Saved checkpoint through message #${result.throughSequence}`:result.reason);})}>Compact this thread</button>
      <p className="lv-memory-policy-note">Compaction is an extractive checkpoint by default; optionally enable model-assisted summarization on the server. Checkpoints may omit details—use search to recover exact prior messages.</p>
    </section>
    <section className="lv-memory-card lv-memory-danger"><header><div><h3>Erase memory index</h3><small>Does not delete the original chats</small></div><Trash2 size={16}/></header><p>Type the project ID to erase all indexed memory, pins and checkpoints and disable memory.</p>
      <input aria-label="Confirm project ID" placeholder={workspaceId} value={purge} onChange={event=>setPurge(event.target.value)}/><button type="button" disabled={busy||purge!==workspaceId} onClick={()=>void run(async()=>{await memoryApi(workspaceId,'/purge','POST',{confirmation:workspaceId});setPurge('');setMatches([]);setSelected(null);})}>Erase and disable</button>
    </section></aside></div>
    {message && <div className="lv-memory-status" role="status">{message}</div>}
  </section>;
}

/** Lightweight, truthful indicator: indexed sources are not claimed to be loaded context. */
export function ConversationMemoryBadge({ workspaceId, conversationId, onOpenMemory }) {
  const [stats, setStats] = useState(null);
  useEffect(()=>{if(!conversationId)return;let active=true;
    memoryApi(workspaceId,`/status?conversationId=${encodeURIComponent(conversationId)}`).then(data=>{if(active)setStats(data);}).catch(()=>{if(active)setStats(null);});
    return()=>{active=false;};},[workspaceId,conversationId]);
  return <button type="button" className="lv-memory-badge" onClick={onOpenMemory} title="Inspect project memory, source history and compaction policy" aria-label="Open project conversation memory">
    <Database size={13}/><span>{stats?.settings?.enabled ? `Project memory · ${stats.indexedMessages} indexed` : 'Memory off'}</span><ChevronRight size={12}/>
  </button>;
}
