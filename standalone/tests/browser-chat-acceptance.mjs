import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import Database from 'better-sqlite3';
import {blankPrimitiveAgent,createPrimitiveNode,validatePrimitiveAgent} from '../shared/primitiveAgentModel.js';
export async function verifyChatUi(browser,base){
 assert.equal(process.env.LANGVISION_BROWSER_FIXTURE,'1','Disposable browser service only');
 const api=async(route,body)=>{const r=await fetch(new URL('/api/'+route,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});assert.ok(r.ok);return r.json();};
 const project=await api('projects',{name:'Chat acceptance '+Date.now()});
 const conversation=await api('assistant/conversations',{workspaceId:project.id,title:'History 530 fixture',surface:'ai'});
 const token=randomUUID(),db=new Database(process.env.LANGVISION_DB,{fileMustExist:true});
 // Real on-disk data fixture, not model or execution proof. No tool receipts are seeded.
 try{
  const insert=db.prepare('INSERT INTO ai_messages(message_id,conversation_id,sequence,role,content,surface,payload_json,created_at) VALUES(?,?,?,?,?,?,?,?)');
  db.transaction(()=>{for(let i=1;i<=530;i++)insert.run(token+'-'+i,conversation.id,i,'assistant',`History fixture ${i}\n\n`+(i===530?'```python\nlong_line = "'+('long_code_'.repeat(100))+'"\n```':'Reference paragraph.'),'ai',null,new Date().toISOString());})();
 }finally{db.close();}
 const page=await browser.newPage({viewport:{width:1440,height:900}});const errors=[];page.on('pageerror',error=>errors.push(error.message));
 page.on('response',response=>{if(response.url().endsWith('/api/projects/active/revoke')&&!response.ok())void response.text().then(text=>console.error('Project switch revoke failed:',response.status(),text.slice(0,1200)));});
 const output=process.env.LANGVISION_SCREENSHOT_DIR;let assertions=0;const check=(value,message)=>{assertions++;assert.ok(value,message);};
 try{
  await page.goto(base.href);
  await page.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:project.name,exact:true}).click();
  await page.getByRole('group',{name:'Conversations',exact:true}).getByRole('button',{name:'History 530 fixture',exact:false}).click();
  const panel=page.locator(`[data-conversation-id="${conversation.id}"]`),messages=page.getByTestId('assistant-messages');
  await panel.waitFor();await messages.getByText('History fixture 530',{exact:true}).waitFor();
  const widths=[];
  for(const width of [1024,1440,1920,2560]){
   await page.setViewportSize({width,height:900});await page.waitForTimeout(100);
   const measure=await page.evaluate(()=>{
    const panel=document.querySelector('.assistant-panel'),pre=document.querySelector('.assistant-markdown pre');
    const bounds=panel.getBoundingClientRect();return {viewport:innerWidth,bodyWidth:document.documentElement.scrollWidth,panelWidth:bounds.width,right:bounds.right,left:bounds.left,code:pre?{width:pre.clientWidth,scrollWidth:pre.scrollWidth}:null};
   });
   check(measure.bodyWidth<=width+1,'Page has horizontal overflow at '+width);check(measure.left>=0&&measure.right<=width+1,'Chat clipped at '+width);
   check(measure.code&&measure.code.scrollWidth>measure.code.width,'Long code must scroll inside the block');widths.push(measure);
   if(output)await page.screenshot({path:path.join(output,'chat-'+width+'.png')});
  }
  check(widths.at(-1).panelWidth>widths[0].panelWidth+500,'Chat failed to use available center width');
  await page.setViewportSize({width:1440,height:900});
  const ids=()=>messages.locator('[data-memory-message-id]').evaluateAll(items=>items.map(item=>item.dataset.memoryMessageId));
  const visibleAnchor=()=>messages.evaluate(el=>{
   const bounds=el.getBoundingClientRect(),item=[...el.querySelectorAll('[data-memory-message-id]')].find(item=>item.getBoundingClientRect().bottom>=bounds.top&&item.getBoundingClientRect().top<bounds.bottom);
   return item?{id:item.dataset.memoryMessageId,offset:item.getBoundingClientRect().top-bounds.top}:null;
  });
  let pageAnchor=null;
  const historyRoute='**/api/assistant/conversations/'+conversation.id+'/history?*';
  const observeHistory=async route=>{const response=await route.fetch();pageAnchor=await visibleAnchor();await route.fulfill({response});};
  await page.route(historyRoute,observeHistory);
  // Exercise real history cursors far beyond the initial 60-message page.
  for(let i=0;i<7;i++){
   const before=await ids();await page.getByRole('button',{name:'Load earlier messages',exact:true}).click();
   await page.waitForFunction(first=>document.querySelector('[data-testid="assistant-messages"] [data-memory-message-id]')?.getAttribute('data-memory-message-id')!==first,before[0]);
   const after=await ids();check(after.length<=240,'History exceeded resident rendering cap');check(new Set(after).size===after.length,'Duplicate message after history page merge');
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   check(Boolean(pageAnchor),'No visible message anchor was captured');
   const offset=await messages.locator(`[data-memory-message-id="${pageAnchor.id}"]`).evaluate(item=>item.getBoundingClientRect().top-item.closest('[data-testid="assistant-messages"]').getBoundingClientRect().top);
   check(Math.abs(offset-pageAnchor.offset)<=2,'History page moved the retained visible anchor');
  }
  check(!(await ids()).includes(token+'-530'),'Older browsing should evict the latest page');
  await page.getByRole('button',{name:'Load newer messages',exact:true}).click();
  await page.getByRole('button',{name:'Jump to latest message and follow new messages',exact:true}).click();
  await messages.getByText('History fixture 530',{exact:true}).waitFor();check((await ids()).length<=240,'Jump latest retained old history');
  await page.unroute(historyRoute,observeHistory);
  // Delay a real endpoint response, then switch. No fabricated history body.
  const live=await api('assistant/conversations',{workspaceId:project.id,title:'Live transport fixture',surface:'ai'});
  let releaseResponse,historyStarted;
  const released=new Promise(resolve=>releaseResponse=resolve),started=new Promise(resolve=>historyStarted=resolve);
  let aborted=false;page.on('requestfailed',request=>{if(request.url().includes('/'+conversation.id+'/history?'))aborted=true;});
  const delayed=async route=>{const response=await route.fetch();historyStarted();await released;await route.fulfill({response}).catch(()=>{});};
  await page.route(historyRoute,delayed);
  await page.getByRole('button',{name:'Load earlier messages',exact:true}).click();await started;
  // Refresh the project list to expose the newly created ordinary conversation.
  await page.reload();
  await page.getByRole('group',{name:'Conversations',exact:true}).getByRole('button',{name:'Live transport fixture',exact:false}).click();
  await page.locator(`[data-conversation-id="${live.id}"]`).waitFor();releaseResponse();
  await page.waitForTimeout(150);check(aborted,'Switch/reload did not cancel the stale browser history request');
  check(await messages.locator(`[data-memory-message-id^="${token}-"]`).count()===0,'Old history contaminated the new conversation');
  await page.unroute(historyRoute,delayed);
  // Real saved v5 graph and actual service SSE; deterministic data fixture, no LLM.
  const marker='Live SSE fixture '+randomUUID(),definition=blankPrimitiveAgent('History transport fixture');
  for(const graph of [definition,definition.executionWorkflow]){
   const start=createPrimitiveNode('start','receive'),end=createPrimitiveNode('end','respond');
   start.operationVersion=end.operationVersion=2;start.settings.input={value:{answerMarkdown:marker}};
   end.settings.mode=graph===definition?'publish':'return';graph.nodes=[start,end];graph.edges=[{id:'deliver',source:'receive',target:'respond',name:'Deliver fixture'}];
  }
  assert.deepEqual(validatePrimitiveAgent(definition),[]);
  const saved=await api('assistant/workflows',{workspaceId:project.id,definition});
  await api('assistant/workflows/'+saved.id+'/activate',{workspaceId:project.id});
  await api('assistant/conversations/'+live.id+'/messages',{content:'Exercise deterministic transport fixture',surface:'ai',context:{mode:'plan'}});
  await messages.getByText(marker,{exact:true}).waitFor();check(await messages.getByText(marker,{exact:true}).count()===1,'Live SSE publication was duplicated');
  check(errors.length===0,'Browser errors: '+errors.join('; '));
  const files=['standalone/client/src/components/assistant/AssistantPanel.tsx','standalone/client/src/xpEvolution.css','standalone/shared/chatPresentation.js'];
  const checkout=new URL('../../',import.meta.url);const sourceHashes={};
  for(const file of files)sourceHashes[file]=createHash('sha256').update(await fs.readFile(new URL(file,checkout))).digest('hex');
  const receipt={caseId:'CHAT-01',passed:true,assertions,browser:browser.version(),widths,dataFixture:{messages:530,modelExecuted:false,toolReceipts:0},historySmoke:'two-way real endpoint, bounded DOM, deduplication, retained plain-message anchor, jump-latest, stale fetch cancellation and actual saved-graph SSE publication; grouped-tool anchor and byte-limit matrix remain separate',sourceHashes,at:new Date().toISOString()};
  if(output)await fs.writeFile(path.join(output,'chat-01.json'),JSON.stringify(receipt,null,2));
  console.log('CHAT-01 browser acceptance passed: responsive center and scrollable long code at 1024–2560px; 530-message history smoke.');
 }catch(error){if(output)await page.screenshot({path:path.join(output,'chat-failure.png')}).catch(()=>{});throw error;}
 finally{await page.close();}
}
