// Commands go to the connected visible UI; no direct agent submission here.
import fs from 'node:fs/promises';
import {digestJson} from '../server/deterministicHarness.js';
const args=process.argv.slice(2),urlOption=args[0]?.startsWith('--url=')?args.shift().slice(6):null;
const [command,id,value,count]=args;
const base=new URL(urlOption??process.env.XP_EVOLUTION_URL??'http://127.0.0.1:8780');
process.env.XP_EVOLUTION_URL=base.href.replace(/\/$/,'');
if(!['127.0.0.1','localhost','[::1]'].includes(base.hostname))throw new Error('Acceptance control is local only.');
async function request(path,body){const r=await fetch(new URL('/api/acceptance/'+path,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw new Error(data.error);return data;}
let result;
async function service(route){const response=await fetch(new URL('/api/'+route,base));const value=await response.json();if(!response.ok)throw new Error(value.error??'Local service request failed');return value;}
if(command==='service-status'){
 const ready=await service('ready'),runtime=await service('runtime/status').catch(()=>null),grant=await service('coding-workspace');
 result={ready:ready.ready,runtime,grants:(grant.roots??(grant.granted?[grant]:[])).map(({workspaceId,folderId,duration,expiresAt,write,terminal})=>({workspaceId,folderId,duration,expiresAt,write,terminal}))};
}
else if(command==='active-agent'){
 const catalog=await service('assistant/workflows?workspaceId='+encodeURIComponent(id));const active=catalog.workflows.find(workflow=>workflow.id===catalog.activeId);
 if(!active)throw new Error('No active saved agent');result={id:active.id,version:active.version,graphHash:digestJson(active.definition),budgets:active.definition.nodes.filter(node=>node.handler==='llm').map(node=>({id:node.id,maxModelCalls:node.settings.maxModelCalls,maxNoProgressCalls:node.settings.maxNoProgressCalls,maxRepeatedCalls:node.settings.maxRepeatedCalls}))};
}
else if(command==='records'){
 const filters=value?JSON.parse(value):{};const query=new URLSearchParams({workspaceId:id});
 for(const [key,item]of Object.entries(filters)){if(!['kind','runId','caseId','graphHash','nodeId','toolName','author','reviewer','failureSignature','from','to','cursor','limit'].includes(key))throw new Error('Unknown evidence filter: '+key);query.set(key,String(item));}
 const page=await service('evolution/evidence?'+query);
 result=count==='full'?page:{...page,records:page.records.map(entry=>({kind:entry.kind,id:entry.recordId,sha256:entry.sha256,author:entry.author,recordedAt:entry.recordedAt,...Object.fromEntries(['runId','caseId','nodeId','toolName','outcome','status','symptom','graphHash','sourceReceipt','sourceSpan'].filter(key=>entry.record[key]!==undefined).map(key=>[key,entry.record[key]]))}))};
}
else if(command==='watch'){
  process.env.XP_E2E_RUN=id;
  if(value==='--approve-tetris')process.env.XP_E2E_APPROVE_TETRIS='1';
  await import('../tests/tetris-acceptance.mjs');
}
else if(command==='sessions')result=await request('ui/sessions');
else if(command==='reconcile-cancel'){
 const status=await request('runs/'+id),command=status.commands.find(c=>c.kind==='cancel'&&c.status==='dispatched');
 if(!command||status.running||status.approval||!['interrupted','canceled'].includes(status.state))throw new Error('Only an uncertain Stop on an actually stopped execution can be reconciled.');
 const {sessions}=await request('ui/sessions');
 if(!sessions.some(s=>s.state?.visible&&!s.state.loading&&s.state.conversationId===status.conversationId&&Date.now()-Date.parse(s.state.at)<5000))throw new Error('Show the stopped conversation in the visible page first.');
 await request('ui/ack',{commandId:command.id,sessionId:command.uiSessionId,conversationId:status.conversationId,ok:false,phase:'operator-confirmed-stopped',error:'Original Stop acknowledgement was lost. Service and visible page confirm stopped. The uncertain command was not replayed.'});
 result={run:id,reconciled:true,originalCommand:command.id,outcome:'unacknowledged Stop marked failed after stopped-state verification; no UI action replayed'};
}
else if(command==='start')result=await request('runs',{workspaceId:id,prompt:await fs.readFile(value,'utf8')});
else if(command==='adopt')result=await request('runs',{workspaceId:id,conversationId:value});
else if(command==='status')result=await request('runs/'+id);
else if(command==='send')result=await request('runs/'+id+'/message',{prompt:await fs.readFile(value,'utf8')});
else if(command==='review')result=await request('runs/'+id+'/approval');
else if(command==='diagnostics')result=await request('runs/'+id+'/diagnostics'+(value?'?kind='+encodeURIComponent(value)+'&limit='+Math.max(1,Math.min(64,Number(count)||8)):''));
else if(command==='evidence')result=await request('runs/'+id+'/evidence');
else if(command==='usage')result=await request('runs/'+id+'/usage');
else if(command==='progress')result=await request('runs/'+id+'/progress');
else if(command==='approve'||command==='deny')result=await request('runs/'+id+'/decision',{clarificationId:value,response:command});
else if(command==='show'||command==='cancel')result=await request('runs/'+id+'/'+command,{});
else if(command==='checkpoint')result=await request('runs/'+id+'/checkpoint',{checkpointId:value});
else throw new Error('Usage: sessions | start PROJECT PROMPT_FILE | adopt PROJECT CONVERSATION | status RUN | review RUN | approve/deny RUN REVIEW_ID | show/cancel RUN');
if(['start','send','cancel','show','adopt','checkpoint'].includes(command))result={id:result.id,conversationId:result.conversationId,state:result.state,command:result.commands[0]};
if(command==='status')result={id:result.id,state:result.state,running:result.running,node:result.node?.nodeId,currentChange:result.currentChange,uiConnected:result.uiConnected,submissionObserved:result.submissionObserved,promptHash:result.promptHash,command:result.commands[0],receipts:result.toolReceipts,approval:result.approval,final:result.final};
if(command==='diagnostics')result={executionId:result.executionId,models:result.spans.filter(s=>s.kind==='model').slice(0,4),decisions:result.spans.filter(s=>s.kind==='decision'),failures:result.spans.filter(s=>s.status==='failed'),tools:result.toolReceipts};
if(command==='evidence'&&value==='compact')result={executionId:result.executionId,tasks:result.tasks.map(t=>({id:t.id,status:t.status,subtasks:t.subtasks?.map(s=>({id:s.id,status:s.status}))})),writes:result.receipts.filter(r=>r.name==='workspace.edit').map(({path,success,operation})=>({path,success,operation})),tests:result.receipts.filter(r=>r.name==='workspace.run').map(({success,exitCode,testSummary})=>({success,exitCode,testSummary}))};
if(command==='evidence'&&value==='failures')result={executionId:result.executionId,failures:result.receipts.filter(r=>r.status==='failed'||r.success===false).slice(-6)};
if(command==='evidence'&&value==='tools')result={executionId:result.executionId,tools:result.receipts.slice(-8)};
if(result!==undefined)console.log(JSON.stringify(result,null,2));
