import React,{useCallback,useEffect,useState} from 'react';
import {BrainCircuit,GitBranch,GitPullRequest,ShieldCheck,BookOpen,FlaskConical,AlertTriangle,RefreshCw,Search,CheckCircle2,LockKeyhole} from 'lucide-react';
async function api(method,path,body){const response=await fetch(path,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const value=await response.json();if(!response.ok)throw new Error(value.error??`API error ${response.status}`);return value;}
const qs=id=>`?workspaceId=${encodeURIComponent(id)}`;
export function EvolutionPanel({workspaceId,onViewAgent}) {
 const [settings,setSettings]=useState({enabled:false,evaluatorConfigured:false});
 const [phaseState,setPhaseState]=useState(null);
 const [learnerCandidates,setLearnerCandidates]=useState([]);
 const [candidates,setCandidates]=useState([]),[experiences,setExperiences]=useState([]),[query,setQuery]=useState(''),[results,setResults]=useState(null);
 const [error,setError]=useState(''),[working,setWorking]=useState(false),[nodeId,setNodeId]=useState('reason'),[prompt,setPrompt]=useState('');
 const [mutationKind,setMutationKind]=useState('retune_prompt'),[edgeId,setEdgeId]=useState('answer'),[targetNodeId,setTargetNodeId]=useState('verify'),[newNodeId,setNewNodeId]=useState('reviewer'),[newEdgeId,setNewEdgeId]=useState('reviewer_exit');
 const refresh=useCallback(async()=>{
   const [a,b,c,d,e]=await Promise.all([api('GET','/api/evolution/settings'+qs(workspaceId)),api('GET','/api/evolution/candidates'+qs(workspaceId)),api('GET','/api/experiences'+qs(workspaceId)),api('GET','/api/evolution/learner-candidates'+qs(workspaceId)),api('GET','/api/evolution/phase'+qs(workspaceId))]);
   setSettings(a);setCandidates(b.candidates??[]);setExperiences(c.experiences??[]);setLearnerCandidates(d.candidates??[]);setPhaseState(e);
 },[workspaceId]);
 useEffect(()=>{let disposed=false;refresh().catch(err=>{if(!disposed)setError(err.message)});return()=>{disposed=true}},[refresh]);
 const run=async job=>{setError('');setWorking(true);try{await job();await refresh()}catch(error){setError(error.message)}finally{setWorking(false)}};
 return <section className="lv-evolution-page" data-testid="lv-evolution-studio">
   <header className="lv-evo-hero"><span className="lv-eyebrow"><GitPullRequest size={14}/> GRAPH LAB</span><h2>Experiment without risking the active agent</h2><p>Clone the pinned graph, test a candidate and compare evidence. Even a winning candidate goes to a draft for operator review, never straight into production.</p></header>
   <div className="lv-evo-grid"><section className="lv-evo-panel"><h3><BrainCircuit size={18}/> Self-evolution</h3>
     {phaseState&&<div aria-label="Evolution phase"><p>Phase: <strong>{phaseState.phase.mode}</strong> · revision {phaseState.phase.revision}{phaseState.phase.killed?' · stopped':''}</p>
      <p>Learner staging requires an independently reviewed phase gate. Advancement is unavailable until that evidence is installed.</p>
      <button disabled={working||phaseState.phase.killed} onClick={()=>void run(()=>api('POST','/api/evolution/phase',{workspaceId,next:'teacher',expectedRevision:phaseState.phase.revision,operatorConsent:true,killSwitch:true}))}>Stop evolution</button>
      {phaseState.phase.killed&&<button disabled={working} onClick={()=>void run(()=>api('POST','/api/evolution/phase',{workspaceId,next:'teacher',expectedRevision:phaseState.phase.revision,operatorConsent:true,resetKillSwitch:true}))}>Reset stop in teacher mode</button>}
      <details><summary>Phase audit</summary>{phaseState.audit.map(event=><p key={event.next.revision}>{event.at} · {event.reviewer} · {event.previous.mode} → {event.next.mode} · {event.reason}</p>)}</details>
     </div>}
     <label className="lv-evo-toggle"><input type="checkbox" checked={settings.enabled} disabled={working||phaseState?.phase.killed} onChange={event=>void run(()=>api('POST','/api/evolution/settings',{workspaceId,enabled:event.target.checked}))}/><strong>{settings.enabled?'Enabled for this project':'Disabled for this project'}</strong></label>
     <p className="lv-ex-note"><LockKeyhole size={14}/> Enabled means failure-triggered <strong>shadow proposals</strong> only. It never changes the current run, authorizes tools, or publishes a graph.</p>
     <p className={settings.evaluatorConfigured?'lv-ex-pass':'lv-ex-warning'}><FlaskConical size={15}/> {settings.evaluatorConfigured?'Isolated evaluation available':'No isolated evaluator installed. Proposals can be reviewed but cannot be promoted until scored.'}</p>
     <details><summary>Design a controlled shadow mutation</summary>
       <label>Mutation type<select value={mutationKind} onChange={e=>setMutationKind(e.target.value)}><option value="retune_prompt">Retune existing reasoning prompt</option><option value="insert_reasoning_node">Insert read-only reasoning node</option><option value="add_reasoning_route">Explore alternative reasoning route</option></select></label>
       {mutationKind !== 'insert_reasoning_node' && <label>Source reasoning node ID<input value={nodeId} onChange={e=>setNodeId(e.target.value)} placeholder="reason"/></label>}
       {mutationKind === 'insert_reasoning_node' && <><label>Existing success edge to split<input value={edgeId} onChange={e=>setEdgeId(e.target.value)}/></label>
         <label>Existing LLM template node ID<input value={nodeId} onChange={e=>setNodeId(e.target.value)}/></label>
         <label>New reasoning node ID<input value={newNodeId} onChange={e=>setNewNodeId(e.target.value)}/></label>
         <label>New outgoing edge ID<input value={newEdgeId} onChange={e=>setNewEdgeId(e.target.value)}/></label></>}
       {mutationKind === 'add_reasoning_route' && <><label>Destination reasoning node ID<input value={targetNodeId} onChange={e=>setTargetNodeId(e.target.value)}/></label>
         <label>New route ID<input value={newEdgeId} onChange={e=>setNewEdgeId(e.target.value)}/></label></>}
       <label>{mutationKind === 'add_reasoning_route' ? 'Why should the alternative route be explored?' : 'Proposed reasoning instructions'}<textarea value={prompt} rows={6} onChange={e=>setPrompt(e.target.value)} placeholder="Explain the evidence or a different recovery strategy; this is not an instruction to the active graph."/></label>
       <button type="button" disabled={!settings.enabled||working||!prompt.trim()} onClick={()=>void run(()=>api('POST','/api/evolution/candidates',{workspaceId,mutation:
         mutationKind==='retune_prompt'?{kind:mutationKind,nodeId,systemPrompt:prompt}:
         mutationKind==='insert_reasoning_node'?{kind:mutationKind,edgeId,prototypeNodeId:nodeId,newNodeId,newEdgeId,systemPrompt:prompt}:
           {kind:mutationKind,nodeId,targetNodeId,edgeId:newEdgeId,description:prompt}}))}>Create shadow candidate</button>
       <p>Every candidate must satisfy the graph validator. New nodes cannot obtain new tools or skip approval contracts. Review and evaluate before creating a draft.</p></details>
   </section>
   <section className="lv-evo-panel"><h3><GitBranch size={18}/> Saved candidates <button type="button" title="Refresh" aria-label="Refresh candidate list" onClick={()=>void run(refresh)}><RefreshCw size={14}/></button></h3>
     {candidates.length===0?<p className="lv-ex-note">No candidate graphs. Enable shadow evolution and retry a failed task, or propose a prompt experiment here.</p>:<div className="lv-evo-candidate-list">{candidates.map(c=><article key={c.id} className="lv-evo-candidate" data-state={c.status}>
       <div><GitPullRequest size={16}/><strong>{c.mutation.kind.replaceAll('_',' ')}</strong><small>{c.status}</small></div><p>{c.workflowId} · based on v{c.baseVersion}</p><code title={c.id}>{c.id.slice(0,23)}</code>
       {c.evaluation&&<p className={c.evaluation.better?'lv-ex-pass':'lv-ex-warning'}>Baseline {(c.evaluation.baselineScore*100).toFixed(1)}% → candidate {(c.evaluation.candidateScore*100).toFixed(1)}%. {c.evaluation.regressions.length} regressions.</p>}
       {c.status==='evaluated'&&c.evaluation?.better&&<button disabled={working} onClick={()=>void run(()=>api('POST',`/api/evolution/candidates/${encodeURIComponent(c.id)}/create-draft`,{workspaceId,expectedDraftVersion:0}))}><ShieldCheck size={14}/> Create reviewable draft</button>}
     </article>)}</div>}
   </section></div>
   <section className="lv-evo-panel"><h3><BrainCircuit size={18}/> Learner investigations</h3><p>Evidence-linked proposed graph/skill repairs. Staged only; no evaluation or activation authority.</p>
     {learnerCandidates.length===0?<p>No learner candidates recorded.</p>:learnerCandidates.map(c=><details key={c.candidateId}><summary>{c.candidateHash.slice(0,12)} · {c.edits.length} proposed edit(s)</summary><p>Diagnosis {c.diagnosisId}</p>{c.edits.map(e=><article key={e.kind+e.id}><strong>{e.kind}: {e.id}</strong><pre>{e.body}</pre></article>)}</details>)}
   </section>
   <section className="lv-evo-panel"><h3><BookOpen size={18}/> Experience library <small>Separate from skills and compact conversation memory</small></h3>
     <form className="lv-evo-search" onSubmit={e=>{e.preventDefault();void run(async()=>setResults((await api('GET',`/api/experiences/search${qs(workspaceId)}&query=${encodeURIComponent(query)}`)).results))}}>
       <input type="search" aria-label="Search past debugging experience" placeholder="Search observed failure, error, recovery…" value={query} onChange={e=>setQuery(e.target.value)}/><button disabled={!query.trim()||working}><Search size={14}/> Find experiences</button>
     </form>
     {(results??experiences).length===0?<p className="lv-ex-note">No verified experience receipts stored for this project yet.</p>:<div className="lv-evo-experiences">{(results??experiences).map(x=><article key={x.id}><div className="lv-ex-row"><CheckCircle2 size={15}/><strong>{x.kind.replaceAll('-',' ')}</strong><small>{x.toolName}</small></div><p>{x.diagnostic}</p>{x.resolution&&<blockquote>{x.resolution}</blockquote>}<small>{x.evidence.length} original tool receipt(s) · {x.conversationId}</small></article>)}</div>}
     <p className="lv-ex-note">Experiences are evidence-linked hypotheses for future debugging. Searching them never grants permissions or replays old commands.</p>
   </section>
   {error&&<p role="alert" className="lv-ex-error"><AlertTriangle size={15}/>{error}</p>}
 </section>;
}
