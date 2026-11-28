// Recovery for an orphaned disposable test driver; clicks the real visible Stop.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const base=new URL(process.env.XP_EVOLUTION_URL??''),id=process.argv[2];
assert.ok(base.hostname==='127.0.0.1'&&base.port!=='8780'&&process.env.XP_V2_DISPOSABLE==='1');
assert.match(id??'',/^acceptance-[0-9a-f-]{36}$/);
const api=async route=>{const r=await fetch(new URL('/api/'+route,base));assert.ok(r.ok);return r.json();};
let status=await api('acceptance/runs/'+id);
const project=(await api('projects')).projects.find(p=>p.id===status.workspaceId);assert.match(project?.name??'',/^V2 live Tetris /);
if(!status.running&&!status.approval){console.log(JSON.stringify({id,alreadyStopped:true,state:status.state}));}
else{
 const conversation=await api('assistant/conversations/'+status.conversationId),browser=await chromium.launch({channel:'msedge',headless:false});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});await page.goto(base.href);
  await page.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:project.name,exact:false}).click();
  const thread=page.getByRole('group',{name:'Conversations',exact:true}).getByRole('button',{name:conversation.title,exact:false});await thread.click();
  await page.getByRole('button',{name:'Stop assistant',exact:true}).click();
  const deadline=Date.now()+15000;
  do{status=await api('acceptance/runs/'+id);if(!status.running&&!status.approval)break;await page.waitForTimeout(200);}while(Date.now()<deadline);
  assert.ok(!status.running&&!status.approval,'The actual service did not confirm Stop');
  const output=new URL('../../.integration/tetris-acceptance/',import.meta.url);await fs.mkdir(output,{recursive:true});
  await page.screenshot({path:new URL(id+'-stopped.png',output).pathname.replace(/^\/([A-Za-z]:)/,'$1')});
  console.log(JSON.stringify({id,stopped:true,state:status.state}));
 }finally{await browser.close();}
}
