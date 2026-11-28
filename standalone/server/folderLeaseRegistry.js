import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';
const reject=message=>{throw Object.assign(new Error(message),{code:'FOLDER_GRANT_DENIED'});};
/** Reference implementation, not yet wired to native terminal or workspace host. Ephemeral per-root leases. */
export function createFolderLeaseRegistry({lookupFolder,validateRoot,clock=Date.now,ttlMs=3600000}={}){
  if(typeof lookupFolder!=='function'||typeof validateRoot!=='function'||!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>3600000)throw new Error('Trusted folder lookup and root validator required');
  const leases=new Map();const key=(w,f)=>JSON.stringify([w,f]);
  function revoke(workspaceId,folderId){const k=key(workspaceId,folderId);const lease=leases.get(k);if(lease){lease.controller.abort();leases.delete(k);return true;}return false;}
  function grant(workspaceId,folderId,{write=false,terminal=false}={}){
    const folder=lookupFolder(workspaceId,folderId);if(!folder)reject('Unknown project folder');
    const root=validateRoot(folder.path);const stat=fs.lstatSync(root);if(!path.isAbsolute(root)||path.parse(root).root===root||stat.isSymbolicLink()||!stat.isDirectory()||fs.realpathSync.native(root)!==root)reject('Unsafe grant root');
    revoke(workspaceId,folderId);const lease={workspaceId,folderId,root,id:randomUUID(),write:write===true,terminal:terminal===true,expiresAt:clock()+ttlMs,dev:stat.dev,ino:stat.ino,controller:new AbortController()};leases.set(key(workspaceId,folderId),lease);return publicLease(lease);
  }
  const publicLease=({controller,dev,ino,...data})=>({...data});
  function requireLease(workspaceId,folderId,{write=false,terminal=false,expectedId}={}){
    const lease=leases.get(key(workspaceId,folderId));if(!lease)reject('Folder grant absent');
    try{const folder=lookupFolder(workspaceId,folderId);const st=fs.lstatSync(lease.root);if(clock()>=lease.expiresAt||!folder||validateRoot(folder.path)!==lease.root||st.isSymbolicLink()||!st.isDirectory()||st.dev!==lease.dev||st.ino!==lease.ino||fs.realpathSync.native(lease.root)!==lease.root)throw new Error('stale');}catch{revoke(workspaceId,folderId);reject('Folder grant expired or root changed');}
    if(expectedId!==undefined&&expectedId!==lease.id||write&&!lease.write||terminal&&!lease.terminal)reject('Capability or approval does not match lease');return {...publicLease(lease),signal:lease.controller.signal};
  }
  function list(workspaceId){const result=[];for(const lease of leases.values())if(lease.workspaceId===workspaceId){try{result.push(publicLease(requireLease(workspaceId,lease.folderId)));}catch{}}return result.map(({signal,...rest})=>rest);}
  function revokeAll(workspaceId){for(const lease of leases.values())if(lease.workspaceId===workspaceId)revoke(workspaceId,lease.folderId);}
  return {grant,requireLease,revoke,revokeAll,list};
}
