import {AsyncLocalStorage} from 'node:async_hooks';
import {createCodingWorkspace} from './codingWorkspace.js';
const denied=message=>Object.assign(new Error(message),{code:'FOLDER_GRANT_DENIED',status:403});
/** Server-owned per-folder leases. Folder selection is never an authorization grant. */
export function createMultiRootWorkspace(options={}){
 const leases=new Map(),scope=new AsyncLocalStorage(),template=createCodingWorkspace(options);
 const recentRevocations=[],recoveryBlocked=new Set();
 const event=(item,reason,error=null)=>{
  const value={workspaceId:item.project,folderId:item.folderId,reason,duration:item.duration,expiresAt:item.expiresAt,at:new Date().toISOString()};
  if(reason!=='granted'){recentRevocations.unshift(value);if(recentRevocations.length>32)recentRevocations.length=32;}
  options.onLeaseEvent?.({...value,error});
 };
 const live=()=>{for(const [id,item] of leases){const status=item.workspace.status();if(!status.granted){item.workspace.revoke();leases.delete(id);event(item,status.reason??'revoked');}}return [...leases.values()];};
 function select(args={},context){
  const bound=scope.getStore();
  const project=context?.identity?.workspaceId??bound?.project;
  const folderId=args.folderId??bound?.folderId;
  const choices=live().filter(item=>!project||item.project===project);
  const checked=item=>{try{item.workspace.tools.find(t=>t.name==='workspace.list').revision();return item;}catch(error){broker.revoke(item.folderId,'invalid-root',error.message);throw denied('Folder root changed.');}};
  const revoked=recentRevocations.find(item=>(!project||item.workspaceId===project)&&(!folderId||item.folderId===folderId));
  if(folderId){const item=choices.find(x=>x.folderId===folderId);if(!item)throw denied(revoked?.reason==='invalid-root'?'Folder root changed. Grant access again.':'Folder grant absent or belongs to another project.');return checked(item);}
  if(choices.length!==1)throw denied(choices.length?'Choose an explicit folderId: '+choices.map(x=>x.folderId).join(', '):'No folder is granted for this project.');
  return checked(choices[0]);
 }
 const publicLease=item=>({...item.workspace.status(),folderId:item.folderId});
 const broker={
  grant(root,write,terminal=false,project='default',folderId,leaseOptions={}){
   const workspace=createCodingWorkspace(options);const granted=workspace.grant(root,write,terminal,project,leaseOptions);
   if(folderId&&leases.has(folderId)&&leases.get(folderId).project!==project){workspace.revoke();throw denied('Folder ID belongs to another project.');}
   if(!folderId)folderId='legacy';
   broker.revoke(folderId,'replaced');const item={workspace,project,folderId,duration:granted.duration,expiresAt:granted.expiresAt};leases.set(folderId,item);event(item,'granted');return publicLease(item);
  },
  revoke(folderId,reason='revoked',error=null){for(const [id,item] of leases)if(!folderId||folderId===id){item.workspace.revoke();leases.delete(id);event(item,reason,error);}},
  revokeProject(project,reason='project-revoked'){for(const item of [...leases.values()])if(item.project===project)broker.revoke(item.folderId,reason);},
  status(workspaceId){const bound=scope.getStore();if(bound&&workspaceId===undefined){try{return publicLease(select({}, {identity:{workspaceId:bound.project}}));}catch{return {granted:false};}}
   const roots=live().filter(item=>workspaceId===undefined||item.project===workspaceId).map(publicLease),recent=recentRevocations.filter(value=>workspaceId===undefined||value.workspaceId===workspaceId).map(value=>({...value}));return roots.length===1?{...roots[0],roots,recentRevocations:recent}:roots.length?{granted:true,...(new Set(roots.map(root=>root.workspaceId)).size===1?{workspaceId:roots[0].workspaceId}:{}),ambiguous:true,roots,recentRevocations:recent}:{granted:false,roots:[],recentRevocations:recent};},
  authorization(args,context){return publicLease(select(args,context));},
  blockRecovery(workspaceId){recoveryBlocked.add(workspaceId);},
  unblockRecovery(workspaceId){recoveryBlocked.delete(workspaceId);},
  restoreRecoveryFiles(workspaceId,folderId,options){if(recoveryBlocked.has(workspaceId))throw denied('An incomplete recovery requires operator reconciliation.');return select({folderId},{identity:{workspaceId}}).workspace.restoreRecoveryFiles(options);},
  verificationSnapshot(args,context){const item=select(args,context);return {...item.workspace.verificationSnapshot(),folderId:item.folderId,workspaceId:item.project};},
  verificationSignal(args,context){return select(args,context).workspace.verificationSignal();},
  assertAllowedPath(relative){return select().workspace.assertAllowedPath(relative);},
  recoverySnapshot(workspaceId,{folderId,maxBytes=32*1024*1024,maxFiles=4096}={}){const roots=[];let bytes=0,files=0;for(const item of live().filter(item=>item.project===workspaceId&&(!folderId||item.folderId===folderId))){const value=item.workspace.recoverySnapshot({maxBytes:maxBytes-bytes,maxFiles:maxFiles-files});bytes+=value.files.reduce((sum,file)=>sum+file.size,0);files+=value.files.length;roots.push({folderId:item.folderId,...value});}return roots;},
  manifestSnapshot(workspaceId){
   const roots=live().filter(item=>item.project===workspaceId);
   if(!roots.length)return {available:false,reason:'no-granted-roots',roots:[]};
   return {available:true,roots:roots.map(item=>({folderId:item.folderId,...item.workspace.verificationSnapshot()})).sort((a,b)=>a.folderId.localeCompare(b.folderId))};
  },
  terminalGrant(workspaceId,folderId){const item=workspaceId?select({folderId},{identity:{workspaceId}}):select();if(recoveryBlocked.has(item.project))throw denied('An incomplete recovery requires operator reconciliation.');return {...item.workspace.terminalGrant(),folderId:item.folderId};},
  tools:[],
  bindTools(tools){
   for(const tool of tools){
    for(const field of ['schema','nativeSchema'])if(tool[field]?.type==='object')tool[field]={...tool[field],properties:{...tool[field].properties,folderId:{type:'string',minLength:1,maxLength:100,description:'Exact explicitly granted folder ID; required when more than one root is granted.'}}};
    for(const method of ['execute','preflight','revision','preview'])if(typeof tool[method]==='function'){
     const original=tool[method];tool[method]=function(args={},context,...rest){const item=select(args,context);if(method==='execute'&&tool.risk!=='read'&&recoveryBlocked.has(item.project))throw denied('An incomplete recovery requires operator reconciliation.');const {folderId,...input}=args;return scope.run({folderId:item.folderId,project:item.project},()=>original.call(this,input,context,...rest));};
    }
   }
   return tools;
  }
 };
 broker.tools=template.tools.map(spec=>{const tool={...spec};for(const method of ['execute','preflight','revision','preview'])if(typeof spec[method]==='function')tool[method]=function(args,context,...rest){const actual=select({},context).workspace.tools.find(t=>t.name===spec.name);return actual[method](args,context,...rest);};return tool;});
 broker.bindTools(broker.tools);return broker;
}
