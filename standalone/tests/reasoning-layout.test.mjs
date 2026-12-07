import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {chromium} from 'playwright';

test('reasoning Markdown nested list items retain readable width instead of inheriting numbered-row columns',{skip:process.env.LANGVISION_TEST_WEB_BROWSER!=='1'},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});try{const page=await browser.newPage({viewport:{width:700,height:400}}),css=fs.readFileSync(new URL('../client/src/executionTheme.css',import.meta.url),'utf8');await page.setContent(`<style>${css}</style><main style="width:600px;background:#202024;color:white"><p>Declared layout regression fixture</p><ol class="lv-thinking-lines"><li><span>1</span><div><ul><li id="nested">This provider-returned Markdown list must use the available paragraph width and remain readable.</li></ul></div></li></ol></main>`);
 const measured=await page.locator('#nested').evaluate(node=>({display:getComputedStyle(node).display,width:node.getBoundingClientRect().width}));assert.equal(measured.display,'list-item');assert.ok(measured.width>300,JSON.stringify(measured));const target=path.resolve(import.meta.dirname,'../../evidence/recovery/reasoning-nested-list-layout.png');fs.mkdirSync(path.dirname(target),{recursive:true});await page.screenshot({path:target});
 }finally{await browser.close();}
});
