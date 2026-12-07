import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';

const MAX_PROJECTS = 100;
const MAX_FOLDERS = 16;
const safeName = value => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100 || /[\u0000-\u001f]/.test(value)) {
    throw Object.assign(new Error('Enter a project name up to 100 characters.'), { status: 400 });
  }
  return value.trim();
};
const reject = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const load = filename => {
  try {
    const data = JSON.parse(fs.readFileSync(filename, 'utf8'));
    if (data.version !== 1 || !Array.isArray(data.projects)) throw new Error('Unknown projects schema.');
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, projects: [] };
    throw error; // never overwrite corrupt or future-version project metadata
  }
};
function validDirectory(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.length > 2048 || /[\u0000-\u001f]/.test(value)) reject('Choose an existing absolute folder path.');
  let stat;
  try { stat = fs.lstatSync(value); } catch { reject('The project folder does not exist.'); }
  if (stat.isSymbolicLink() || !stat.isDirectory()) reject('Folder must be a real directory, not a symbolic link.');
  const resolved = fs.realpathSync.native(value);
  if (path.parse(resolved).root === resolved) reject('A drive or filesystem root cannot be granted.');
  return resolved;
}
const idFor = () => 'project-' + randomUUID();
const folderIdFor = () => 'folder-' + randomUUID();
export function createProjectStore({ filename }) {
  if (!path.isAbsolute(filename)) throw new Error('Project database file must be absolute.');
  const initial = load(filename);
  let projects = initial.projects;
  const now = () => new Date().toISOString();
  const persist = () => {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    const temporary = `${filename}.${process.pid}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify({ version: 1, projects }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
      const fd=fs.openSync(temporary,'r+');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      fs.renameSync(temporary, filename);
    } finally { try { fs.unlinkSync(temporary); } catch {} }
  };
  const get = id => projects.find(project => project.id === id) ?? reject('Project not found.', 404);
  const mutate = fn => { const prior=structuredClone(projects);try{const value=fn();persist();return value;}catch(error){projects=prior;throw error;} };
  return {
    list: () => projects.map(project => structuredClone(project)),
    get: id => structuredClone(get(id)),
    create(body = {}) {
      return mutate(() => {
        if (projects.length >= MAX_PROJECTS) reject('Project limit reached.', 409);
        const timestamp = now();
        const project = { id: idFor(), name: safeName(body.name), description: String(body.description ?? '').slice(0, 500),
          folders: [], activeFolderId: null, createdAt: timestamp, updatedAt: timestamp };
        projects.push(project);
        return structuredClone(project);
      });
    },
    rename(id, body = {}) {
      return mutate(() => {
        const project = get(id);
        project.name = safeName(body.name);
        project.updatedAt = now();
        return structuredClone(project);
      });
    },
    remove(id) {
      get(id);
      return mutate(() => { projects = projects.filter(project => project.id !== id); return { deleted: true }; });
    },
    addFolder(id, body = {}) {
      // Only store metadata here. Never grant tool access just by adding a path.
      const resolved = validDirectory(body.path);
      return mutate(() => {
        const project = get(id);
        if (project.folders.length >= MAX_FOLDERS) reject('Folder limit reached.', 409);
        if (project.folders.some(folder => process.platform === 'win32' ? folder.path.toLowerCase() === resolved.toLowerCase() : folder.path === resolved)) reject('Folder is already in this project.', 409);
        const folder = { id: folderIdFor(), path: resolved, name: path.basename(resolved), addedAt: now() };
        project.folders.push(folder);
        project.updatedAt = now();
        return structuredClone(project);
      });
    },
    renameFolder(id,folderId,body={}) {
      return mutate(()=>{const project=get(id),folder=project.folders.find(f=>f.id===folderId);if(!folder)reject('Folder not found.',404);folder.name=safeName(body.name);project.updatedAt=now();return structuredClone(project);});
    },
    authorizeFolder(id,folderId,capabilities){
      return mutate(()=>{
        const folder=get(id).folders.find(value=>value.id===folderId);if(!folder)reject('Folder not found.',404);
        if(capabilities===null){delete folder.authorization;return true;}
        const canonical=validDirectory(folder.path),identity=fs.statSync(canonical,{bigint:true});
        folder.authorization={version:1,workspaceId:id,folderId,canonical,dev:String(identity.dev),ino:String(identity.ino),read:true,write:capabilities.write===true,terminal:capabilities.terminal===true,grantedAt:now()};
        return structuredClone(folder.authorization);
      });
    },
    removeFolder(id, folderId) {
      return mutate(() => {
        const project = get(id);
        if (!project.folders.some(folder => folder.id === folderId)) reject('Folder not found.', 404);
        project.folders = project.folders.filter(folder => folder.id !== folderId);
        if (project.activeFolderId === folderId) project.activeFolderId = null;
        project.updatedAt = now();
        return structuredClone(project);
      });
    },
    markActive(id, folderId) {
      return mutate(() => {
        const project = get(id);
        if (!project.folders.some(folder => folder.id === folderId)) reject('Folder not found.', 404);
        project.activeFolderId = folderId;
        project.updatedAt = now();
        return structuredClone(project);
      });
    },
    clearActive(workspaceId) {
      if(!projects.some(project=>(!workspaceId||project.id===workspaceId)&&project.activeFolderId!==null))return true;
      return mutate(() => {
        for (const project of projects) if(!workspaceId||project.id===workspaceId)project.activeFolderId = null;
        return true;
      });
    }
  };
}

export function rehydrateProjectGrants(store,coding,{terminalAvailable=false}={}){
  const restored=[],invalidated=[];
  for(const project of store.list())for(const folder of project.folders){
    const trust=folder.authorization;if(!trust)continue;
    try{
      const canonical=validDirectory(folder.path),identity=fs.statSync(canonical,{bigint:true});
      if(trust.version!==1||trust.workspaceId!==project.id||trust.folderId!==folder.id||trust.read!==true||typeof trust.write!=='boolean'||typeof trust.terminal!=='boolean'||trust.canonical!==canonical||trust.dev!==String(identity.dev)||trust.ino!==String(identity.ino))throw new Error('Authorized root identity changed.');
      coding.grant(canonical,trust.write,trust.terminal&&terminalAvailable,project.id,folder.id);restored.push({workspaceId:project.id,folderId:folder.id});
    }catch(error){coding.revoke(folder.id,'invalid-root');store.authorizeFolder(project.id,folder.id,null);invalidated.push({workspaceId:project.id,folderId:folder.id,reason:error.message});}
  }
  return {restored,invalidated};
}
export function createProjectRouter({ store, coding, terminalAvailable = false, memory = null, onDelete = null }) {
  const router = Router();
  const grantFolder=(project,folder,body)=>{
    const grant=coding.grant(folder.path,body?.write===true,body?.terminal===true&&terminalAvailable,project.id,folder.id);
    try{store.authorizeFolder(project.id,folder.id,{write:grant.write,terminal:grant.terminal});store.markActive(project.id,folder.id);}
    catch(error){coding.revoke(folder.id,'persistence-failed');throw error;}
    return {project:store.get(project.id),grant:coding.status(project.id)};
  };
  const handler = fn => (req, res) => {
    try { const value = fn(req); res.json(value); }
    catch (error) { res.status(error.status ?? 422).json({ error: error.message }); }
  };
  router.get('/', handler(() => ({ projects: store.list() })));
  router.post('/', handler(req => store.create(req.body)));
  router.get('/:id', handler(req => store.get(req.params.id)));
  router.put('/:id', handler(req => store.rename(req.params.id, req.body)));
  router.delete('/:id', handler(req => {
    const project = store.get(req.params.id);
    const deleted = store.remove(req.params.id);
    coding.revokeProject(project.id,'project-deleted');
    memory?.forgetProject(req.params.id);
    onDelete?.(req.params.id);
    return deleted;
  }));
  router.post('/:id/folders', handler(req => store.addFolder(req.params.id, req.body)));
  router.put('/:id/folders/:folderId',handler(req=>store.renameFolder(req.params.id,req.params.folderId,req.body)));
  router.delete('/:id/folders/:folderId', handler(req => {
    const project = store.get(req.params.id);
    const folder = project.folders.find(item => item.id === req.params.folderId);
    if (!folder) reject('Folder not found.', 404);
    const updated=store.removeFolder(req.params.id, req.params.folderId);
    coding.revoke(folder.id,'folder-removed');return updated;
  }));
  router.post('/:id/folders/:folderId/activate', handler(req => {
    const project = store.get(req.params.id);
    const folder = project.folders.find(item => item.id === req.params.folderId);
    if (!folder) reject('Folder not found.', 404);
    return grantFolder(project,folder,req.body);
  }));
  router.post('/:id/folders/:folderId/grant', handler(req=>{
    const project=store.get(req.params.id),folder=project.folders.find(f=>f.id===req.params.folderId);
    if(!folder)reject('Folder not found.',404);
    return grantFolder(project,folder,req.body);
  }));
  router.post('/:id/folders/:folderId/revoke',handler(req=>{
    const project=store.get(req.params.id),folder=project.folders.find(f=>f.id===req.params.folderId);
    if(!folder)reject('Folder not found.',404);
    try{store.authorizeFolder(project.id,folder.id,null);}finally{coding.revoke(folder.id);}
    return {revoked:true,grant:coding.status(project.id)};
  }));
  router.post('/active/revoke', handler(req => {
    const workspaceId=req.body?.workspaceId;
    if(workspaceId!==undefined&&(typeof workspaceId!=='string'||!/^(default|project-[0-9a-f-]{36})$/.test(workspaceId)))reject('Valid previous project ID required.');
    // Retired navigation endpoint: switching a tab never withdraws consent.
    return {revoked:false,workspaceId:workspaceId??null,deprecated:true};
  }));
  return router;
}
