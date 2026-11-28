/**
 * LangVision ship-ready browser smoke, run only against a local built server.
 * No model invocation, real tool execution or permissions are granted here.
 *
 * LANGVISION_BASE_URL=http://127.0.0.1:8780 node tests/shipready-browser.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import {verifyFolderUi} from './browser-folder-acceptance.mjs';
import {verifyChatUi} from './browser-chat-acceptance.mjs';

const base = new URL(process.env.LANGVISION_BASE_URL ?? 'http://127.0.0.1:8780');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname), 'Smoke test must target a local development server');
const browser=await chromium.launch({headless:true, channel:process.env.PLAYWRIGHT_CHANNEL ?? 'msedge'});
const shotDir=process.env.LANGVISION_SCREENSHOT_DIR;
if(shotDir)fs.mkdirSync(shotDir,{recursive:true});
let failed=false;
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const response=await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:25000});
  assert.ok(response?.ok(),`App responded ${response?.status()}`);
  await page.getByTestId('langvision-desktop').waitFor({timeout:15000});
  await page.getByRole('navigation',{name:'xp-evolution views'}).getByRole('button',{name:'Agent',exact:true}).click();
  assert.equal(await page.getByRole('group',{name:'Agent execution mode'}).count(),0);
  await page.getByText('Automatic intent', {exact:false}).first().waitFor();
  await page.getByText('Writes and terminal actions require explicit approval.',{exact:false}).first().waitFor();
  if(shotDir)await page.screenshot({path:path.join(shotDir,'agent-chat.png'),fullPage:true});
  const graph=page.getByRole('navigation',{name:'xp-evolution views'}).getByRole('button',{name:'Graph'});
  await graph.click();
  await page.getByTestId('ai-primitive-designer').waitFor({timeout:20000});
  assert.ok(await page.getByRole('button',{name:'Fit all'}).isVisible());
  await page.getByRole('button',{name:'Fit all'}).click();
  if(shotDir)await page.screenshot({path:path.join(shotDir,'agent-graph.png'),fullPage:true});
  await page.getByRole('navigation',{name:'xp-evolution views'}).getByRole('button',{name:'Historia'}).click();
  await page.getByRole('searchbox',{name:'Find an execution'}).waitFor({timeout:15000}).catch(async()=>{
    await page.locator('#lv-history-search').waitFor({timeout:15000});
  });
  if(shotDir)await page.screenshot({path:path.join(shotDir,'historia.png'),fullPage:true});
  for (const [label,heading] of [['Agent skills','Skill Atlas'],['Project memory','Conversation memory'],['Local models','llama.cpp runtime']]) {
    await page.getByRole('button',{name:label,exact:false}).first().click();
    await page.getByRole('heading',{name:heading,exact:false}).first().waitFor();
    if(shotDir)await page.screenshot({path:path.join(shotDir,label.replaceAll(' ','-')+'.png'),fullPage:true});
  }
  assert.deepEqual(errors,[],`Browser runtime errors: ${errors.join('; ')}`);
  if(process.env.LANGVISION_BROWSER_FIXTURE==='1')await verifyFolderUi(browser,base);
  if(process.env.LANGVISION_BROWSER_FIXTURE==='1')await verifyChatUi(browser,base);
  if(process.env.LANGVISION_BROWSER_FIXTURE==='1')await (await import('./browser-code-mode-acceptance.mjs')).verifyCodeModeUi(browser,base);
  if(process.env.LANGVISION_BROWSER_FIXTURE==='1')await (await import('./browser-phase-acceptance.mjs')).verifyPhaseUi(browser,base);
  console.log('Browser smoke passed: automatic intent, approval notice, graph Fit, Historia filters.');
} catch(error) {
  failed=true;console.error('Ship-ready browser smoke failed:',error);
} finally {await browser.close();}
if(failed)process.exitCode=1;
