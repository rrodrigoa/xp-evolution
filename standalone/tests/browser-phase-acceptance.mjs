import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
export async function verifyPhaseUi(browser,base){
 assert.equal(process.env.LANGVISION_BROWSER_FIXTURE,'1');
 const api=async(route,body)=>{const response=await fetch(new URL('/api/'+route,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:response.status,value:await response.json()};};
 const project=(await api('projects',{name:'Phase controls '+Date.now()})).value,page=await browser.newPage({viewport:{width:1440,height:960}});
 let assertions=0;const equal=(...args)=>{assertions++;assert.equal(...args);};
 const phase=()=>api('evolution/phase?workspaceId='+project.id);
 try{
  await page.goto(base.href);await page.getByRole('group',{name:'Projects',exact:true}).getByRole('button',{name:project.name,exact:true}).click();
  await page.getByRole('button',{name:'Graph Lab · Experiments',exact:false}).click();
  const panel=page.getByTestId('lv-evolution-studio'),controls=page.getByLabel('Evolution phase');await controls.waitFor();
  let state=(await phase()).value;equal(state.phase.mode,'teacher');equal(state.learnerAllowed,false);equal(state.advancementAvailable,false);
  await panel.getByRole('checkbox').click();
  await panel.getByText('Enabled for this project',{exact:true}).waitFor();equal((await phase()).value.learnerAllowed,false);
  await controls.getByRole('button',{name:'Stop evolution',exact:true}).click();await controls.getByRole('button',{name:'Reset stop in teacher mode',exact:true}).waitFor();
  state=(await phase()).value;equal(state.phase.killed,true);equal(state.phase.revision,1);equal(state.audit.length,1);
  equal((await api('evolution/settings?workspaceId='+project.id)).value.enabled,false);
  equal((await api('evolution/settings',{workspaceId:project.id,enabled:true})).status,409);
  equal((await api('evolution/phase',{workspaceId:project.id,next:'teacher',expectedRevision:0,operatorConsent:true,resetKillSwitch:true})).status,422);
  await page.reload();await page.getByRole('button',{name:'Graph Lab · Experiments',exact:false}).click();
  await page.getByLabel('Evolution phase').getByRole('button',{name:'Reset stop in teacher mode',exact:true}).click();
  await page.getByLabel('Evolution phase').getByRole('button',{name:'Reset stop in teacher mode',exact:true}).waitFor({state:'hidden'});
  await page.getByLabel('Evolution phase').getByRole('button',{name:'Stop evolution',exact:true}).waitFor();
  state=(await phase()).value;equal(state.phase.mode,'teacher');equal(state.phase.killed,false);equal(state.phase.revision,2);equal(state.audit.length,2);
  equal((await api('evolution/settings?workspaceId='+project.id)).value.enabled,false);
  equal((await api('evolution/phase',{workspaceId:project.id,next:'supervised',expectedRevision:2,operatorConsent:true,gate:{passed:true,evidenceHash:'a'.repeat(64)}})).status,422);
  if(process.env.LANGVISION_SCREENSHOT_DIR){await page.screenshot({path:path.join(process.env.LANGVISION_SCREENSHOT_DIR,'phase-controls.png')});await fs.writeFile(path.join(process.env.LANGVISION_SCREENSHOT_DIR,'phase-controls.json'),JSON.stringify({passed:true,assertions,phase:state.phase,audit:state.audit,modelExecuted:false,scope:'teacher default, explicit operator stop/reset, CAS and denied self-certified advancement; no M3/M4 autonomy acceptance claim'},null,2));}
  console.log('Phase control browser smoke passed: teacher default, latched stop, denied enable/advancement, CAS and audited reset.');
 }catch(error){if(process.env.LANGVISION_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.LANGVISION_SCREENSHOT_DIR,'phase-failure.png')}).catch(()=>{});throw error;}
 finally{await page.close();}
}
