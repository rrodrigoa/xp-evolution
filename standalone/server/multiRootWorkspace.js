import {AsyncLocalStorage} from 'node:async_hooks';
import {createCodingWorkspace} from './codingWorkspace.js';
const denied=message=>Object.assign(new Error(message),{code:'FOLDER_GRANT_DENIED',status:403});
/** Server-owned per-folder leases. Folder selection is never an authorization grant. */
export function createMultiRootWorkspace(options={}){
 const leases=new Map(),scope=new AsyncLocalStorage(),template=createCodingWorkspace(options);
 const recentRevocations=[];
 const event=(item,reason,error=null)=>{
  const value={workspaceId:item.project,folderId:item.folderId,reason,duration:item.duration,expiresAt:item.expiresAt,at:new Date().toISOString()};
  if(reason!=='granted'){recentRevocations.unshift(value);if(recentRevocations.length>32)recentRevocations.length=32;}
  options.onLeaseEvent?.({...value,error});
 };
 const live=()=>{for(const [id,item] of leases){const status=item.workspace.status();if(!status.granted){item.workspace.revoke();leases.delete(id);event(item,status.reason??'expired');}}return [...leases.values()];};
 function select(args={},context){
  const bound=scope.getStore();
  const project=context?.identity?.workspaceId??bound?.project;
  const folderId=args.folderId??bound?.folderId;
  const choices=live().filter(item=>!project||item.project===project);
  const checked=item=>{try{item.workspace.tools.find(t=>t.name==='workspace.list').revision();return item;}catch(error){broker.revoke(item.folderId,'invalid-root',error.message);throw denied('Folder root changed or expired.');}};
  const expired=recentRevocations.find(item=>(!project||item.workspaceId===project)&&(!folderId||item.folderId===folderId));
  if(folderId){const item=choices.find(x=>x.folderId===folderId);if(!item)throw denied(expired?.reason==='expired'?'The one-hour folder grant expired. Grant access again with the desired duration.':expired?.reason==='invalid-root'?'Folder root changed or expired. Grant access again.':'Folder grant absent or belongs to another project.');return checked(item);}
  if(choices.length!==1)throw denied(choices.length?'Choose an explicit folderId: '+choices.map(x=>x.folderId).join(', '):'No folder is granted for this project.');
  return checked(choices[0]);
 }
 const publicLease=item=>({...item.workspace.status(),folderId:item.folderId});
 const broker={
  grant(root,write,terminal=false,project='default',folderId,leaseOptions={}){
   const workspace=createCodingWorkspace(options);const granted=workspace.grant(root,write,terminal,project,leaseOptions);
   if(!folderId){broker.revoke();folderId='legacy';}
   else for(const item of live())if(item.project!==project)broker.revoke(item.folderId);
   broker.revoke(folderId,'replaced');const item={workspace,project,folderId,duration:granted.duration,expiresAt:granted.expiresAt};leases.set(folderId,item);event(item,'granted');return publicLease(item);
  },
  revoke(folderId,reason='revoked',error=null){for(const [id,item] of leases)if(!folderId||folderId===id){item.workspace.revoke();leases.delete(id);event(item,reason,error);}},
  revokeProject(project,reason='project-switch'){for(const item of [...leases.values()])if(item.project===project)broker.revoke(item.folderId,reason);},
  status(){const bound=scope.getStore();if(bound){try{return publicLease(select({}, {identity:{workspaceId:bound.project}}));}catch{return {granted:false};}}
   const roots=live().map(publicLease),recent=recentRevocations.map(value=>({...value}));return roots.length===1?{...roots[0],roots,recentRevocations:recent}:roots.length?{granted:true,workspaceId:roots[0].workspaceId,ambiguous:true,roots,recentRevocations:recent}:{granted:false,roots:[],recentRevocations:recent};},
  authorization(args,context){return publicLease(select(args,context));},
  verificationSnapshot(args,context){const item=select(args,context);return {...item.workspace.verificationSnapshot(),folderId:item.folderId,workspaceId:item.project};},
  verificationSignal(args,context){return select(args,context).workspace.verificationSignal();},
  manifestSnapshot(workspaceId){
   const roots=live().filter(item=>item.project===workspaceId);
   if(!roots.length)return {available:false,reason:'no-granted-roots',roots:[]};
   return {available:true,roots:roots.map(item=>({folderId:item.folderId,...item.workspace.verificationSnapshot()})).sort((a,b)=>a.folderId.localeCompare(b.folderId))};
  },
  terminalGrant(){return select().workspace.terminalGrant();},
  tools:[],
  bindTools(tools){
   for(const tool of tools){
    for(const field of ['schema','nativeSchema'])if(tool[field]?.type==='object')tool[field]={...tool[field],properties:{...tool[field].properties,folderId:{type:'string',minLength:1,maxLength:100,description:'Exact explicitly granted folder ID; required when more than one root is granted.'}}};
    for(const method of ['execute','preflight','revision','preview'])if(typeof tool[method]==='function'){
     const original=tool[method];tool[method]=function(args={},context,...rest){const item=select(args,context);const {folderId,...input}=args;return scope.run({folderId:item.folderId,project:item.project},()=>original.call(this,input,context,...rest));};
    }
   }
   return tools;
  }
 };
 broker.tools=template.tools.map(spec=>{const tool={...spec};for(const method of ['execute','preflight','revision','preview'])if(typeof spec[method]==='function')tool[method]=function(args,context,...rest){const actual=select({},context).workspace.tools.find(t=>t.name===spec.name);return actual[method](args,context,...rest);};return tool;});
 broker.bindTools(broker.tools);return broker;
}
