import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import express from 'express';import {once} from 'node:events';
import {createProjectStore,createProjectRouter,rehydrateProjectGrants} from './workspaceProjects.js';
import {createMultiRootWorkspace} from './multiRootWorkspace.js';
async function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'durable-consent-')),filename=path.join(root,'projects.json');
 const store=createProjectStore({filename}),coding=createMultiRootWorkspace(),app=express();app.use(express.json());app.use('/projects',createProjectRouter({store,coding,terminalAvailable:true}));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const api=async(route,method='POST',body={})=>{const response=await fetch('http://127.0.0.1:'+server.address().port+'/projects'+route,{method,headers:{'content-type':'application/json'},...(method!=='GET'?{body:JSON.stringify(body)}:{})});const value=await response.json();assert.equal(response.ok,true,JSON.stringify(value));return value;};
 const projects=['A','B'].map(name=>{const project=store.create({name}),directory=path.join(root,name);fs.mkdirSync(directory);fs.writeFileSync(path.join(directory,'value.txt'),name);return store.addFolder(project.id,{path:directory});});
 t.after(async()=>{coding.revoke();await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});fs.rmSync(root,{recursive:true,force:true});});return {root,filename,store,coding,api,projects};
}
test('permanent consent persists per folder, revalidates on restart, and cross-tab legacy operations never revoke another project',async t=>{
 const f=await fixture(t),[a,b]=f.projects,folderA=a.folders[0],folderB=b.folders[0];
 const empty=createMultiRootWorkspace();assert.equal(rehydrateProjectGrants(f.store,empty).restored.length,0,'Registration alone is never trust');
 await f.api(`/${a.id}/folders/${folderA.id}/grant`,'POST',{write:true,terminal:true});
 const old=f.coding.terminalGrant(),signal=f.coding.verificationSignal({folderId:folderA.id},{identity:{workspaceId:a.id}});
 await f.api(`/${b.id}/folders/${folderB.id}/grant`,'POST',{write:false});
 assert.equal(signal.aborted,false);assert.equal(f.coding.status().workspaceId,undefined);assert.equal(f.coding.status(a.id).roots.length,1);assert.equal(f.coding.status(b.id).roots.length,1);
 await f.api('/active/revoke');await f.api('/active/revoke','POST',{workspaceId:a.id});assert.equal(signal.aborted,false);
 const restarted=createMultiRootWorkspace(),reopened=createProjectStore({filename:f.filename});t.after(()=>restarted.revoke());
 assert.equal(rehydrateProjectGrants(reopened,restarted,{terminalAvailable:true}).restored.length,2);
 const newId=restarted.authorization({folderId:folderA.id},{identity:{workspaceId:a.id}});assert.equal(newId.write,true);
 const terminal=[{name:'terminal.fixture',schema:{type:'object',properties:{}},execute:()=>restarted.terminalGrant()}];restarted.bindTools(terminal);
 assert.notEqual(terminal[0].execute({folderId:folderA.id},{identity:{workspaceId:a.id}}).id,old.id);
 assert.throws(()=>restarted.authorization({folderId:folderA.id},{identity:{workspaceId:b.id}}),/another project/);
 await f.api(`/${a.id}/folders/${folderA.id}/revoke`);assert.equal(signal.aborted,true);assert.equal(f.coding.status(b.id).granted,true);
 const again=createMultiRootWorkspace();t.after(()=>again.revoke());assert.equal(rehydrateProjectGrants(createProjectStore({filename:f.filename}),again).restored.length,1);assert.equal(again.status(a.id).granted,false);
 assert.equal(fs.readFileSync(path.join(folderA.path,'value.txt'),'utf8'),'A');
});
test('replaced authorized roots fail closed and durable consent is removed; unrelated roots still rehydrate',async t=>{
 const f=await fixture(t),[a,b]=f.projects;
 for(const project of f.projects)await f.api(`/${project.id}/folders/${project.folders[0].id}/grant`,'POST',{write:true});
 const original=a.folders[0].path,moved=path.join(f.root,'old-A');assert.ok(path.resolve(moved).startsWith(path.resolve(f.root)+path.sep));fs.renameSync(original,moved);fs.mkdirSync(original);
 const reopened=createProjectStore({filename:f.filename}),restarted=createMultiRootWorkspace();t.after(()=>restarted.revoke());
 const result=rehydrateProjectGrants(reopened,restarted);assert.equal(result.invalidated.length,1);assert.equal(result.restored.length,1);assert.equal(restarted.status(a.id).granted,false);assert.equal(restarted.status(b.id).granted,true);
 assert.equal(reopened.get(a.id).folders[0].authorization,undefined);
});
