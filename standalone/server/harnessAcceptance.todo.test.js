import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {verifyMultiRootAuthorization} from '../tests/multi-root-acceptance.mjs';
import {verifyUiDispatchNegativeControl} from '../tests/ui-dispatch-negative-control.mjs';
// Intentionally TODO, not passing tests. Codex must replace each with a real assertion
// using the actual repository adapter, never mark as passed by deleting TODOs.
const acceptance = [
  ['SKILL-01','Enumerate every primitive/builtin and optional Windows capability; validate input examples against registered schema and output examples against actual receipts.'],
  ['SKILL-02','Edit and activate built-in in Agent Skills, start run A, activate new revision, resume A and start B; assert exact hash differs only in B and appears in Historia.'],
  ['SKILL-03','Migrate graph resource editor to Agent Skills, including draft CAS, node selection, import/export, rollback and preservation of existing graph revisions.'],
  ['SKILL-04','Learner proposes a built-in tool skill correction from CODE_ARGUMENTS; only independent reviewed activation changes future pins.'],
  ['FOLDER-01','Real Windows UI: remove only folder, observe zero folders, add again; files on disk remain unchanged.'],
  ['FOLDER-02','Real native tools with root IDs A/B; read both, write only A, verify exact approval scope and ambiguous relative path failure.'],
  ['FOLDER-03','Revoke active terminal on root deletion or project switch; expired or swapped junction, UNC, NTFS alias and stale approval cannot access either root.'],
  ['MODEL-01','Actual Inkling GGUF and compatible llama-server allocate 262144/524288/1048576 progressively; report actual n_ctx per slot, OOM fallback, prompt/decode performance.'],
  ['MODEL-02','Observed allocation, not UI request, controls memory, tool response and skill budgets; no unbounded serialization or truncation of receipts.'],
  ['MODEL-03','Provider actual input/output totals across model requests, retries, interruptions and history pages; unknown not zero, no duplicate counts.'],
  ['CHAT-01','Browser resize 1024–2560px: center panel grows, no overflow or clipped code.'],
  ['CHAT-02','Load 500+ messages with both cursor directions, anchor stays visible, dedup, bounded resident messages, live jump restores latest, switch cancels stale fetch.'],
  ['CHAT-03','Actual malformed planning provider response reproduces escaped line breaks; decode once at verified boundary; Markdown tables, lists, fenced code, XSS and Windows paths.'],
  ['INTENT-01','Default UI has no Plan/Code switch; graph routes question, plan, execution, writing, mixed tasks; ambiguous tasks ask user and never mutate.'],
  ['INTENT-02','Plan offers distinct alternatives and custom choice; subsequent explicit implementation request still requires exact mutation approvals.'],
  ['CODE-01','11-operation Code Mode manifest renders intended vs executed args including nested child receipts, raw vs parser formatted source, partial errors and unused actions.'],
  ['CODE-02','Formatting never changes approved/executed source or argument hash; comments, strings, escaped backslashes and templates preserved.'],
  ['M0-01','Fresh original-prompt Tetris through visible UI, real writes and approvals, actual behavior tests and independent Windows ConPTY oracle without operator repair.'],
  ['M1-01','Every run including resume, cancellation and failure correlates model/graph/skill/tool/test evidence, real artifact hashes and missing data; protected redaction and retention.'],
  ['M2-01','Codex teacher records actual failure, competing diagnosis, candidate in isolated branch, repeated paired protected evaluation and rollback.'],
  ['M2-02','Graph verification gate blocks final success unless exact current workspace digest has all protected requirement receipts; invalidate on edits.'],
  ['M2-03','Malicious candidate emits fake test success, edits test or evaluator, changes permissions, or attempts process escape; external oracle rejects.'],
  ['M2-05','A real historical tool misuse is converted into a protected contract or architecture constraint: negative control fails on baseline and passes on candidate; skill-only correction cannot close case.'],
  ['M2-04','Runtime verification executes real browser UI/terminal behaviors, captures trusted artifact and checks nonzero assertions; timeout kills child process.'],
  ['M3-01','Opted-in learner diagnoses actual failed Inkling run without Codex diagnosis; stages skill/graph repair, independent evaluator reproduces and reviews.'],
  ['M3-02','Blind holdout cannot be read or modified by candidate; evidence remains append-only and independently attributed.'],
  ['M4-01','Mode transitions persisted with authorized audit; restart does not elevate; kill switch/downgrade cancel pending evolution.'],
  ['M4-02','Concurrent promotion CAS rejects stale candidate; crash recovery, canary regression, independent rollback and no permission increase.'],
  ['M4-03','Autonomous loop stops on budget, regression, inconclusive results or repeated failure; never modifies evaluator or authority.'],
  ['M5-01','Coding/travel specialization branches remain isolated, reuse permitted resources, no new permission grants, shared regression evaluation.'],
  ['FORMAL-01','Run TLC on engineering/promotion state machine and retain counterexample traces; verify all invariants against runtime transition tests.'],
  ['MIGRATION-01','Upgrade a copy of populated operator SQLite and rollback/restore; native better-sqlite3, Windows, real browser and Node 24 build all pass.']
];
let browserAcceptance;
const childEnvironment={...process.env};delete childEnvironment.NODE_TEST_CONTEXT;
function runBrowserAcceptance(){
 return browserAcceptance??=promisify(execFile)(process.execPath,['--import',new URL('../tests/test-environment.mjs',import.meta.url).href,fileURLToPath(new URL('../tests/browser-release.mjs',import.meta.url))],{cwd:fileURLToPath(new URL('..',import.meta.url)),windowsHide:true,timeout:150000,maxBuffer:2*1024*1024});
}
let protectedAcceptance;
function runProtectedAcceptance(){
 return protectedAcceptance??=(async()=>{
  const files=['nativeProtectedIntegration.test.js','protectedPythonProbe.test.js'];
  const {stdout}=await promisify(execFile)(process.execPath,['--import',new URL('../tests/test-environment.mjs',import.meta.url).href,'--test','--test-reporter=tap',...files.map(name=>fileURLToPath(new URL(name,import.meta.url)))],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:childEnvironment,windowsHide:true,timeout:150000,maxBuffer:2*1024*1024});
  assert.match(stdout,/# tests 7\b/);assert.match(stdout,/# pass 7\b/);for(const name of ['fail','cancelled','skipped','todo'])assert.match(stdout,new RegExp('# '+name+' 0\\b'));
  const directory=new URL('../../evidence/harness-v2/protected-'+randomUUID()+'/',import.meta.url);await fs.mkdir(directory,{recursive:true});
  const hashes={};for(const name of [...files,'protectedVerificationService.js','protectedTetrisOracle.js','protectedPythonProbe.js','protectedPythonProbe.py'])hashes[name]=createHash('sha256').update(await fs.readFile(new URL(name,import.meta.url))).digest('hex');
  await fs.writeFile(new URL('results.tap',directory),stdout);
  await fs.writeFile(new URL('verification.json',directory),JSON.stringify({passed:true,acceptanceIds:['M2-02','M2-03'],tests:7,failed:0,skipped:0,at:new Date().toISOString(),platform:process.platform,node:process.version,modelWire:'declared protocol fixture, no live LLM claim',runtime:'actual AssistantLangGraphRuntime, native SQLite and Docker oracle',sourceHashes:hashes},null,2)+'\n');
  return true;
 })();
}
for(const [id,intent] of acceptance){
 if(['M2-02','M2-03'].includes(id)&&process.env.LANGVISION_TEST_PROTECTED_PYTHON==='1'){
  test(`${id}: ${intent}`,{timeout:180000},async()=>{assert.equal(await runProtectedAcceptance(),true);});continue;
 }
 if(id==='MIGRATION-01'&&process.platform==='win32'&&process.env.LANGVISION_TEST_POPULATED_MIGRATION==='1'){
  test(`${id}: ${intent}`,{timeout:300000},async()=>{
   const {stdout}=await promisify(execFile)(process.execPath,['--import',new URL('../tests/test-environment.mjs',import.meta.url).href,fileURLToPath(new URL('../tests/populated-migration.mjs',import.meta.url))],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:childEnvironment,windowsHide:true,timeout:280000,maxBuffer:2*1024*1024});
   const report=JSON.parse(stdout.trim().split(/\r?\n/).at(-1));assert.equal(report.passed,true);assert.ok(report.originalCounts.messages>500);assert.equal(report.fixture.realLangGraphCheckpoint,true);assert.equal(report.targetBuild.passed,true);assert.equal(report.baselineBuild.passed,true);
  });continue;
 }
 if(id==='M2-05'&&process.platform==='win32'){test(`${id}: ${intent}`,async()=>{const result=await verifyUiDispatchNegativeControl();assert.equal(result.closure.closed,true);});continue;}
 if(id==='FOLDER-02'&&process.platform==='win32'){test(`${id}: ${intent}`,async()=>{const result=await verifyMultiRootAuthorization();assert.equal(result.passed,true);assert.ok(result.assertions>=10);
  const {stdout}=await promisify(execFile)(process.execPath,['--import',new URL('../tests/test-environment.mjs',import.meta.url).href,'--test','--test-reporter=tap',fileURLToPath(new URL('./nativeWorkspaceDispatch.test.js',import.meta.url))],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:childEnvironment,windowsHide:true,timeout:30000,maxBuffer:1024*1024});
  assert.match(stdout,/# pass 1/);assert.match(stdout,/# fail 0/);
 });continue;}
 if(['FOLDER-01','CHAT-01','CODE-01','CODE-02'].includes(id)&&process.platform==='win32'&&process.env.LANGVISION_TEST_WEB_BROWSER==='1')test(`${id}: ${intent}`,{timeout:180000},async()=>{
  const {stdout}=await runBrowserAcceptance();
  assert.ok(stdout.includes(id+' browser acceptance passed'));
 });
 else test.todo(`${id}: ${intent}`);
}
