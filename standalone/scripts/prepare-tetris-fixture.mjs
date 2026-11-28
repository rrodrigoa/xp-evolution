// Operator-only fixture setup through existing project/grant APIs, never a model tool.
import fs from 'node:fs/promises';import path from 'node:path';
import {fileURLToPath} from 'node:url';import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {TETRIS_PROMPT} from '../tests/tetris-scenario.mjs';
const [project,...flags]=process.argv.slice(2);
assert.match(project??'',/^project-[0-9a-f-]{36}$/,'Usage: prepare-tetris-fixture.mjs PROJECT_ID [--apply] [--run] [--approve-tetris]');
const root=await fs.realpath(fileURLToPath(new URL('../..',import.meta.url)));
const fixture='fresh-'+new Date().toISOString().replace(/[^0-9]/g,'').slice(0,14)+'-'+randomUUID().slice(0,8);
const base=new URL(process.env.XP_EVOLUTION_URL??'http://127.0.0.1:8780');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname),'Local service required.');
async function api(route,body){const r=await fetch(new URL('/api/'+route,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const v=await r.json();if(!r.ok)throw new Error(v.error??JSON.stringify(v));return v;}
const directory=path.join(root,'.integration','e2e-tetris',fixture);
if(!flags.includes('--apply')){
 console.log(JSON.stringify({project,directory,seed:'Reviewed tests only; no implementation or model fixture',grant:{write:true,terminal:false},apply:'Pass --apply while this project is visible and idle. --run submits the exact prompt; --approve-tetris opts into bounded test reviews.'}));
}else{
 const {sessions}=await api('acceptance/ui/sessions');
 assert.ok(sessions.some(s=>s.state?.workspaceId===project&&s.state?.visible&&!s.state?.loading&&!s.busy),'Select this project in the visible UI and finish its current execution first.');
 assert.ok(!sessions.some(s=>s.state?.loading||s.busy),'Finish other visible executions before replacing the test-folder lease.');
 const {conversations}=await api('assistant/conversations?workspaceId='+encodeURIComponent(project));
 assert.ok(!conversations.some(c=>['generating','awaiting-clarification'].includes(c.state)),'Resolve this project’s active/pending runs before fixture setup.');
 const integration=path.join(root,'.integration');assert.ok(!(await fs.lstat(integration)).isSymbolicLink(),'Fixture parent must not be a link.');
 const parent=path.dirname(directory);await fs.mkdir(parent,{recursive:true});
 assert.ok(!(await fs.lstat(parent)).isSymbolicLink()&&(await fs.realpath(parent)).toLowerCase().startsWith((root+path.sep).toLowerCase()),'Fixture escaped the checkout.');
 await fs.mkdir(directory);await fs.mkdir(path.join(directory,'tests'));
 const files=[];
 for(const name of ['pieces','board','render','game','cli']){
  const data=await fs.readFile(new URL('../tests/oracles/tetris_'+name+'.py',import.meta.url));
  const relative='tests/test_acceptance_'+name+'.py';await fs.writeFile(path.join(directory,relative),data,{flag:'wx'});
  files.push({path:relative,sha256:createHash('sha256').update(data).digest('hex')});
 }
 assert.deepEqual(await fs.readdir(directory),['tests'],'A fresh baseline must contain no implementation.');
 const registered=await api('projects/'+project+'/folders',{path:directory});
 const folder=registered.folders.find(f=>f.path.toLowerCase()===directory.toLowerCase());assert.ok(folder);
 const {grant}=await api('projects/'+project+'/folders/'+folder.id+'/activate',{write:true,terminal:false,duration:'session'});
 assert.equal(grant.root.toLowerCase(),directory.toLowerCase());assert.equal(grant.terminal,false);assert.equal(grant.duration,'session');assert.equal(grant.expiresAt,null);
 const manifest={project,fixture,directory,folderId:folder.id,implementationFiles:0,seedFiles:files,createdAt:new Date().toISOString()};
 const evidence=path.join(root,'.integration','tetris-acceptance');await fs.mkdir(evidence,{recursive:true});
 await fs.writeFile(path.join(evidence,fixture+'-input.json'),JSON.stringify(manifest,null,2));
 console.log(JSON.stringify(manifest));
 if(flags.includes('--run')){
  const run=await api('acceptance/runs',{workspaceId:project,prompt:TETRIS_PROMPT});
  process.env.XP_E2E_RUN=run.id;if(flags.includes('--approve-tetris'))process.env.XP_E2E_APPROVE_TETRIS='1';
  process.env.XP_E2E_REQUIRE_EXACT='1';
  await import('../tests/tetris-acceptance.mjs');
 }
}
