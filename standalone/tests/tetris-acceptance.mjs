// Opt-in live scenario. This controller uses the visible UI bridge, never agent.submit.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {allowsTetrisReview} from './tetris-approval-policy.mjs';
import {verifyTetrisCandidate} from './verify-tetris-candidate.mjs';
import {TETRIS_PROMPT} from './tetris-scenario.mjs';
export {TETRIS_PROMPT} from './tetris-scenario.mjs';
const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
const base=new URL(process.env.XP_EVOLUTION_URL??'http://127.0.0.1:8780');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname),'Local service required');
const report=path.join(root,'.integration','tetris-acceptance');await fs.mkdir(report,{recursive:true});
async function api(route,body){const response=await fetch(new URL('/api/acceptance/'+route,base),{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const result=await response.json();if(!response.ok)throw new Error(result.error);return result;}
// Explicit opt-in authorizes only this disposable candidate folder + isolated runner.
function policy(approval){
  return allowsTetrisReview(approval,{consent:process.env.XP_E2E_APPROVE_TETRIS==='1'});
}
let run=process.env.XP_E2E_RUN;
const workspaceId=run?(await api('runs/'+run)).workspaceId:process.env.XP_E2E_PROJECT;
assert.ok(workspaceId,'Set XP_E2E_PROJECT and grant a disposable game folder in the UI first.');
async function candidateGrant(){const status=await fetch(new URL('/api/coding-workspace?workspaceId='+encodeURIComponent(workspaceId),base)).then(response=>response.json());const choices=status.roots??(status.granted?[status]:[]);if(process.env.XP_E2E_FOLDER)return choices.find(value=>value.folderId===process.env.XP_E2E_FOLDER)??{granted:false};assert.ok(choices.length<=1,'Select the disposable folder explicitly with XP_E2E_FOLDER when this project has multiple authorized roots.');return choices[0]??{granted:false};}
const grant=await candidateGrant();
assert.ok(grant.granted,'Explicitly authorize the disposable candidate folder in Project folders before starting. This test never grants folders.');
assert.equal(grant.workspaceId,workspaceId,'Grant belongs to another project');
const candidateRoot=await fs.realpath(grant.root);
assert.ok(candidateRoot.toLowerCase().startsWith((root+path.sep).toLowerCase()),'Scenario writes must stay in this checkout');
assert.ok(!['standalone','docs','.git'].some(part=>path.relative(root,candidateRoot).split(path.sep)[0]===part),'Grant a disposable candidate folder, not product sources');
if(!run)run=(await api('runs',{workspaceId,prompt:TETRIS_PROMPT,
 ...(process.env.XP_E2E_PROTECTED_COMPLETION==='1'?{protectedVerification:{suiteId:'tetris-behavior-v1',folderId:grant.folderId,operatorConsent:true}}:{})})).id;
console.log(JSON.stringify({run,report}));
let last='',finished=false,lastProgress='',progressPoll=0;const timeoutMs=Number(process.env.XP_E2E_TIMEOUT_MS??-1);assert.ok(timeoutMs===-1||Number.isFinite(timeoutMs)&&timeoutMs>0,'Use -1 or a positive acceptance timeout');const deadline=timeoutMs===-1?Infinity:Date.now()+timeoutMs,decisions=new Set(),manualReviews=new Set();
try{
  while(Date.now()<deadline){
    const s=await api('runs/'+run);
    if(s.executionId&&Date.now()-progressPoll>15000){progressPoll=Date.now();const progress=await api('runs/'+run+'/progress');const signature=JSON.stringify([progress.status,progress.windowResults,progress.successfulWrites,progress.passingTestRuns,progress.newObservations,progress.repeatedObservations,progress.emptySearches,progress.failedAttempts,progress.reviewRecommended]);if(signature!==lastProgress){lastProgress=signature;console.log(JSON.stringify({supervision:progress}));await fs.appendFile(path.join(report,run+'-progress.jsonl'),JSON.stringify({at:new Date().toISOString(),...progress})+'\n');}}
    const currentGrant=await candidateGrant();
    assert.ok(currentGrant.granted&&currentGrant.workspaceId===workspaceId&&currentGrant.root===grant.root,'Disposable folder lease changed or was revoked during acceptance; do not continue without operator review.');
    if(process.env.XP_E2E_REQUIRE_EXACT==='1')assert.equal(s.promptHash,createHash('sha256').update(TETRIS_PROMPT).digest('hex'),'The exact scenario prompt was replaced by a follow-up.');
    const compact={state:s.state,node:s.node?.nodeId,approval:s.approval?.id,receipts:s.toolReceipts.total??s.toolReceipts.sampleSize,ui:s.commands[0]?.status,submissionObserved:s.submissionObserved};
    const key=JSON.stringify(compact);if(key!==last){console.log(key);await fs.appendFile(path.join(report,run+'.jsonl'),JSON.stringify({at:new Date().toISOString(),...compact})+'\n');last=key;}
    if(s.commands[0]?.status==='failed')throw new Error('Visible UI command failed: '+s.commands[0].ack?.error);
    if(s.commands[0]?.status==='canceled')throw new Error('UI command canceled before execution.');
    if(s.approval&&!decisions.has(s.approval.id)){
      const {approval}=await api('runs/'+run+'/approval');
      await fs.writeFile(path.join(report,run+'-review.json'),JSON.stringify(approval,null,2));
      if(!policy(approval)){
        if(process.env.XP_E2E_KEEP_REVIEW_PENDING!=='1')throw new Error('Review required; inspect '+run+'-review.json and decide with e2e-run.mjs.');
        if(!manualReviews.has(approval.id)){manualReviews.add(approval.id);console.log(JSON.stringify({operatorReviewRequired:true,run,approvalId:approval.id,reviewFile:path.join(report,run+'-review.json')}));}
      }else{decisions.add(approval.id);await api('runs/'+run+'/decision',{clarificationId:approval.id,response:'approve'});}
    }
    if(s.submissionObserved!==false&&!s.running&&!s.approval&&s.executionId&&s.commands.every(c=>!['queued','dispatched'].includes(c.status))){
      if(['failed','canceled','interrupted'].includes(s.state))throw new Error(s.final?.text??'Pipeline failed or interrupted');
      if(!['idle','generating','awaiting-clarification'].includes(s.state)){finished=true;break;}
      // Conversation returns to idle after a final response; require actual final evidence.
      if(s.final){finished=true;break;}
    }
    await new Promise(resolve=>setTimeout(resolve,2000));
  }
  assert.ok(finished,'Acceptance timed out; this is a failed test, not a pass.');
  const evidence=await api('runs/'+run+'/evidence');await fs.writeFile(path.join(report,run+'-evidence.json'),JSON.stringify(evidence,null,2));
  assert.ok(evidence.receipts.some(r=>r.name==='workspace.edit'&&r.success&&r.operation==='write'),'No real file write');
  const exactPrompt=(await api('runs/'+run)).promptHash===createHash('sha256').update(TETRIS_PROMPT).digest('hex');
  if(exactPrompt)assert.ok(evidence.receipts.some(r=>r.success&&['web.fetch','web.snapshot'].includes(r.name)),'No actual research source was opened for the exact prompt');
  const writes=new Map(evidence.receipts.filter(r=>r.name==='workspace.edit'&&r.success&&r.operation==='write').map(r=>[r.path,r]));
  for(const [name,receipt] of writes){
    const actual=await fs.realpath(path.resolve(candidateRoot,name));
    assert.ok(actual.toLowerCase().startsWith((candidateRoot+path.sep).toLowerCase()),'Candidate file escaped grant');
    assert.equal(createHash('sha256').update(await fs.readFile(actual)).digest('hex'),receipt.sha256,'Candidate differs from its actual write receipt: '+name);
  }
  assert.ok(evidence.receipts.some(r=>r.name==='workspace.run'&&r.success&&r.testSummary?.passed&&r.testSummary.count>=8),'No verified Python behavior suite with at least eight tests');
  const complete=t=>t.status==='completed'&&(t.subtasks??[]).every(complete);
  assert.ok(evidence.tasks?.length&&evidence.tasks.every(complete),'Requested outcomes are incomplete');
  console.log(JSON.stringify({pipeline:'passed',run,exactPrompt}));
  const oracle=await verifyTetrisCandidate(candidateRoot);
  assert.equal(oracle.exitCode,0,'Independent candidate contract failed; see '+oracle.report);
  console.log(JSON.stringify({candidate:'passed',run,report:oracle.report}));
}catch(error){
  // Keep the visible UI alive long enough to acknowledge Stop. Closing the test
  // browser first would leave an unfinished model execution without its driver.
  let stopEvidence=null;
  try{
    let current=await api('runs/'+run);
    if(current.running||current.approval){
      await api('runs/'+run+'/cancel',{});const stopDeadline=Date.now()+10000;
      do{current=await api('runs/'+run);if(!current.running&&!current.approval)break;await new Promise(resolve=>setTimeout(resolve,200));}while(Date.now()<stopDeadline);
      stopEvidence={running:current.running,approval:current.approval?.id??null,command:current.commands[0],stopped:!current.running&&!current.approval};
    }
  }catch(stopError){stopEvidence={stopped:false,error:stopError.message};}
  const diagnostics=await api('runs/'+run+'/diagnostics').catch(e=>({error:e.message}));
  const evidence=await api('runs/'+run+'/evidence').catch(e=>({error:e.message}));
  await fs.writeFile(path.join(report,run+'-failure.json'),JSON.stringify({error:error.message,stopEvidence,diagnostics,evidence},null,2));
  console.error(error.message);process.exitCode=1;
}
