import { SkillsLibrary } from './ProjectRail.jsx';
import { BuiltinToolSkills } from './BuiltinToolSkills.jsx';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpenCheck, BookMarked, Search, FolderSearch, Layers3, Download, ShieldCheck, ShieldAlert, CircleCheck,
  ChevronDown, ExternalLink, GitBranch, Check, Sparkles, FileText, PencilLine, History, Fingerprint, AlertTriangle, LoaderCircle } from 'lucide-react';
const base='/api/skill-catalog';
async function api(url,method='GET',data){
  const response=await fetch(base+url,{method,headers:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  const value=await response.json();if(!response.ok)throw new Error(value.error||`Request failed (${response.status}).`);return value;
}
const fmt=n=>Number(n||0).toLocaleString();
const age=v=>{try{return new Date(v).toLocaleDateString()}catch{return ''}};
export function SkillLibraryPanel({workspaceId}){
  const [sources,setSources]=useState({available:[],registered:[]});
  const [results,setResults]=useState([]),[counts,setCounts]=useState({}),[query,setQuery]=useState(''),[source,setSource]=useState(''),[onlyEnabled,setOnlyEnabled]=useState(false);
  const [selected,setSelected]=useState(null),[knowledge,setKnowledge]=useState(''),[reason,setReason]=useState('Project-specific verified workflow knowledge');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [loaded,setLoaded]=useState(null),[referencePath,setReferencePath]=useState('references/README.md');
  const [evidence,setEvidence]=useState([]),[sourceOpen,setSourceOpen]=useState(false);const current=useRef(0);
  const [revisions,setRevisions]=useState([]),[suggestions,setSuggestions]=useState([]);
  useEffect(()=>{let canceled=false;setRevisions([]);
    if(selected?.id)void api(`/projects/${encodeURIComponent(workspaceId)}/revisions?id=${encodeURIComponent(selected.id)}`).then(v=>{if(!canceled)setRevisions(v.revisions??[])}).catch(()=>{});
    return()=>{canceled=true};
  },[workspaceId,selected?.id,selected?.projectRevision]);
  useEffect(()=>{let canceled=false;setSuggestions([]);
    void api(`/projects/${encodeURIComponent(workspaceId)}/suggestions`).then(v=>{if(!canceled)setSuggestions(v.suggestions??[])}).catch(()=>{});
    return()=>{canceled=true};
  },[workspaceId]);
  const refresh=useCallback(async(q=query,s=source,e=onlyEnabled)=>{
    const seq=++current.current;
    const [catalog,sourceData]=await Promise.all([
      q.trim().length>=2?api(`/projects/${encodeURIComponent(workspaceId)}/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(s)}&enabled=${e?'1':'0'}&limit=40`):
        api(`/projects/${encodeURIComponent(workspaceId)}?enabled=${e?'1':'0'}&limit=100`),
      api('/sources')]);
    if(seq!==current.current)return;
    setResults(catalog.items??[]);setCounts(catalog.counts??counts);setSources(sourceData);
  },[workspaceId,query,source,onlyEnabled]);
  useEffect(()=>{setSelected(null);setQuery('');setError('');void api(`/projects/${encodeURIComponent(workspaceId)}`).then(v=>setCounts(v.counts??{})).catch(()=>{});},[workspaceId]);
  useEffect(()=>{const token=setTimeout(()=>{void refresh().catch(e=>setError(e.message));},260);return()=>clearTimeout(token)},[refresh]);
  useEffect(()=>{void api(`/projects/${encodeURIComponent(workspaceId)}/usage?limit=30`).then(v=>setEvidence(v.events??[])).catch(()=>{});},[workspaceId]);
  async function run(key,action){if(busy)return;setBusy(key);setError('');setNotice('');try{const result=await action();setNotice(result?.warning||result?.notice||'Skill catalog updated.');
    await refresh();const v=await api(`/projects/${encodeURIComponent(workspaceId)}`);setCounts(v.counts??{});
  }catch(e){setError(e.message)}finally{setBusy('')}}
  const choose=item=>{setSelected(item);setLoaded(null);setKnowledge(item?.projectAppendix??'');setReason('Documented project-specific coding practice');};
  async function showEnabled(item){return api(`/entries/preview?id=${encodeURIComponent(item.id)}`);}
  return <main className="lv-sk-page" data-testid="skill-studio">
    <BuiltinToolSkills/>
    <header className="lv-sk-hero"><span className="lv-sk-eyebrow"><BookOpenCheck size={16}/> AGENT KNOWLEDGE ENGINE · V10</span>
      <h1>Skill Atlas</h1><p>Search publisher metadata and inspect pinned instructions. License recognition does not establish safety or quality; review each skill before enabling it for this project.</p>
      <div className="lv-sk-stats"><span><strong>{fmt(counts.discovered)}</strong><small>Discovered</small></span><span><strong>{fmt(counts.hydrated)}</strong><small>License-verified</small></span><span><strong>{fmt(counts.enabled)}</strong><small>Enabled here</small></span></div>
    </header>
    <div className="lv-sk-search"><Search size={19}/><input aria-label="Search skill library" autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search Playwright, powershell, react testing, git recovery, python…"/>
      {busy&&<LoaderCircle size={17} className="lv-sk-spinner" aria-label="Working"/>}</div>
    <div className="lv-sk-toolbar"><label>Publisher <select value={source} onChange={e=>setSource(e.target.value)}><option value="">All sources</option>{sources.available.map(x=><option key={x.id} value={x.id}>{x.publisher}</option>)}</select></label>
      <label className="lv-sk-checked"><input type="checkbox" checked={onlyEnabled} onChange={e=>setOnlyEnabled(e.target.checked)}/> Enabled in this project</label>
      <button className="lv-sk-source-button" onClick={()=>setSourceOpen(x=>!x)} aria-expanded={sourceOpen}><Layers3 size={15}/> Source registry <ChevronDown size={14}/></button></div>
    {sourceOpen&&<section className="lv-sk-source-grid" aria-label="Skill sources">{sources.available.map(item=>{const known=sources.registered.find(x=>x.id===item.id);return <div className="lv-sk-source" key={item.id}><span><GitBranch size={16}/><strong>{item.publisher}</strong></span><small>{item.owner}/{item.repo}</small><small>{known?`${known.discoveredCount} indexed · ${known.commit?.slice(0,9)}`:'Not indexed'}</small>
      <button disabled={!!busy} onClick={()=>void run(item.id,async()=>{const v=await api(`/sources/${item.id}/discover`,'POST',{});return {notice:`Indexed ${v.source.discoveredCount} paths from pinned ${v.source.commit.slice(0,9)}. No content was executed.`};})}><Download size={13}/>{known?'Refresh metadata':'Discover skills'}</button></div>})}</section>}
    <div className="lv-sk-columns"><section className="lv-sk-results" aria-label="Search results"><header><strong><FolderSearch size={16}/> Catalog matches</strong><small>{fmt(results.length)} shown · fuzzy + full-text</small></header>
      {results.map(item=><button key={item.id} type="button" onClick={()=>choose(item)} className={`lv-sk-result ${selected?.id===item.id?'is-selected':''}`} data-status={item.status}>
        <span className="lv-sk-result-top"><BookMarked size={18}/><strong>{item.name}</strong>{item.enabled&&<CircleCheck size={15} className="lv-sk-enabled"/>}</span>
        <span className="lv-sk-description">{item.description}</span><span className="lv-sk-details"><small>{item.sourceId}</small><small>{item.status==='active'?'Imported text':'Metadata only'}</small>{item.score!=null&&<small>{item.reason} · {item.score} pts</small>}</span></button>)}
      {!results.length&&<div className="lv-sk-empty">{query?'No indexed matches yet. Add publishers, or try broader terms.':'Discover publishers to populate the catalog. Thousands of entries can be indexed without loading their bodies.'}</div>}
    </section>
    <section className="lv-sk-inspector" aria-label="Selected skill inspector">{selected?<>
      <header><span className="lv-sk-eyebrow"><Fingerprint size={14}/> VERSIONED KNOWLEDGE</span><h2>{selected.name}</h2><p>{selected.description}</p></header>
      <div className="lv-sk-meta"><span><GitBranch size={14}/> {selected.sourceId}</span><span><ShieldCheck size={14}/> {selected.license||'Not verified'}</span><span>{selected.status==='active'?`v${selected.revision}`:'Not imported'}</span></div>
      <div className="lv-sk-provenance"><strong>Provenance</strong><small>{selected.path}</small>{selected.commit&&<code>{selected.commit.slice(0,13)} · SHA256 {selected.sha256?.slice(0,14)}</code>}
        {selected.licenseProof&&<small>License: <a href={selected.licenseProof} target="_blank" rel="noreferrer noopener">View publisher evidence <ExternalLink size={11}/></a></small>}</div>
      {selected.status!=='active'?<div className="lv-sk-import"><p><ShieldAlert size={15}/> Metadata is indexed. Before a skill can run as guidance, import its exact pinned instructions and verify its license.</p>
        <button disabled={!!busy} className="lv-sk-primary" onClick={()=>void run('hydrate',async()=>{const result=await api('/entries/hydrate','POST',{skillId:selected.id});choose({...result.skill,enabled:false});return result;})}><Download size={15}/> Verify and import SKILL.md</button></div>:
      <div className="lv-sk-import"><label className="lv-sk-checked"><input type="checkbox" checked={!!selected.enabled} disabled={!!busy} onChange={e=>void run('enable',async()=>{const v=await api(`/projects/${workspaceId}/configure`,'POST',{skillId:selected.id,enabled:e.target.checked,reason:e.target.checked?'User enabled reviewed skill':'User disabled skill'});choose({...selected,enabled:v.enabled,projectRevision:v.revision});return {notice:v.enabled?'Enabled in this project':'Disabled in this project'}})}/> Enabled for agent use</label>
      <button disabled={!!busy} onClick={()=>void run('inspect',async()=>{const v=await showEnabled(selected);setLoaded(v);return {notice:`Previewing upstream revision ${v.revision} for operator review. Project enablement is unchanged.`};})}><FileText size={14}/> Preview instructions before enabling</button></div>}
      {loaded&&<details className="lv-sk-loaded" open><summary><FileText size={15}/> Operator instruction preview · revision {loaded.revision}</summary>
        <p>Read-only text from the selected pinned version. Tool permissions are managed separately.</p><pre>{loaded.content}</pre></details>}
      {selected.status==='active'&&<details className="lv-sk-reference"><summary><FileText size={14}/> Import a pinned text reference (optional)</summary>
        <label>Reference path within skill folder<input value={referencePath} onChange={e=>setReferencePath(e.target.value)} placeholder="references/testing.md"/></label>
        <button disabled={!!busy} onClick={()=>void run('reference',async()=>{const v=await api('/entries/reference','POST',{skillId:selected.id,relativePath:referencePath});return {notice:`Text reference imported: ${v.relativePath} · SHA256 ${v.sha256.slice(0,12)}`};})}>Import text-only reference</button>
      </details>}
      <section className="lv-sk-notes"><h3><PencilLine size={16}/> Project knowledge addendum</h3><p>A versioned, human-reviewed layer above upstream instructions. It never changes the publisher's SKILL.md or grants tools.</p>
        <textarea rows={7} value={knowledge} maxLength={12000} placeholder="Add project-specific facts, coding conventions, tested commands, references to verified experiences…" onChange={e=>setKnowledge(e.target.value)}/>
        <label>Change rationale <input value={reason} maxLength={200} onChange={e=>setReason(e.target.value)}/></label>
        <button className="lv-sk-primary" disabled={!selected.enabled||!!busy||!reason.trim()} onClick={()=>void run('notes',async()=>{const v=await api(`/projects/${workspaceId}/configure`,'POST',{skillId:selected.id,appendix:knowledge,reason,expectedRevision:selected.projectRevision??0});choose({...selected,projectRevision:v.revision,projectAppendix:v.appendix});return {notice:`Knowledge revision ${v.revision} saved. Existing execution versions remain pinned.`};})}><Check size={14}/> Save reviewed knowledge</button>
        <details><summary>Knowledge revisions and rollback</summary>{revisions.map(r=><p key={r.revision}>Revision {r.revision} · {r.reason} <button disabled={!!busy||r.revision===selected.projectRevision||!reason.trim()} onClick={()=>void run('rollback',async()=>{const v=await api(`/projects/${workspaceId}/rollback`,'POST',{skillId:selected.id,revision:r.revision,expectedRevision:selected.projectRevision??0,reason});choose({...selected,enabled:v.enabled,projectAppendix:v.appendix,projectRevision:v.revision});return {notice:`Restored revision ${r.revision} as new revision ${v.revision}.`};})}>Restore as new revision</button></p>)}</details>
        <details><summary>Experience suggestions · review required</summary><p>Receipt-backed experience remains untrusted. Adding a suggestion edits this draft only; review it before saving.</p>{suggestions.map(s=><p key={s.id}>{s.text}<button disabled={!!busy} onClick={()=>setKnowledge(current=>[current,`Proposed experience ${s.id}: ${s.text}\nEvidence: ${s.evidence.join(', ')}`].filter(Boolean).join('\n\n'))}>Add to draft</button></p>)}</details>
      </section>
    </>:<div className="lv-sk-empty"><BookOpenCheck size={28}/><strong>Select a skill</strong><p>Inspect its publisher, license, pinned revision, usage and project-specific knowledge.</p></div>}</section></div>
    <details className="lv-sk-history"><summary><History size={16}/> Skill retrieval and knowledge changes <small>{evidence.length} recorded events</small></summary><div>{evidence.map(e=><article key={e.id}><span>{e.event==='read'?<BookOpenCheck size={14}/>:e.event==='search'?<Search size={14}/>:<PencilLine size={14}/>}</span><strong>{e.event}</strong><span>{e.skillId||e.query||'catalog'}</span><time>{age(e.at)}</time></article>)}</div></details>
    {error&&<div className="lv-sk-alert" role="alert"><AlertTriangle size={17}/>{error}</div>}{notice&&<div className="lv-sk-notice" role="status"><Check size={17}/>{notice}</div>}
    <details className="lv-sk-local-import"><summary><FolderSearch size={16}/> Local SKILL.md folders and project-authored skills</summary><SkillsLibrary workspaceId={workspaceId}/></details>
    <footer className="lv-sk-footer">External skills are untrusted instructions. Imported scripts, MCP permissions and executable assets are never activated by this catalog.</footer>
  </main>;
}
export function SkillTimelineActivity({message,onHistoria}){
  const p=message?.payload??{};const kind=p.skillEvent??'read';const search=kind==='search';
  const Icon=search?Search:BookOpenCheck;
  return <article className="lv-sk-timeline-event" data-testid="skill-timeline-event"><span className="lv-sk-event-icon"><Icon size={17}/></span><div><strong>{search?'Searched skill knowledge':`Loaded skill · ${p.skillName||p.skillId||'approved instructions'}`}</strong>
    <p>{search?`${p.count??0} relevant skills · ${p.query||''}`:`Pinned v${p.revision??'?'} · ${p.tokens??0} approximate tokens · project scope`}</p>
    {Array.isArray(p.matches)&&p.matches.length>0&&<details><summary>Matching skills · {p.matches.length}</summary><ol>{p.matches.slice(0,8).map(s=><li key={s.id}><span>{s.name||s.id}</span><small>{s.reason} · {s.score}</small></li>)}</ol></details>}
    {p.userMessageId&&<button type="button" onClick={()=>onHistoria(undefined,p.userMessageId)}>Inspect in Historia <ExternalLink size={12}/></button>}</div>
    <span className="lv-sk-chip"><Sparkles size={12}/> Knowledge</span></article>;
}
export function SkillExecutionEvidence({workspaceId,executionId}){
  const [events,setEvents]=useState([]);
  useEffect(()=>{if(!workspaceId||!executionId)return;let active=true;
    api(`/projects/${encodeURIComponent(workspaceId)}/usage?executionId=${encodeURIComponent(executionId)}&limit=160`)
      .then(data=>{if(active)setEvents(data.events??[])}).catch(()=>{});
    return()=>{active=false}},[workspaceId,executionId]);
  if(!events.length)return null;
  return <details className="lv-sk-historia" data-testid="historia-skills"><summary><BookOpenCheck size={16}/> Skill retrieval · {events.length} recorded event{events.length===1?'':'s'}</summary>
    <div>{events.map(e=><article key={e.id}><span>{e.event==='read'?<BookOpenCheck size={15}/>:<Search size={15}/>}</span><div><strong>{e.event==='read'?`Skill loaded: ${e.skillId}`:e.event==='search'?`Search: ${e.query}`:e.event}</strong>
      {e.detail?.sha256&&<small>SHA256 {e.detail.sha256.slice(0,16)} · v{e.detail.revision} · {e.detail.tokens} tokens</small>}
      {e.detail?.returned&&<small>{e.detail.returned.map(x=>`${x.id} (${x.score})`).join(' · ')}</small>}
      <small>{e.at} · request {e.requestId||'n/a'}</small></div></article>)}</div></details>;
}
