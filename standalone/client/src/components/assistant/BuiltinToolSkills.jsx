import React,{useEffect,useState} from 'react';
async function api(path='',method='GET',body){
  const response=await fetch('/api/builtin-tool-skills'+path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json();if(!response.ok)throw new Error(data.error??'Skill operation failed.');return data;
}
export function BuiltinToolSkills(){
  const [skills,setSkills]=useState([]),[id,setId]=useState(''),[body,setBody]=useState(''),[reason,setReason]=useState(''),[history,setHistory]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const selected=skills.find(s=>s.id===id);
  const refresh=async()=>{const data=await api();setSkills(data.skills);setId(current=>data.skills.some(s=>s.id===current)?current:data.skills[0]?.id??'');};
  useEffect(()=>{void refresh().catch(e=>setError(e.message));},[]);
  useEffect(()=>{let active=true;setBody(selected?.body??'');setReason('');setHistory([]);if(id)void api('/'+encodeURIComponent(id)+'/history').then(v=>{if(active)setHistory(v.revisions);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[id,selected?.revision]);
  async function save(){if(!selected||busy)return;setBusy(true);setError('');try{const saved=await api('/'+encodeURIComponent(id),'PUT',{body,reason,expectedRevision:selected.revision,expectedFactoryHash:selected.factoryHash});setSkills(current=>current.map(s=>s.id===id?saved:s));}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function activate(revision){if(!selected||busy)return;setBusy(true);setError('');try{const saved=await api('/'+encodeURIComponent(id)+'/activate','POST',{revision,expectedFactoryHash:selected.factoryHash,expectedActiveRevision:selected.activeRevision});setSkills(current=>current.map(s=>s.id===id?saved:s));}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <section className="lv-card lv-builtin-editor"><h2>Built-in tool skills</h2><p>Every registered built-in has a contract-derived skill. Edited revisions are saved for review. Activate a revision for future executions; existing runs retain their pinned copy.</p>
    <label>Tool skill<select value={id} disabled={busy} onChange={e=>setId(e.target.value)}>{skills.map(s=><option key={s.id} value={s.id}>{s.id} · r{s.revision}</option>)}</select></label>
    {selected&&<><p>Risk: {selected.risk} · Active r{selected.activeRevision} · Factory contract {selected.factoryHash.slice(0,12)} {selected.staleFactory?'· Factory changed; review required':''}</p><label>Instructions<textarea value={body} onChange={e=>setBody(e.target.value)}/></label><label>Revision reason<input value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" disabled={busy||!reason.trim()||!body.trim()||body===selected.body} onClick={()=>void save()}>Save new revision</button><button type="button" disabled={busy} onClick={()=>setBody(selected.factoryBody)}>Restore factory into draft</button><button type="button" disabled={busy||selected.staleFactory||selected.activeRevision===selected.revision} onClick={()=>void activate(selected.revision)}>Activate saved revision for future runs</button><button type="button" disabled={busy||selected.activeRevision===0} onClick={()=>void activate(0)}>Activate factory</button><details><summary>Prior revisions</summary>{history.map(r=><p key={r.revision}>r{r.revision} · {r.reason} <button type="button" onClick={()=>setBody(r.body)}>Restore into draft</button></p>)}</details></>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
