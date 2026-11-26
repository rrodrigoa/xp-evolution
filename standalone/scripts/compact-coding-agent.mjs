import {compactCodingDefinition} from '../shared/compactCodingAgent.js';
const workspaceId=process.argv[2];
if(!workspaceId)throw new Error('Usage: node scripts/compact-coding-agent.mjs PROJECT_ID [--apply]');
const base=new URL(process.env.XP_EVOLUTION_URL??'http://127.0.0.1:8780');
if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname))throw new Error('Local service required.');
async function api(route,body,method=body?'POST':'GET'){const r=await fetch(new URL('/api/assistant/'+route,base),{method,headers:{'content-type':'application/json'},body:body?JSON.stringify({workspaceId,...body}):undefined});const v=await r.json();if(!r.ok)throw new Error(v.error??JSON.stringify(v));return v;}
const catalog=await api('workflows?workspaceId='+encodeURIComponent(workspaceId));
const source=catalog.workflows.find(w=>w.id===catalog.activeId);
const definition=compactCodingDefinition(source.definition);definition.name='xp-evolution Compact Coding';
const check=await api('workflows/'+source.id+'/validate',{definition});
if(!check.valid)throw new Error(JSON.stringify(check.diagnostics));
if(!process.argv.includes('--apply'))console.log(JSON.stringify({valid:true,nodes:definition.nodes.length,source:source.id,apply:'Pass --apply to create and activate a separate agent. Existing revisions and drafts are retained.'}));
else{
 const updating=source.definition.name==='xp-evolution Compact Coding';
 if(updating&&source.draftVersion&&!source.draftMatchesPublished)throw new Error('An unpublished compact-agent draft exists. Review it before applying another upgrade.');
 const saved=updating?await api('workflow-drafts/'+source.id,{definition,expectedDraftVersion:source.draftVersion},'PUT'):await api('workflows',{definition});
 const active=await api('workflows/'+saved.id+'/activate',updating?{expectedDraftVersion:saved.draftVersion}:{});
 console.log(JSON.stringify({id:active.id,version:active.version,workspaceId,previousAgent:catalog.activeId,previousVersion:catalog.activeVersion}));
}
