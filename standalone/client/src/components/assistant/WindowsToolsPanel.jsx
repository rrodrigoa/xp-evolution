import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Monitor, Terminal, RefreshCw, ShieldAlert, Globe2, Search, Image as ImageIcon, Send } from 'lucide-react';
const endpoint = '/api/windows-tools';
async function api(path, method='GET', body) {
  const response = await fetch(endpoint + path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Windows tools: HTTP ${response.status}`);
  return result;
}
export function WindowsToolsPanel({ workspaceId }) {
  const [status, setStatus] = useState(null), [sessions, setSessions] = useState([]);
  const [session, setSession] = useState(''), [terminal, setTerminal] = useState(null), [command, setCommand] = useState('');
  const [captures, setCaptures] = useState({ui:[],browser:[]}), [error,setError] = useState(''), [sending,setSending] = useState(false);
  const next = useRef(0), sessionRef = useRef('');
  const refresh = useCallback(async () => {
    setStatus(await api('/status'));
    try {
      const active = await api('/terminals?workspaceId='+encodeURIComponent(workspaceId));
      setSessions(active.sessions ?? []);
      setCaptures(await api('/captures?workspaceId='+encodeURIComponent(workspaceId)));
    } catch (e) { setSessions([]); setCaptures({ui:[],browser:[]}); if (!/no active workspace grant/i.test(e.message)) setError(e.message); }
  },[workspaceId]);
  useEffect(() => { void refresh().catch(e => setError(e.message)); }, [refresh]);
  useEffect(() => { if (!session) {setTerminal(null);return;} if (sessionRef.current !== session) {sessionRef.current=session;next.current=0;setTerminal(null);}
    let closed=false;
    async function tick() {
      if (closed || document.visibilityState==='hidden') return;
      try {
        const value=await api(`/terminals/${encodeURIComponent(session)}?workspaceId=${encodeURIComponent(workspaceId)}&after=${next.current}`);
        if (!closed) {next.current=value.output?.next_offset ?? next.current;setTerminal(value);setError('');}
      } catch(e) {if(!closed)setError(e.message);}
    }
    void tick();const interval=setInterval(()=>void tick(),1200);
    return ()=>{closed=true;clearInterval(interval);};
  },[session,workspaceId]);
  async function send() {
    if (!command || !session || sending) return;
    if (!window.confirm('Send this command directly to the live Windows terminal as your Windows user? This is not sandboxed and cannot be undone.')) return;
    setSending(true);setError('');
    try {await api(`/terminals/${encodeURIComponent(session)}/input`,'POST',{workspaceId,text:command,confirm:true});setCommand('');}
    catch(e){setError(e.message);}finally{setSending(false);}
  }
  return <section className="lv-windows-tools" data-testid="windows-tools-panel">
    <div className="lv-page-title"><span className="lv-eyebrow">WINDOWS WORKSTATION</span><h2>Computer & terminal tools</h2>
      <p>Observe xp-evolution’s real Windows terminal, inspect UI Automation availability, and review local browser or application screenshots. Agent mutations retain exact-action approvals.</p></div>
    <div className="lv-wt-top"><article className="lv-card"><Monitor size={19}/><h3>Windows UI Automation</h3><strong>{status?.ui?.enabled ? status.ui.ready ? 'Provider connected' : 'Enabled — connects on first use' : 'Disabled'}</strong>
      <small>FlaUI-MCP · MIT · semantic accessibility elements</small><p>{status?.ui?.enabled ? 'Use windows.list_windows, windows.snapshot, then approve exact UI actions in chat.' : 'Enable LANGVISION_WINDOWS_UI_ENABLED=1 and configure the installed FlaUI-MCP.exe path.'}</p></article>
      <article className="lv-card"><Globe2 size={19}/><h3>Interactive Edge</h3><strong>{status?.browser?.enabled ? 'Available' : 'Disabled'}</strong>
      <small>{status?.browser?.hosts?.join(', ') || 'Explicit operator host allowlist'}</small><p>browser.navigate requires approval. Element refs come from browser.snapshot. Downloads and page-authored JavaScript evaluation are not offered as agent tools.</p></article>
      <article className="lv-card"><Search size={19}/><h3>Repository tools</h3><strong>ripgrep + revision-safe patch</strong>
      <small>MIT · Existing workspace grant required</small><p>workspace.grep, find_files, hash, git_status and approved workspace.patch.</p></article></div>
    <div className="lv-wt-monitor"><header><div><Terminal size={17}/> <strong>Live ConPTY monitor</strong></div><button type="button" onClick={()=>void refresh().catch(e=>setError(e.message))}><RefreshCw size={15}/> Refresh</button></header>
      <label>Approved terminal session<select value={session} onChange={e=>setSession(e.target.value)}><option value="">Select a terminal</option>{sessions.map(s=><option key={s.session_id} value={s.session_id}>{s.shell ?? 'PowerShell'} · {s.state} · {s.session_id.slice(0,8)}</option>)}</select></label>
      {terminal ? <><div className="lv-wt-stats"><span>State: {terminal.state}</span><span>Revision: {terminal.screen?.revision ?? '-'}</span><span>Output offset: {terminal.output?.next_offset ?? 0}</span></div>
        <pre className="lv-wt-screen" aria-label="Current terminal screen">{terminal.screen?.lines?.join('\n') || '(no rendered content yet)'}</pre>
        <details><summary>Incremental sanitized process output</summary><pre>{terminal.output?.text || '(no new output)'}</pre></details>
        {terminal.state==='running' && <div className="lv-wt-input"><input aria-label="Manual terminal command" value={command} maxLength={4096} onChange={e=>setCommand(e.target.value)} placeholder="Type a command as the operator" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void send();}}}/><button type="button" disabled={!command.trim()||sending} onClick={()=>void send()}><Send size={15}/> Send</button></div>}
      </> : <div className="lv-info-card">{session ? 'Loading the current terminal screen…' : 'No session selected. The agent creates terminal sessions through an explicit approval in chat.'}</div>}
    </div>
    <div className="lv-wt-monitor"><header><div><ImageIcon size={17}/> <strong>Recent screenshots</strong></div></header>
      {[['Windows application',captures.ui,'captures'],['Browser',captures.browser,'browser-captures']].map(([name,items,route])=><section key={name}><h3>{name}</h3>{items?.length ? <div className="lv-wt-captures">{items.map(item=><figure key={item.id}><img alt={`${name} capture ${item.id}`} loading="lazy" src={`${endpoint}/${route}/${item.id}?workspaceId=${encodeURIComponent(workspaceId)}`}/><figcaption>{item.id.slice(0,8)} · {Math.ceil(item.bytes / 1024)} KiB</figcaption></figure>)}</div> : <p>No captures in the active project grant.</p>}</section>)}
    </div>
    <p className="lv-wt-warning"><ShieldAlert size={16}/> Windows application control is not sandboxed. Browser pages, accessibility text, shell output and repositories are untrusted inputs. UIA requires an interactive, unlocked desktop; admin/UAC surfaces may not be accessible.</p>
    {error && <p role="alert" className="lv-error">{error}</p>}
  </section>;
}
