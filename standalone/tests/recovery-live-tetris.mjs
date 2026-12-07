// One fresh exact-prompt acceptance, using production inference and the visible
// UI bridge. Failed runs remain open for targeted recovery; never auto-retry.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {chromium} from 'playwright';import {TETRIS_PROMPT} from './tetris-scenario.mjs';
const repository=path.resolve(import.meta.dirname,'../..'),directory=path.join(repository,'.integration/recovery-live-20261130'),control=path.join(directory,'control.json');
assert.ok(!fs.existsSync(control),'This fresh acceptance already exists. Inspect its checkpoint and recover; do not repeat the prefix.');
fs.mkdirSync(directory,{recursive:true});const candidate=path.join(directory,'candidate'),data=path.join(directory,'service');fs.mkdirSync(candidate,{recursive:true});fs.mkdirSync(data,{recursive:true});
Object.assign(process.env,{PORT:'0',LANGVISION_DATA_DIR:data,LANGVISION_DB:path.join(data,'workspace.sqlite'),LANGVISION_LLAMA_AUTOSTART:'0',LANGVISION_AGENT_EXECUTION_LIMITS:'-1'});
const slots=await fetch('http://127.0.0.1:18781/slots').then(response=>response.json());assert.ok(Array.isArray(slots)&&slots.every(slot=>slot.is_processing===false),'The shared Inkling model must be idle before acceptance.');
const {startStandaloneService}=await import('../server/index.js');const service=await startStandaloneService(),base='http://127.0.0.1:'+service.server.address().port;
async function api(route,body){const response=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const value=await response.json();assert.ok(response.ok,JSON.stringify(value));return value;}
const project=await api('projects',{name:'Recovery fresh Tetris acceptance'}),registered=await api('projects/'+project.id+'/folders',{path:candidate}),folderId=registered.folders[0].id;
await api('projects/'+project.id+'/folders/'+folderId+'/grant',{write:true,terminal:true});
const browser=await chromium.launch({channel:'msedge',headless:false}),page=await browser.newPage({viewport:{width:1600,height:1000}});await page.goto(base);await page.getByTestId('langvision-desktop').waitFor();await page.bringToFront();
await page.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:'Recovery fresh Tetris acceptance',exact:true}).click();
for(let i=0;i<100;i++){const state=await api('acceptance/ui/sessions');if(state.sessions.some(session=>session.state?.visible))break;await new Promise(resolve=>setTimeout(resolve,100));}
const run=await api('acceptance/runs',{workspaceId:project.id,prompt:TETRIS_PROMPT,protectedVerification:{suiteId:'tetris-behavior-v1',folderId,operatorConsent:true}}),metadata={base,projectId:project.id,folderId,conversationId:run.conversationId,runId:run.id,candidate,data,origin:'clean',startedAt:new Date().toISOString()};fs.writeFileSync(control,JSON.stringify(metadata,null,2));console.log('LIVE_STARTED '+JSON.stringify(metadata));
Object.assign(process.env,{XP_EVOLUTION_URL:base,XP_E2E_RUN:run.id,XP_E2E_FOLDER:folderId,XP_E2E_APPROVE_TETRIS:'1',XP_E2E_REQUIRE_EXACT:'1',XP_E2E_TIMEOUT_MS:'-1'});
await import('./tetris-acceptance.mjs');
const result={...metadata,exitCode:process.exitCode??0,finishedAt:new Date().toISOString(),usage:await api('acceptance/runs/'+run.id+'/usage'),status:await api('acceptance/runs/'+run.id),checkpoints:await api('assistant/conversations/'+run.conversationId+'/checkpoints?workspaceId='+project.id+'&limit=100')};
fs.writeFileSync(path.join(directory,'fresh-result.json'),JSON.stringify(result,null,2));await page.screenshot({path:path.join(directory,'fresh-result.png')});console.log('LIVE_RESULT '+JSON.stringify({exitCode:result.exitCode,runId:run.id,usage:result.usage,checkpoints:result.checkpoints.checkpoints.length}));
process.on('SIGTERM',()=>void browser.close().then(()=>service.close()).finally(()=>process.exit(0)));process.on('SIGINT',()=>void browser.close().then(()=>service.close()).finally(()=>process.exit(0)));
console.log('The owned service and browser remain open for checkpoint inspection and targeted recovery.');setInterval(()=>{},60000);
