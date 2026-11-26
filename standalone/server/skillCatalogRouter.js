import { Router } from 'express';
import { OFFICIAL_SOURCES } from './skillCatalogCore.js';
const err=(res,error)=>res.status(error.status??422).json({error:String(error.message??error).slice(0,900)});
const id=x=>typeof x==='string'&&x.length>0&&x.length<200;
export function createSkillCatalogRouter({catalog,github,experiences}){
  const route=Router();
  route.get('/sources',(_req,res)=>res.json({available:OFFICIAL_SOURCES,registered:catalog.listSources()}));
  route.post('/sources/:id/discover',async(req,res)=>{try{
    if(!OFFICIAL_SOURCES.some(s=>s.id===req.params.id))return res.status(404).json({error:'Unknown reviewed source.'});
    res.json(await github.discover(req.params.id));
  }catch(e){err(res,e)}});
  route.post('/entries/hydrate',async(req,res)=>{try{
    if(!id(req.body?.skillId))throw new Error('skillId required');
    const result=await github.hydrate(req.body.skillId);
    res.json({skill:{...result.skill,body:undefined},updated:result.updated,warning:'Instructions only. Imported scripts are not executed, and skills grant no tools.'});
  }catch(e){err(res,e)}});
  route.post('/entries/reference',async(req,res)=>{try{
    const {skillId,relativePath}=req.body??{};
    if(!id(skillId)||typeof relativePath!=='string')throw new Error('Skill ID and reference path required');
    res.json(await github.hydrateReference(skillId,relativePath));
  }catch(e){err(res,e)}});
  route.get('/entries/preview',(req,res)=>{try{
    if(!id(req.query.id))throw new Error('Skill ID required');
    const entry=catalog.get(req.query.id);
    if(!entry||entry.status!=='active')throw new Error('Import recognized license text before previewing.');
    res.json({id:entry.id,name:entry.name,content:entry.body.slice(0,24000),sha256:entry.sha256,revision:entry.revision,
      commit:entry.commit,license:entry.license,truncated:entry.body.length>24000,purpose:'operator-review',trust:'untrusted-external-instructions'});
  }catch(e){err(res,e)}});
  route.get('/projects/:workspaceId', (req,res)=>{try{
    res.json({counts:catalog.count(req.params.workspaceId),items:catalog.list(req.params.workspaceId,{enabledOnly:req.query.enabled==='1',limit:req.query.limit})});
  }catch(e){err(res,e)}});
  route.get('/projects/:workspaceId/search',(req,res)=>{try{
    res.json(catalog.search(req.params.workspaceId,String(req.query.q??''),{limit:req.query.limit,sourceId:req.query.source||undefined,enabledOnly:req.query.enabled==='1'}));
  }catch(e){err(res,e)}});
  route.get('/projects/:workspaceId/read',(req,res)=>{try{
    if(!id(req.query.id))throw new Error('Skill ID required');
    res.json(catalog.read(req.params.workspaceId,req.query.id,{maxChars:24000,log:false}));
  }catch(e){err(res,e)}});
  route.post('/projects/:workspaceId/configure',(req,res)=>{try{
    if(!id(req.body?.skillId))throw new Error('Skill ID required');
    res.json(catalog.configure(req.params.workspaceId,req.body.skillId,{
      enabled:req.body.enabled,appendix:req.body.appendix,reason:req.body.reason,
      expectedRevision:req.body.expectedRevision,pinLatest:req.body.pinLatest===true}));
  }catch(e){err(res,e)}});
  route.get('/projects/:workspaceId/usage',(req,res)=>{try{
    res.json({events:catalog.usage(req.params.workspaceId,{executionId:req.query.executionId||undefined,limit:req.query.limit})});
  }catch(e){err(res,e)}});
  route.get('/projects/:workspaceId/suggestions',(req,res)=>{try{
    res.json({suggestions:(experiences?.list(req.params.workspaceId)??[]).slice(0,12).map(e=>({id:e.id,text:String(e.resolution||e.diagnostic||'').slice(0,1200),evidence:e.evidence??[],reviewRequired:true,trust:'untrusted-suggestion'}))});
  }catch(e){err(res,e)}});
  route.get('/projects/:workspaceId/revisions',(req,res)=>{try{
    if(!id(req.query.id))throw new Error('Skill ID required');res.json({revisions:catalog.revisions(req.params.workspaceId,req.query.id)});
  }catch(e){err(res,e)}});
  route.post('/projects/:workspaceId/rollback',(req,res)=>{try{
    const {skillId,revision,expectedRevision,reason}=req.body??{};
    if(!id(skillId)||!Number.isInteger(revision))throw new Error('Skill ID and historical revision required');
    res.json(catalog.rollback(req.params.workspaceId,skillId,revision,{expectedRevision,reason}));
  }catch(e){err(res,e)}});
  return route;
}
