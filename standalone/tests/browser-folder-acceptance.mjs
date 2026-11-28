import nodeAssert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** Explicit disposable-service fixture; never run automatically against the operator's database. */
export async function verifyFolderUi(browser,base){
 let assertions=0;const assert={equal(...args){assertions++;nodeAssert.equal(...args);},ok(...args){assertions++;nodeAssert.ok(...args);}};
 assert.equal(process.env.LANGVISION_BROWSER_FIXTURE,'1');
 const checkout=fileURLToPath(new URL('../..',import.meta.url)),parent=path.join(checkout,'.integration','test-tmp');
 fs.mkdirSync(parent,{recursive:true});const directory=fs.mkdtempSync(path.join(parent,'folder-ui-'));
 const a=path.join(directory,'Root A'),b=path.join(directory,'Root B');fs.mkdirSync(a);fs.mkdirSync(b);
 for(const root of [a,b])fs.writeFileSync(path.join(root,'preserve.txt'),'operator fixture: preserve');
 const api=async(route,body)=>{const r=await fetch(new URL('/api/'+route,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const value=await r.json();assert.ok(r.ok,JSON.stringify(value));return value;};
 const project=await api('projects',{name:'Folder acceptance '+Date.now()});await api('projects/'+project.id+'/folders',{path:a});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 try{
  await page.goto(base.href);await page.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:project.name,exact:true}).click();
  await page.getByRole('button',{name:'Project folders',exact:true}).click();
  const row=name=>page.locator('.lv-folder-row').filter({hasText:name});
  await row('Root A').getByRole('button',{name:'Grant access',exact:true}).click();
  await page.getByRole('dialog',{name:'Edit folder access'}).getByRole('button',{name:'Grant access',exact:true}).click();
  await row('Root A').getByRole('button',{name:'Edit granted access'}).waitFor();
  assert.equal((await api('coding-workspace')).write,false);
  page.once('dialog',dialog=>dialog.accept());await row('Root A').getByTitle('Remove folder reference (does not delete files)').click();
  await page.getByText('No folders yet. Add a project root to begin.',{exact:true}).waitFor();
  assert.equal((await api('coding-workspace')).granted,false);
  assert.equal(fs.readFileSync(path.join(a,'preserve.txt'),'utf8'),'operator fixture: preserve');
  async function add(root){
   await page.getByRole('button',{name:'Add folder',exact:true}).click();await page.getByLabel('Absolute local folder path').fill(root);
   await page.getByRole('dialog',{name:'Add folder',exact:true}).getByRole('button',{name:'Add folder',exact:true}).click();
   await row(path.basename(root)).getByRole('button',{name:'Grant access',exact:true}).waitFor();
  }
  await add(a);assert.equal((await api('coding-workspace')).granted,false);
  for(const root of [a,b]){
   if(root===b)await add(b);
   await row(path.basename(root)).getByRole('button',{name:'Grant access',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'Edit folder access'});
   await dialog.getByLabel('Grant duration',{exact:true}).selectOption(root===a?'1h':'session');
   for(const width of [1024,2560]){
    await page.setViewportSize({width,height:900});const box=await dialog.boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=width,'Folder modal clipped');
   }
   await dialog.getByRole('button',{name:'Grant access',exact:true}).click();await row(path.basename(root)).getByRole('button',{name:'Edit granted access'}).waitFor();
  }
  const both=await api('coding-workspace');assert.equal(both.roots.length,2);assert.equal(both.ambiguous,true);
  await row('Root A').getByRole('button',{name:'Revoke access',exact:true}).click();await row('Root A').getByRole('button',{name:'Grant access',exact:true}).waitFor();
  const remaining=await api('coding-workspace');assert.equal(remaining.roots.length,1);assert.equal(remaining.root,b);
  assert.equal(remaining.duration,'session');assert.equal(remaining.expiresAt,null);
  // A second tab begins in General workspace. Its switch must revoke only that
  // page's previous project, not this tab's currently granted project.
  const otherPage=await browser.newPage({viewport:{width:1440,height:900}});
  try{await otherPage.goto(base.href);const switched=otherPage.waitForResponse(response=>response.url().endsWith('/api/projects/active/revoke')&&response.request().postDataJSON()?.workspaceId==='default');await otherPage.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:project.name,exact:true}).click();assert.equal((await switched).status(),200);
   await otherPage.locator(`[data-conversation-id]`).waitFor();
   const afterSwitch=await api('coding-workspace');assert.equal(afterSwitch.granted,true);assert.equal(afterSwitch.root,b);assert.equal(afterSwitch.expiresAt,null);
  }finally{await otherPage.close();}
  for(const root of [a,b])assert.equal(fs.readFileSync(path.join(root,'preserve.txt'),'utf8'),'operator fixture: preserve');
  await page.getByRole('button',{name:'Revoke all access'}).click();
  await page.getByText('Coding workspace access revoked.',{exact:true}).waitFor();
  assert.equal((await api('coding-workspace')).granted,false);
  console.log('FOLDER-01 browser acceptance passed: remove sole folder, zero-root state, re-add without grant, per-root grants and revocation, files preserved.');
  const evidence=process.env.LANGVISION_SCREENSHOT_DIR??path.join(checkout,'evidence','harness-v2',path.basename(directory));fs.mkdirSync(evidence,{recursive:true});
  assert.ok(fs.realpathSync(evidence).startsWith(fs.realpathSync(checkout)+path.sep));
  await page.screenshot({path:path.join(evidence,'folder-01.png'),fullPage:true});
  const sources=['standalone/tests/browser-folder-acceptance.mjs','standalone/server/multiRootWorkspace.js','standalone/server/workspaceProjects.js','standalone/client/src/components/assistant/ProjectRail.jsx'];
  fs.writeFileSync(path.join(evidence,'folder-01.json'),JSON.stringify({caseId:'FOLDER-01',status:'passed',assertions,platform:process.platform,node:process.version,browser:browser.version(),at:new Date().toISOString(),sources:sources.map(file=>({file,sha256:createHash('sha256').update(fs.readFileSync(path.join(checkout,file))).digest('hex')}))},null,2)+'\n');
 }catch(error){
  console.error('Folder UI failure state:',await page.locator('.lv-project-settings').innerText());
  console.error('Folder metadata:',JSON.stringify(await api('projects/'+project.id)));
  await page.screenshot({path:path.join(parent,'folder-ui-failure.png'),fullPage:true});throw error;
 }finally{
  await page.close();assert.ok(fs.realpathSync(directory).startsWith(fs.realpathSync(parent)+path.sep));fs.rmSync(directory,{recursive:true,force:true});
 }
}
