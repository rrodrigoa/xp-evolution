import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const standalone=fileURLToPath(new URL('..',import.meta.url)),root=path.dirname(standalone);
const proof=JSON.parse(await fs.readFile(path.join(root,'evidence','live-skill-flow.json'),'utf8'));
assert.equal(proof.state,'idle');
const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');
const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
const server=spawn(process.execPath,['server/index.js'],{cwd:standalone,windowsHide:true,stdio:'ignore',env:{...process.env,PORT:String(port),LANGVISION_DB:proof.workspaceDb,LANGVISION_DATA_DIR:path.dirname(proof.workspaceDb),LANGVISION_LLAMA_AUTOSTART:'0'}});
let browser;
try{
  const base=`http://127.0.0.1:${port}`;let ready=false;
  for(let i=0;i<100;i++){try{ready=(await fetch(base+'/api/projects')).ok;}catch{}if(ready)break;await new Promise(resolve=>setTimeout(resolve,100));}
  assert.ok(ready);
  browser=await chromium.launch({headless:true,channel:'msedge'});
  const page=await browser.newPage({viewport:{width:1600,height:1050}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('langvision-active-project','skill-smoke'));
  await page.goto(base);
  await page.getByTestId('langvision-desktop').waitFor();
  await page.getByRole('button',{name:'Agent skills',exact:false}).click();
  await page.getByRole('button',{name:/gh-fix-ci/}).first().click();
  await page.getByRole('button',{name:'Preview instructions before enabling'}).click();
  await page.getByText(/Operator instruction preview/).waitFor();
  await page.screenshot({path:path.join(root,'evidence','screenshots','live-skill-atlas.png'),fullPage:true});
  await page.getByRole('navigation',{name:'xp-evolution views'}).getByRole('button',{name:'Historia',exact:true}).click();
  const skillEvidence=page.getByTestId('historia-skills');await skillEvidence.waitFor({timeout:30000});
  await skillEvidence.locator('summary').click();
  await skillEvidence.scrollIntoViewIfNeeded();
  assert.match(await skillEvidence.textContent(),/2e45c71cdf8690b5/);
  await page.screenshot({path:path.join(root,'evidence','screenshots','live-skill-historia.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('On-disk live skill execution reopened in Skill Atlas and Historia with exact hash.');
}finally{
  await browser?.close();server.kill();await Promise.race([once(server,'exit'),new Promise(resolve=>setTimeout(resolve,3000))]);
}
