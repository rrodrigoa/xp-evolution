import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import Database from 'better-sqlite3';
export async function verifyCodeModeUi(browser,base){
 assert.equal(process.env.LANGVISION_BROWSER_FIXTURE,'1');
 const response=await fetch(new URL('/api/projects',base),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Code Mode acceptance '+Date.now()})});assert.ok(response.ok);const project=await response.json();
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 const {stdout}=await promisify(execFile)(process.execPath,[fileURLToPath(new URL('./seed-code-mode-ui.mjs',import.meta.url)),project.id],{cwd:fileURLToPath(new URL('..',import.meta.url)),env,windowsHide:true,timeout:30000,maxBuffer:1024*1024});
 const fixture=JSON.parse(stdout.trim().split(/\r?\n/).at(-1)),page=await browser.newPage({viewport:{width:1440,height:960}});
 let assertions=0;const equal=(...args)=>{assertions++;assert.equal(...args);};
 const output=process.env.LANGVISION_SCREENSHOT_DIR;
 try{
  await page.goto(base.href);await page.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:project.name,exact:true}).click();
  await page.getByRole('group',{name:'Conversations',exact:true}).getByRole('button',{name:'Code Mode 11-operation fixture',exact:false}).click();
  const card=page.getByTestId('assistant-code-mode');await card.waitFor();equal(await card.getAttribute('data-code-mode-step-count'),'11');equal(await card.getAttribute('data-code-mode-status'),'warning');
  await card.getByText('11 declared actions dispatched · 1 unused',{exact:true}).waitFor();
  const program=card.locator('details.lv-code-mode-source').first();await program.locator('summary').first().click();
  const code=program.locator('pre.lv-code-mode-code').first();equal(await code.textContent(),fixture.source);
  await program.getByRole('button',{name:'Format for reading',exact:true}).click();await program.getByText('Formatted display only · copying uses the original source',{exact:true}).waitFor();
  assert.notEqual(await code.textContent(),fixture.source);assertions++;
  for(const text of ['"a;{b}"','`literal ${"value"} unchanged`','C:\\new\\test']){assert.ok((await code.textContent()).includes(text));assertions++;}
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  await page.evaluate(()=>{const original=navigator.clipboard.writeText.bind(navigator.clipboard);navigator.clipboard.writeText=async text=>{window.__xpCopiedSource=text;return original(text);};});
  await program.getByRole('button',{name:'Copy',exact:true}).click();
  equal(await page.evaluate(()=>window.__xpCopiedSource),fixture.source);
  // Windows' text clipboard converts LF to CRLF after the browser receives the
  // unchanged source. Verify text content and separately verify exact download.
  equal((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r\n/g,'\n'),fixture.source.replace(/\r\n/g,'\n'));
  const downloadPromise=page.waitForEvent('download');await program.getByRole('button',{name:'Download original source',exact:true}).click();
  const download=await downloadPromise;equal(await fs.readFile(await download.path(),'utf8'),fixture.source);
  await program.getByRole('button',{name:'Show original source',exact:true}).click();equal(await code.textContent(),fixture.source);
  const steps=card.locator('details.lv-code-mode-steps > ol > li');equal(await steps.count(),11);equal(await steps.filter({hasText:'Recorded failure'}).count(),1);
  await program.getByText('Expanded recorded operations (display only)',{exact:true}).click();
  const expanded=await program.locator('details pre code').textContent();equal((expanded.match(/await tools\.call/g)??[]).length,11);assert.ok(expanded.includes('missing.txt'));assertions++;
  const db=new Database(process.env.LANGVISION_DB,{readonly:true});try{
   const row=db.prepare('SELECT request_json FROM ai_primitive_calls WHERE execution_id=? AND request_id=?').get(fixture.executionId,fixture.requestId);
   const actual=JSON.parse(row.request_json).arguments;equal(actual.code,fixture.source);equal(actual.authorizedCalls.length,12);
   equal(db.prepare('SELECT count(*) n FROM ai_tool_calls WHERE conversation_id=?').get(fixture.conversationId).n,11);
  }finally{db.close();}
  if(output){await page.screenshot({path:path.join(output,'code-mode-11.png')});await fs.writeFile(path.join(output,'code-01-02.json'),JSON.stringify({caseIds:['CODE-01','CODE-02'],passed:true,assertions,fixture:{...fixture,source:undefined},browser:browser.version(),at:new Date().toISOString()},null,2));}
  console.log('CODE-01 browser acceptance passed: 12 declared reads, 11 actual native tool attempts, failed child and unused action.');
  console.log('CODE-02 browser acceptance passed: parser display, unchanged clipboard input (Windows EOL conversion disclosed), exact download and persisted arguments.');
 }finally{await page.close();}
}
