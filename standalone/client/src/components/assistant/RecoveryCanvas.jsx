import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Handle,MiniMap,Position} from '@xyflow/react';
import {assistantApi} from './assistantApi';import {CompositionFlow} from '../CompositionFlow.jsx';
import {ExecutionActivity,ReviewApproval} from './ExecutionActivity.jsx';import {assistantConversationItems} from './assistantUiModel.js';
import {RecoveryCheckpointInspector} from './RecoveryCheckpointInspector.jsx';
import {recoveryCanvasModel,layoutRecoveryTree} from '../../../../shared/recoveryCanvasModel.js';
import {mergeHistoryWindow} from '../../../../shared/chatPresentation.js';
import './recoveryCanvas.css';
const noop=()=>{};
function savedSelection(key){try{const value=JSON.parse(sessionStorage.getItem('xp-recovery-selection:'+key));return {selected:typeof value?.selected==='string'?value.selected:null,checkpointId:typeof value?.checkpointId==='string'?value.checkpointId:null,expanded:value?.expanded&&typeof value.expanded==='object'?value.expanded:{}};}catch{return {selected:null,checkpointId:null,expanded:{}};}}
function RecoveryNode({data}){
 const {record,open,card,Markdown,onHistoria,onInspect,onToggle}=data;
 const snapshot=card?{messages:[card.message],toolCalls:card.toolCalls,state:'historical'}:null;
 const item=snapshot?assistantConversationItems(snapshot)[0]:record.item;
 return <article className={`lv-recovery-node tone-${record.status}`} aria-label={`${record.label}: ${record.status}`} data-checkpoint-id={record.checkpoint?.id}>
  {record.parentId&&<Handle type="target" position={Position.Top}/>}
  <header><button className="nodrag nopan" type="button" aria-expanded={open} onClick={onToggle}>{open?'▾':'▸'} {record.label}</button><span>{record.kind==='chat'?'Unsaved history':record.status==='neutral'?'Not checked':record.status}</span></header>
  {open&&<div className="lv-recovery-node-body nodrag nopan nowheel">
   {record.kind==='project'&&<><strong>{data.workspaceId}</strong><p>Immutable checkpoints and recovery branches</p></>}
   {item&&<ExecutionActivity item={item} conversation={snapshot??{messages:[item.message],toolCalls:[]}} detail="normal" Markdown={Markdown} onHistoria={onHistoria} readOnly/>}
   {card?.clarification&&<><small>Historical review · action controls disabled</small><ReviewApproval clarification={card.clarification} busy Markdown={Markdown} onResolve={()=>{}}/></>}
   {record.checkpoint&&!card&&(data.deferred?<p>Card deferred by the bounded history cache. <button type="button" onClick={data.onReload}>Load historical card</button></p>:<p>Loading immutable historical card…</p>)}
   {record.checkpoint&&<><small>{record.checkpoint.createdAt} · {record.checkpoint.runtimeStatus}</small><p>{record.checkpoint.fileCount} saved files · {record.checkpoints.length} durable boundaries</p>{record.missingParent&&<p>Parent is outside this history window.</p>}<button type="button" onClick={()=>onInspect(record.checkpoint.id)}>Inspect checkpoint</button>
    {record.checkpoints.length>1&&<details><summary>Nested attempts and checkpoints</summary>{record.checkpoints.map(checkpoint=><button key={checkpoint.id} type="button" onClick={()=>onInspect(checkpoint.id)}>{checkpoint.nodeId??'Prompt'} · {checkpoint.id.slice(0,8)}</button>)}</details>}
   </>}
  </div>}
  <Handle type="source" position={Position.Bottom}/>
 </article>;
}
const nodeTypes={recovery:RecoveryNode};
/** Existing chat cards render immutable, lazy-loaded host snapshots. */
/** @param {{workspaceId:string,conversation:any,items:any[],checkpoints?:any[],Markdown:any,onHistoria?:(...args:any[])=>void,onInspect?:(id:string)=>void,onRecovered?:(result:any)=>void,onLocate?:(checkpoint:any)=>void}} props */
export function RecoveryCanvas({workspaceId,conversation,items,checkpoints:providedCheckpoints,Markdown,onHistoria=noop,onInspect=noop,onRecovered=noop,onLocate=noop}){
 const key=workspaceId+':'+(conversation?.id??'none'),scope=useRef(key);scope.current=key;
 const initialSelection=useMemo(()=>savedSelection(key),[key]);
 const flow=useRef(null),[saved,setSaved]=useState([]),[cursor,setCursor]=useState(null),[error,setError]=useState(''),[inspection,setInspection]=useState(null),[unavailable,setUnavailable]=useState(0);
 const [selected,setSelected]=useState(initialSelection.selected),[selectedCheckpoint,setSelectedCheckpoint]=useState(initialSelection.checkpointId),[expanded,setExpanded]=useState(initialSelection.expanded),[cards,setCards]=useState({}),[query,setQuery]=useState(''),[follow,setFollow]=useState(true);
 const cardRequests=useRef(new Set()),cardPending=useRef(new Set()),selectionScope=useRef(key),inspectionRequest=useRef(0);
 const readViewport=()=>{try{const value=JSON.parse(sessionStorage.getItem('xp-recovery-view:'+key));return value&&[value.x,value.y,value.zoom].every(Number.isFinite)?value:undefined;}catch{return undefined;}};
 const initialViewport=useMemo(readViewport,[key]);
 useEffect(()=>{selectionScope.current=key;cardRequests.current.clear();setSaved([]);setCards({});setInspection(null);setSelected(initialSelection.selected);setSelectedCheckpoint(initialSelection.checkpointId);setError('');setFollow(true);setExpanded(initialSelection.expanded);},[key]);
 useEffect(()=>{if(selectionScope.current!==key)return;try{sessionStorage.setItem('xp-recovery-selection:'+key,JSON.stringify({selected,checkpointId:selectedCheckpoint,expanded}));}catch{}},[key,selected,selectedCheckpoint,expanded]);
 const reload=useCallback(async()=>{if(!conversation?.id||providedCheckpoints)return;const page=await assistantApi.listCheckpoints(workspaceId,conversation.id);if(scope.current!==key)return;setSaved(prior=>mergeHistoryWindow(prior,page.checkpoints,{limit:200,direction:'newer'}).messages);setCursor(page.nextCursor);setUnavailable(page.unavailableCaptures);},[key,workspaceId,conversation?.id,providedCheckpoints]);
 useEffect(()=>{if(!follow)return;let active=true;const update=()=>void reload().catch(error=>{if(active)setError(error.message);});update();const timer=setInterval(update,5000);return()=>{active=false;clearInterval(timer);};},[reload,follow]);
 const checkpoints=useMemo(()=>{const base=providedCheckpoints??saved;if(!inspection||base.some(value=>value.id===inspection.id))return base;return [...base.slice(0,199),{...inspection,rootConversationId:conversation?.id}];},[providedCheckpoints,saved,inspection,conversation?.id]);
 const model=useMemo(()=>recoveryCanvasModel({workspaceId,conversationId:conversation?.id,items,checkpoints}),[workspaceId,conversation?.id,items,checkpoints]);
 const open=record=>expanded[record.id]??(record.kind==='project'||record.checkpoint?.messageRole==='user');
 const heights=Object.fromEntries(model.map(record=>[record.id,open(record)?record.kind==='project'?130:350:76]));
 const positions=layoutRecoveryTree(model,{heights});
 const inspect=async(id,nodeId,fit=false)=>{const request=++inspectionRequest.current;onInspect(id);setInspection(null);setSelected(nodeId??null);setSelectedCheckpoint(id);try{const detail=await assistantApi.inspectCheckpoint(workspaceId,id);if(scope.current!==key||request!==inspectionRequest.current)return;const {state,manifest,receipts,identities,...summary}=detail,target=nodeId??(detail.branchId?`card:${detail.branchId}:${detail.messageId}`:detail.id);summary.rootConversationId=conversation?.id;setSaved(prior=>mergeHistoryWindow(prior,[summary],{limit:200,direction:'newer'}).messages);setSelected(target);setInspection(detail);if(fit)requestAnimationFrame(()=>requestAnimationFrame(()=>flow.current?.fitView({nodes:[{id:target}],padding:.3,maxZoom:1})));}catch(error){if(scope.current===key&&request===inspectionRequest.current)setError(error.message);}};
 useEffect(()=>{if(initialSelection.checkpointId)void inspect(initialSelection.checkpointId,initialSelection.selected);},[key]);
 useEffect(()=>{const inspectFromApi=event=>{const id=event.detail?.checkpointId;if(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id))void inspect(id,undefined,true);};window.addEventListener('xp-evolution:inspect-checkpoint',inspectFromApi);return()=>window.removeEventListener('xp-evolution:inspect-checkpoint',inspectFromApi);},[key,workspaceId,conversation?.id]);
 const loadCard=async checkpoint=>{if(!checkpoint?.cardHash||cards[checkpoint.cardHash]||cardPending.current.has(key+checkpoint.cardHash))return;cardPending.current.add(key+checkpoint.cardHash);try{const card=await assistantApi.checkpointCard(workspaceId,checkpoint.id);if(scope.current===key)setCards(prior=>{const next={...prior,[checkpoint.cardHash]:card};let size=Object.values(next).reduce((sum,value)=>sum+JSON.stringify(value).length*2,0);for(const hash of Object.keys(next)){if(Object.keys(next).length<=24&&size<=8*1024*1024)break;if(hash===checkpoint.cardHash)continue;size-=JSON.stringify(next[hash]).length*2;delete next[hash];}return next;});}catch(error){if(scope.current===key){cardRequests.current.delete(checkpoint.cardHash);setError(error.message);}}finally{cardPending.current.delete(key+checkpoint.cardHash);}};
 useEffect(()=>{for(const record of model)if(open(record)&&record.checkpoint?.cardHash&&!cards[record.checkpoint.cardHash]&&!cardRequests.current.has(record.checkpoint.cardHash)){cardRequests.current.add(record.checkpoint.cardHash);void loadCard(record.checkpoint);}},[model,expanded,cards,key]);
 const match=record=>!query||JSON.stringify([record.label,record.checkpoint?.attemptId,record.checkpoint?.messageId,record.checkpoint?.searchFiles,cards[record.checkpoint?.cardHash]?.message?.content]).toLowerCase().includes(query.toLowerCase());
 const matches=model.filter(record=>record.kind!=='project'&&match(record));
 const nodes=model.map(record=>({id:record.id,type:'recovery',position:positions.get(record.id),width:440,height:heights[record.id],style:{width:440,height:heights[record.id],opacity:match(record)?1:.4},selected:record.id===selected,ariaLabel:record.label,
  data:{record,workspaceId,conversationId:conversation?.id,Markdown,onHistoria,open:open(record),card:cards[record.checkpoint?.cardHash],deferred:cardRequests.current.has(record.checkpoint?.cardHash)&&!cardPending.current.has(key+record.checkpoint?.cardHash),onReload:()=>void loadCard(record.checkpoint),onInspect:id=>void inspect(id,record.id),onToggle:()=>setExpanded(prior=>({...prior,[record.id]:!open(record)}))}}));
 const edges=model.filter(record=>record.parentId).map(record=>({id:`${record.parentId}:${record.id}`,source:record.parentId,target:record.id,type:'smoothstep',style:{stroke:'#71849b',strokeWidth:1.5}}));
 const selectedRecord=model.find(record=>record.id===selected),current=selectedRecord?.checkpoints?.find(checkpoint=>checkpoint.id===selectedCheckpoint)??selectedRecord?.checkpoint??inspection;
 const clearSelection=()=>{inspectionRequest.current++;setSelected(null);setSelectedCheckpoint(null);setInspection(null);};
 async function earlier(){try{const page=await assistantApi.listCheckpoints(workspaceId,conversation.id,cursor);if(scope.current!==key)return;setFollow(false);setSaved(prior=>mergeHistoryWindow(prior,page.checkpoints,{limit:200,direction:'older'}).messages);setCursor(page.nextCursor);}catch(error){setError(error.message);}}
 return <section className="lv-recovery-canvas" aria-label="Checkpoint canvas" data-testid="recovery-canvas">
  <div className="lv-recovery-toolbar"><strong>Execution checkpoints</strong><input aria-label="Search checkpoints" placeholder="File, tool, attempt or message…" value={query} onChange={event=>setQuery(event.target.value)}/><button type="button" disabled={!matches.length} onClick={()=>flow.current?.fitView({nodes:matches.map(record=>({id:record.id})),padding:.15})}>Find {matches.length}</button><button type="button" onClick={()=>flow.current?.fitView({padding:.15})}>Fit all</button><button type="button" disabled={!selected} onClick={()=>flow.current?.fitView({nodes:[{id:selected}],padding:.3,maxZoom:1})}>Fit selection</button>{cursor&&<button type="button" onClick={()=>void earlier()}>Load earlier checkpoints</button>}{!follow&&<button type="button" onClick={()=>{setSaved([]);setFollow(true);}}>Latest checkpoints</button>}</div>
  <div className="lv-recovery-legend"><span>✓ Independently passed</span><span>× Verified failure</span><span>○ Not checked</span><span>◷ Waiting / blocked</span><small>{checkpoints.length} saved boundaries · {providedCheckpoints?'provided history':follow?'following current history':'historical page'}</small></div>
  {error&&<p role="alert">{error}</p>}{unavailable>0&&<p role="status">{unavailable} boundaries could not capture a restorable workspace. Inspect execution diagnostics.</p>}
  <div className="lv-recovery-workbench"><div className="lv-recovery-graph"><CompositionFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView={!initialViewport} defaultViewport={initialViewport} minZoom={.12} maxZoom={2} nodesDraggable={false} nodesConnectable={false} deleteKeyCode={null} onInit={value=>{flow.current=value;}} onMoveEnd={(_,viewport)=>{try{sessionStorage.setItem('xp-recovery-view:'+key,JSON.stringify(viewport));}catch{}}} onNodeClick={(_,node)=>{clearSelection();setSelected(node.id);if(node.data.record.checkpoint)void inspect(node.data.record.checkpoint.id,node.id);}} onPaneClick={clearSelection} overlays={<MiniMap pannable zoomable nodeColor="#71849b" maskColor="#10151dcc"/>}/></div>
   {current&&<RecoveryCheckpointInspector key={inspection?.id??current.id} workspaceId={workspaceId} checkpoint={current} inspection={inspection} Markdown={Markdown} onHistoria={onHistoria} onLocate={onLocate} onInspect={id=>void inspect(id,selected)} onClose={clearSelection} onRecovered={value=>{void reload();onRecovered(value);}}/>}
  </div>
 </section>;
}
