// Operator-run migration on a native SQLite backup. Originals are opened read-only.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:net';
import {once} from 'node:events';
import Database from 'better-sqlite3';
import JSZip from 'jszip';
import {chromium} from 'playwright';
const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url))),standalone=path.join(root,'standalone');
assert.equal(process.env.LANGVISION_TEST_POPULATED_MIGRATION,'1','Explicit populated-copy migration opt-in required');
const source=path.join(standalone,'data/langvision.sqlite'),projects=path.join(standalone,'data/projects.json');
const pinned='c34759cc4357632c75810ccca021b717264ee10d',run=await fs.mkdtemp(path.join(root,'.integration','migration-'));
const sourceTree=path.join(run,'baseline'),working=path.join(run,'working'),rollback=path.join(run,'rollback');
for(const directory of [sourceTree,working,rollback])await fs.mkdir(directory);
const hash=data=>createHash('sha256').update(data).digest('hex');
const runFile=promisify(execFile);
const quote=name=>'"'+name.replaceAll('"','""')+'"';
const tables=['ai_workflow_versions','workspace_ai_workflow_revisions','ai_messages','ai_clarifications','ai_primitive_calls','workspace_audit_events'];
function inventory(database){
 const result={};
 for(const name of tables){
  if(!database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))continue;
  const columns=database.prepare('PRAGMA table_info('+quote(name)+')').all().map(c=>c.name),rows=new Map();
  for(const row of database.prepare('SELECT '+columns.map(quote).join(',')+' FROM '+quote(name)).iterate()){
   const digest=hash(JSON.stringify(row));rows.set(digest,(rows.get(digest)??0)+1);
  }
  result[name]={columns,rows};
 }
 return result;
}
function unchanged(before,database){
 const counts={};
 for(const [name,expected]of Object.entries(before)){
  const found=new Map();for(const row of database.prepare('SELECT '+expected.columns.map(quote).join(',')+' FROM '+quote(name)).iterate()){const digest=hash(JSON.stringify(row));found.set(digest,(found.get(digest)??0)+1);}
  for(const [digest,count]of expected.rows)assert.ok((found.get(digest)??0)>=count,'Original rows changed in '+name);
  counts[name]={preserved:[...expected.rows.values()].reduce((a,b)=>a+b,0),after:[...found.values()].reduce((a,b)=>a+b,0)};
 }
 return counts;
}
async function backup(from,to){const db=new Database(from,{readonly:true,fileMustExist:true});try{assert.equal(db.pragma('integrity_check',{simple:true}),'ok');await db.backup(to);}finally{db.close();}}
const original=new Database(source,{readonly:true,fileMustExist:true});
let originalInventory,originalCounts;
try{originalInventory=inventory(original);originalCounts={messages:original.prepare('SELECT COUNT(*) n FROM ai_messages').get().n,versions:original.prepare('SELECT COUNT(*) n FROM ai_workflow_versions').get().n,pending:original.prepare("SELECT COUNT(*) n FROM ai_clarifications WHERE status='pending'").get().n};assert.ok(originalCounts.messages>500&&originalCounts.versions>0);await original.backup(path.join(working,'workspace.sqlite'));}finally{original.close();}
const checkpoint=source+'.ai-checkpoints.db';await backup(checkpoint,path.join(working,'workspace.sqlite.ai-checkpoints.db'));
await fs.copyFile(projects,path.join(working,'projects.json'));
const archive=path.join(run,'baseline.zip');await runFile('git',['archive','--format=zip','--output='+archive,pinned],{cwd:root,windowsHide:true,maxBuffer:1024*1024});
const zip=await JSZip.loadAsync(await fs.readFile(archive));let extracted=0,total=0;
for(const entry of Object.values(zip.files)){
 if(entry.dir)continue;const destination=path.resolve(sourceTree,entry.name);
 assert.ok(destination.startsWith(sourceTree+path.sep)&&!entry.name.split('/').includes('..'),'Unsafe baseline archive path');
 const data=await entry.async('nodebuffer');total+=data.length;assert.ok(++extracted<10000&&total<100*1024*1024);
 await fs.mkdir(path.dirname(destination),{recursive:true});await fs.writeFile(destination,data,{flag:'wx'});
}
await fs.symlink(path.join(standalone,'node_modules'),path.join(sourceTree,'standalone/node_modules'),'junction');
const baselinePackage=JSON.parse(await fs.readFile(path.join(sourceTree,'standalone/package.json'),'utf8'));
assert.equal(baselinePackage.scripts.build,'npm run typecheck && vite build');for(const hook of ['prebuild','postbuild','pretypecheck','posttypecheck'])assert.equal(baselinePackage.scripts[hook],undefined,'Review new build hook first');
const buildAt=cwd=>process.platform==='win32'
 ?runFile(path.join(process.env.SystemRoot??'C:\\Windows','System32/cmd.exe'),['/d','/s','/c','npm run build'],{cwd,windowsHide:true,timeout:120000,maxBuffer:4*1024*1024})
 :runFile('npm',['run','build'],{cwd,windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});
const targetBuild=await buildAt(standalone);
const build=await buildAt(path.join(sourceTree,'standalone'));
await fs.writeFile(path.join(run,'baseline-build.log'),build.stdout+build.stderr);
const fixture=JSON.parse((await runFile(process.execPath,[path.join(standalone,'tests/seed-migration-approval.mjs'),sourceTree,path.join(working,'workspace.sqlite')],{cwd:standalone,windowsHide:true,timeout:30000,maxBuffer:1024*1024})).stdout.trim());
await backup(path.join(working,'workspace.sqlite'),path.join(run,'before.sqlite'));
await backup(path.join(working,'workspace.sqlite.ai-checkpoints.db'),path.join(run,'before-checkpoints.sqlite'));
const beforeDb=new Database(path.join(run,'before.sqlite'),{readonly:true});const beforeInventory=inventory(beforeDb);beforeDb.close();
async function serve(tree,directory){
 const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const env={...process.env,PORT:String(port),LANGVISION_BIND:'127.0.0.1',LANGVISION_DATA_DIR:directory,LANGVISION_DB:path.join(directory,'workspace.sqlite'),LANGVISION_LLAMA_AUTOSTART:'0',LANGVISION_WINDOWS_UI_ENABLED:'0',LANGVISION_BROWSER_INTERACTIVE:'0'};
 delete env.LANGVISION_PUBLIC_ORIGIN;delete env.LANGVISION_OPERATOR_PASSWORD;delete env.CHRONOSQL_ASSISTANT_CHECKPOINT_DB;
 const child=spawn(process.execPath,['server/index.js'],{cwd:path.join(tree,'standalone'),env,windowsHide:true,stdio:['ignore','pipe','pipe']});let logs='';child.stdout.on('data',value=>logs=(logs+value).slice(-16384));child.stderr.on('data',value=>logs=(logs+value).slice(-16384));
 const base='http://127.0.0.1:'+port;
 for(let i=0;i<150;i++){if(child.exitCode!==null)throw new Error('Copied server failed: '+logs.slice(-2000));try{if((await fetch(base+'/api/ready')).ok)return {child,base,logs:()=>logs};}catch{}await new Promise(resolve=>setTimeout(resolve,100));}
 child.kill();throw new Error('Copied server startup timed out');
}
async function stop(server){server.child.kill();await Promise.race([once(server.child,'exit'),new Promise(resolve=>setTimeout(resolve,5000))]);}
async function inspect(server,label){
 const response=await fetch(server.base+'/api/assistant/conversations/'+fixture.conversationId);assert.ok(response.ok);const value=await response.json();
 assert.equal(value.clarification.id,fixture.clarificationId);assert.equal(value.clarification.status,'pending');
 const grant=await fetch(server.base+'/api/coding-workspace').then(r=>r.json());assert.equal(grant.granted,false,'No project grant survives restart implicitly');
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const page=await browser.newPage({viewport:{width:1440,height:900}});await page.goto(server.base);await page.getByRole('group',{name:'Conversations',exact:true}).getByRole('button',{name:'Migration pending approval fixture',exact:false}).click();await page.locator(`[data-testid="assistant-clarification"][data-clarification-id="${fixture.clarificationId}"]`).waitFor({timeout:15000});
  // Redact every user/model-content area before retaining a screenshot.
  await page.addStyleTag({content:'.assistant-markdown,.lv-thread-item,.lv-project-item,.lv-rail-project-folder,.lv-review-card pre,.lv-review-card p { visibility:hidden!important; }'});
  await page.screenshot({path:path.join(run,label+'.png')});
 }finally{await browser.close();}
 assert.equal((await fs.readdir(fixture.candidate)).includes('not-executed'),false,'Pending approval executed during migration');
}
const migrated=await serve(root,working);let migrationCounts;
try{await inspect(migrated,'migrated-pending');const db=new Database(path.join(working,'workspace.sqlite'),{readonly:true});try{migrationCounts=unchanged(beforeInventory,db);assert.equal(db.pragma('integrity_check',{simple:true}),'ok');}finally{db.close();}}finally{await stop(migrated);}
await fs.copyFile(path.join(run,'before.sqlite'),path.join(rollback,'workspace.sqlite'));await fs.copyFile(path.join(run,'before-checkpoints.sqlite'),path.join(rollback,'workspace.sqlite.ai-checkpoints.db'));await fs.copyFile(projects,path.join(rollback,'projects.json'));
assert.equal(hash(await fs.readFile(path.join(rollback,'workspace.sqlite'))),hash(await fs.readFile(path.join(run,'before.sqlite'))));
const restored=await serve(sourceTree,rollback);let rollbackCounts;
try{await inspect(restored,'rollback-pending');const db=new Database(path.join(rollback,'workspace.sqlite'),{readonly:true});try{rollbackCounts=unchanged(beforeInventory,db);assert.equal(db.pragma('integrity_check',{simple:true}),'ok');}finally{db.close();}}finally{await stop(restored);}
const finalOriginal=new Database(source,{readonly:true});try{unchanged(originalInventory,finalOriginal);}finally{finalOriginal.close();}
const evidence=path.join(root,'evidence/harness-v2/migration');await fs.mkdir(evidence,{recursive:true});
for(const name of ['migrated-pending.png','rollback-pending.png'])await fs.copyFile(path.join(run,name),path.join(evidence,name));
const report={caseId:'MIGRATION-01',passed:true,pinnedBaseline:pinned,originalCounts,fixture:{pendingApproval:true,realLangGraphCheckpoint:true,modelExecuted:false,mutationExecuted:false},migrationCounts,rollbackCounts,baselineBuild:{passed:true,logHash:hash(build.stdout+build.stderr)},targetBuild:{passed:true,logHash:hash(targetBuild.stdout+targetBuild.stderr)},runnerHash:hash(await fs.readFile(fileURLToPath(import.meta.url))),nativeSQLite:Database.name,node:process.version,privateBackupLocation:run,redactedScreenshots:true,at:new Date().toISOString()};
await fs.writeFile(path.join(evidence,'verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
