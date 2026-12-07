/** Canvas view model: one node per actual chat activity or persisted attempt.
 * Never infer successful verification from a tool's completion or a chat reply. */
export function recoveryCanvasModel({workspaceId,conversationId,items=[],checkpoints=[]}) {
  const rootId=`project:${workspaceId}:${conversationId??'none'}`;
  const nodes=[{id:rootId,parentId:null,kind:'project',label:'Project / conversation',status:'neutral'}];
  const seen=new Set([rootId]); const byMessage=new Map();
  for(const c of checkpoints){if(c.workspaceId!==workspaceId||c.conversationId!==conversationId&&c.rootConversationId!==conversationId)continue;if(!c.id||seen.has(c.id))throw new Error('Duplicate checkpoint');seen.add(c.id);const a=byMessage.get(c.messageId)??[];a.push(c);byMessage.set(c.messageId,a);}
  // Journal ancestry takes precedence; current chat is not evidence for historical branches.
  const groups=new Map(),source=new Map(),aliases=new Map();
  for(const records of byMessage.values())for(const c of records){source.set(c.id,c);const key=c.branchId?JSON.stringify([c.branchId,c.messageId]):c.id;const group=groups.get(key)??[];group.push(c);groups.set(key,group);}
  for(const records of groups.values()){records.sort((a,b)=>(a.sequence??0)-(b.sequence??0));const primary=records.at(-1),cardId=primary.branchId?`card:${primary.branchId}:${primary.messageId}`:primary.id;for(const record of records)aliases.set(record.id,cardId);}
  for(const records of groups.values()){
    const c=records.at(-1);let parent=c.parentId;const visited=new Set([c.id]);
    while(parent&&aliases.get(parent)===aliases.get(c.id)){if(visited.has(parent))throw new Error('Cyclic recovery ancestry');visited.add(parent);parent=source.get(parent)?.parentId;}
    nodes.push({id:aliases.get(c.id),parentId:aliases.get(parent)??parent??rootId,kind:'checkpoint',label:c.messageRole==='user'?'User prompt':c.nodeId??'Agent activity',status:c.status??'neutral',checkpoint:c,checkpoints:records});
  }
  let previous=rootId;
  for(const item of items){if(!item?.id)continue;const records=byMessage.get(item.id);if(records?.length){previous=aliases.get(records.at(-1).id);continue;}
    const id=`chat:${item.id}`;if(seen.has(id))continue;seen.add(id);nodes.push({id,parentId:previous,kind:'chat',label:item.message?.role==='user'?'User prompt':'Chat activity',status:'neutral',item});previous=id;}
  const known=new Set(nodes.map(n=>n.id));
  return nodes.map(n=>n.parentId&&!known.has(n.parentId)?{...n,parentId:rootId,missingParent:true}:n);
}
/** Fixed card dimensions keep layout stable on expand; inner card scrolls, not the graph. */
export function layoutRecoveryTree(records,{width=440,height=330,gapX=80,gapY=70,heights={}}={}) {
  const children=new Map(),positions=new Map(),visiting=new Set();
  for(const n of records){const siblings=children.get(n.parentId)??[];siblings.push(n);children.set(n.parentId,siblings);}
  let nextColumn=0;const levels=new Map(),depths=new Map();
  function visit(n,depth){if(visiting.has(n.id)||positions.has(n.id))throw new Error('Invalid recovery topology');visiting.add(n.id);levels.set(depth,Math.max(levels.get(depth)??0,heights[n.id]??height));depths.set(n.id,depth);const list=children.get(n.id)??[];const cols=list.map(c=>visit(c,depth+1));const col=cols.length?(cols[0]+cols.at(-1))/2:nextColumn++;positions.set(n.id,{x:col*(width+gapX),y:0});visiting.delete(n.id);return col;}
  for(const r of children.get(null)??[])visit(r,0);
  if(positions.size!==records.length)throw new Error('Disconnected or cyclic recovery topology');
  const offsets=new Map();let offset=0;for(const [depth,size]of [...levels].sort((a,b)=>a[0]-b[0])){offsets.set(depth,offset);offset+=size+gapY;}for(const [id,position]of positions)position.y=offsets.get(depths.get(id));
  return positions;
}
