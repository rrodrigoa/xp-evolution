// Explicit operator-run acceptance. Uses a disposable service and a visible UI driver.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {observeLlamaBudget} from '../server/observedLlamaBudget.js';
import {INKLING_MODEL,INKLING_ENDPOINT} from '../server/inferenceConfig.js';
const base=process.env.XP_EVOLUTION_URL;
const target=new URL(base);
assert.ok(target.hostname==='127.0.0.1'&&Number(target.port)>=1024&&target.port!=='8780'&&process.env.XP_V2_DISPOSABLE==='1','Explicit disposable local V2 service is required.');
let allocation;
const readyDeadline=Date.now()+180000;
while(Date.now()<readyDeadline){
 allocation=await observeLlamaBudget({model:INKLING_MODEL,baseUrl:INKLING_ENDPOINT,numCtx:32768});
 if(allocation.verified)break;
 await new Promise(resolve=>setTimeout(resolve,1000));
}
assert.ok(allocation?.verified,'Actual fixed Inkling allocation must be ready before starting acceptance');
console.log(JSON.stringify({runtimeAllocation:allocation}));
const r=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'V2 live Tetris '+Date.now()})});
assert.ok(r.ok);const project=await r.json();
const child=promisify(execFile);
const cwd=fileURLToPath(new URL('..',import.meta.url));
const env={...process.env,XP_EVOLUTION_URL:base};
if(process.env.XP_E2E_AGENT==='default')console.log(JSON.stringify({agent:'default saved coding graph',operatorTransformation:false}));
else {const compact=await child(process.execPath,['scripts/compact-coding-agent.mjs',project.id,'--apply'],{cwd,env,windowsHide:true});console.log(compact.stdout.trim());}
const browser=await chromium.launch({channel:'msedge',headless:false});
const page=await browser.newPage({viewport:{width:1440,height:960}});
const report=fileURLToPath(new URL('../../.integration/tetris-acceptance/',import.meta.url));
await fs.mkdir(report,{recursive:true});
page.on('request',request=>{
 if(request.method()!=='GET'&&/\/api\/(projects.*(?:grant|activate|revoke)|coding-workspace)/.test(request.url()))
  void fs.appendFile(report+'v2-ui-grants.jsonl',JSON.stringify({at:new Date().toISOString(),method:request.method(),url:request.url()})+'\n');
});
try{
 await page.goto(base);
 await page.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:project.name,exact:true}).click();
 await page.getByRole('navigation',{name:'xp-evolution views'}).getByRole('button',{name:'Agent',exact:true}).click();
 await page.getByText('Automatic intent',{exact:false}).first().waitFor();
 let connected=false;
 for(let i=0;i<40;i++){
  const response=await fetch(base+'/api/acceptance/ui/sessions');const value=await response.json();
  if(value.sessions.some(s=>s.state?.workspaceId===project.id&&s.state?.visible&&!s.busy)){connected=true;break;}
  await page.waitForTimeout(250);
 }
 assert.ok(connected,'Visible UI acceptance driver did not connect');
 console.log(JSON.stringify({project:project.id,browser:'visible',base}));
 const fixture=await child(process.execPath,['scripts/prepare-tetris-fixture.mjs',project.id,'--apply'],{cwd,env,windowsHide:true});
 console.log(fixture.stdout.trim());
 process.env.XP_E2E_PROJECT=project.id;process.env.XP_E2E_REQUIRE_EXACT='1';process.env.XP_E2E_APPROVE_TETRIS='1';process.env.XP_E2E_PROTECTED_COMPLETION='1';
 await import('./tetris-acceptance.mjs');
 await page.screenshot({path:report+'v2-live-final.png',fullPage:true});
}catch(error){
 await page.screenshot({path:report+'v2-live-error.png',fullPage:true}).catch(()=>{});throw error;
}finally{await browser.close();}
