import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {digestJson} from './deterministicHarness.js';
import {createProtectedCompletionGate} from './protectedCompletionGate.js';
import {protectedTetrisOracle,TETRIS_SLICES} from './protectedTetrisOracle.js';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {TETRIS_PUBLIC_CONTRACT} from '../shared/tetrisPublicContract.js';
const sha=contents=>createHash('sha256').update(contents).digest('hex');
const fail=(message,status=422)=>Object.assign(new Error(message),{status});
const suite='tetris-behavior-v1';
const evaluatorHash=digestJson(['./protectedTetrisOracle.js','./protectedPythonProbe.js','./protectedPythonProbe.py'].map(name=>sha(readFileSync(new URL(name,import.meta.url)))));
const plan=Object.freeze({id:suite,requirements:['geometry','board','game','render','cli'],checks:[{
 id:'tetris.external-behavior',verifier:suite,layer:'integration',required:true,
 covers:['geometry','board','game','render','cli'],dependsOn:[],timeoutMs:180000,input:{evaluatorHash}
}]});
/** Operator-owned plans are immutable and scoped to one existing conversation.
 * The service exports no candidate/model tool and accepts no executable source,
 * arbitrary verifier, shell, expected answer, or candidate-provided receipt. */
export function createProtectedVerificationService({db,coding,conversationForId,isRunning=()=>false,onReport=()=>{}}){
 db.exec(`CREATE TABLE IF NOT EXISTS lv_protected_plans (
  conversation_id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,folder_id TEXT NOT NULL,
  suite TEXT NOT NULL,plan_hash TEXT NOT NULL,plan_json TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS lv_protected_reports (
  id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,conversation_id TEXT NOT NULL,run_id TEXT NOT NULL,
  plan_hash TEXT NOT NULL,subject_hash TEXT NOT NULL,report_hash TEXT NOT NULL,report_json TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS lv_protected_artifacts (sha256 TEXT PRIMARY KEY,body_json TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS lv_protected_slice_cache(workspace_id TEXT NOT NULL,fingerprint TEXT NOT NULL,result_json TEXT NOT NULL,PRIMARY KEY(workspace_id,fingerprint));`);
 const find=identity=>db.prepare('SELECT * FROM lv_protected_plans WHERE conversation_id=? AND workspace_id=?').get(identity.conversationId,identity.workspaceId);
 const specFor=identity=>{const row=find(identity);if(!row)return null;
  if(row.plan_hash!==digestJson(plan)||row.suite!==suite)throw fail('Pinned protected evaluator differs from this deployment; a new conversation and operator review are required.',409);
  return {plan:JSON.parse(row.plan_json),planHash:row.plan_hash,folderId:row.folder_id};};
 function snapshot(identity,folderId){
  coding.authorization({folderId},{identity});
  const value=coding.recoverySnapshot(identity.workspaceId,{folderId})[0];if(!value)throw fail('Protected verification requires its explicitly granted folder.',403);
  // Lease identity also participates: regrant/revoke cannot revive old proof.
  return {files:value.files,hash:digestJson({workspaceId:identity.workspaceId,folderId,leaseId:value.leaseId,
   files:value.files.map(file=>({path:file.path,sha256:sha(file.contents),mode:file.mode??null})).sort((a,b)=>a.path.localeCompare(b.path))})};
 }
 function register({workspaceId,conversationId,folderId,suiteId,operatorConsent}){
  if(operatorConsent!==true||suiteId!==suite||typeof folderId!=='string'||!folderId)throw fail('Explicit operator consent and a registered protected suite/folder are required.');
  const conversation=conversationForId(conversationId);
  if(!conversation||conversation.workspaceId!==workspaceId)throw fail('Conversation belongs to another project.',403);
  if(isRunning(conversationId))throw fail('A protected plan must be pinned before execution starts.',409);
  if(conversation.messages?.some(message=>message.role==='user'))throw fail('Protected requirements cannot be added retroactively; start a new conversation.',409);
  snapshot({workspaceId,conversationId},folderId);
  const existing=find({workspaceId,conversationId}),planHash=digestJson(plan);
  if(existing){if(existing.folder_id!==folderId||existing.plan_hash!==planHash||existing.suite!==suite)throw fail('Protected conversation plan is immutable.',409);return metadata(existing);}
  db.prepare('INSERT INTO lv_protected_plans VALUES(?,?,?,?,?,?,?)').run(conversationId,workspaceId,folderId,suite,planHash,JSON.stringify(plan),new Date().toISOString());
  return metadata(find({workspaceId,conversationId}));
 }
 const metadata=row=>row?{conversationId:row.conversation_id,workspaceId:row.workspace_id,folderId:row.folder_id,suiteId:row.suite,planHash:row.plan_hash,createdAt:row.created_at}:null;
 const verify=createProtectedCompletionGate({resolvePlan:specFor,registry:new Map(),
  snapshot:async identity=>snapshot(identity,specFor(identity).folderId).hash,
  bindRegistry:async({identity,spec})=>new Map([[suite,async({check,subjectHash,signal})=>{
   const current=snapshot(identity,spec.folderId);
   if(current.hash!==subjectHash)throw fail('Workspace changed before verification.');
   const files=current.files.filter(file=>/^tetris\/.+\.py$/.test(file.path)).map(file=>({path:file.path,contents:new TextDecoder('utf-8',{fatal:true}).decode(file.contents)}));
   const leaseSignal=coding.verificationSignal({folderId:spec.folderId},{identity});
   const result=await protectedTetrisOracle(files,{signal:signal?AbortSignal.any([signal,leaseSignal]):leaseSignal});
   // Store only assertion counts and fixed case identifiers. Candidate exceptions,
   // source contents and terminal output never enter an exportable report.
   const artifact={suiteId:suite,oracleHash:result.oracleHash,subject:result.subject,
    outcomes:result.outcomes.map(({id,status,assertions})=>({id,status,assertions})),assertions:result.assertions};
   const artifactHash=digestJson(artifact);
   db.prepare('INSERT OR IGNORE INTO lv_protected_artifacts VALUES(?,?)').run(artifactHash,JSON.stringify(artifact));
   return {checkId:check.id,subjectHash,status:result.passed?'passed':'failed',artifactHash,assertions:result.assertions};
  }]]),
  recordReport:async({identity,report,decision,currentHash})=>{
   const id=randomUUID(),reportHash=digestJson(report),now=new Date().toISOString();
   db.prepare('INSERT INTO lv_protected_reports VALUES(?,?,?,?,?,?,?,?,?)').run(id,identity.workspaceId,identity.conversationId,identity.userMessageId,report.planHash,currentHash,reportHash,JSON.stringify({report,decision}),now);
   await onReport({id,identity,planHash:report.planHash,subjectHash:currentHash,reportHash,allowed:decision.allowed,blocking:report.blocking,createdAt:now});
  }
 });
 async function completionGate(request){
  const decision=await verify(request);
  if(decision.applies&&decision.allowed===false&&decision.reportHash){
   const row=db.prepare('SELECT report_json FROM lv_protected_reports WHERE workspace_id=? AND conversation_id=? AND report_hash=? ORDER BY rowid DESC LIMIT 1').get(request.identity.workspaceId,request.identity.conversationId,decision.reportHash);
   const outcomes=JSON.parse(row.report_json).report.outcomes;
   const failures=[];
   for(const outcome of outcomes){
    const artifact=outcome.artifactHash?db.prepare('SELECT body_json FROM lv_protected_artifacts WHERE sha256=?').get(outcome.artifactHash):null;
    if(artifact)for(const item of JSON.parse(artifact.body_json).outcomes)if(item.status!=='passed')failures.push(item.id);
   }
   return {...decision,failedCases:failures.slice(0,40)};
  }
  return decision;
 }
 completionGate.publicContract=identity=>{const spec=specFor(identity);return spec?{suiteId:suite,planHash:spec.planHash,...TETRIS_PUBLIC_CONTRACT}:null;};
 return {register,completionGate,plan:identity=>metadata(find(identity)),
  checkpointEvidence(identity,roots){
   const spec=specFor(identity);if(!spec)return {status:'neutral',references:[]};const root=roots.find(value=>value.folderId===spec.folderId);if(!root)return {status:'neutral',references:[]};
   const subjectHash=digestJson({workspaceId:identity.workspaceId,folderId:spec.folderId,leaseId:root.leaseId,files:root.files.map(file=>({path:file.path,sha256:sha(file.contents),mode:file.mode??null})).sort((a,b)=>a.path.localeCompare(b.path))});
   const report=db.prepare('SELECT id,report_hash,report_json FROM lv_protected_reports WHERE workspace_id=? AND run_id=? AND subject_hash=? AND plan_hash=? ORDER BY rowid DESC LIMIT 1').get(identity.workspaceId,identity.userMessageId,subjectHash,spec.planHash);if(!report)return {status:'neutral',references:[]};const result=JSON.parse(report.report_json);return {status:result.decision.allowed===true?'passed':'failed',references:[{id:report.id,sha256:report.report_hash,subjectHash,planHash:spec.planHash}]};
  },
  async verifySlice(identity,slice){
   if(!TETRIS_SLICES.includes(slice))throw fail('Unknown protected slice.',400);const spec=specFor(identity);if(!spec)throw fail('An operator-pinned protected plan is required.',409);if(isRunning(identity.conversationId))throw fail('Wait for a quiescent execution boundary.',409);
   const current=snapshot(identity,spec.folderId),image=(await promisify(execFile)('docker',['image','inspect','python:3.12-slim','--format','{{.Id}}'],{windowsHide:true,timeout:10000,maxBuffer:1024})).stdout.trim();if(!/^sha256:[a-f0-9]{64}$/.test(image))throw fail('Pinned local Python image is unavailable.');
   const fingerprint=digestJson({subjectHash:current.hash,evaluatorHash,planHash:spec.planHash,image,slice}),cached=db.prepare('SELECT result_json FROM lv_protected_slice_cache WHERE workspace_id=? AND fingerprint=?').get(identity.workspaceId,fingerprint);
   if(cached)return {...JSON.parse(cached.result_json),cached:true};
   const files=current.files.filter(file=>/^tetris\/.+\.py$/.test(file.path)).map(file=>({path:file.path,contents:new TextDecoder('utf-8',{fatal:true}).decode(file.contents)})),result=await protectedTetrisOracle(files,{slice,signal:coding.verificationSignal({folderId:spec.folderId},{identity})});
   if(result.subject.runtimeImage!==image||snapshot(identity,spec.folderId).hash!==current.hash)throw fail('Dependencies changed during protected slice.',409);
   const compact={workspaceId:identity.workspaceId,conversationId:identity.conversationId,slice,fingerprint,subjectHash:current.hash,evaluatorHash,image,passed:result.passed,assertions:result.assertions,total:result.outcomes.length,failedCases:result.outcomes.filter(value=>value.status!=='passed').map(value=>value.id),modelCalls:0,completionAuthority:false,cached:false};
   if(result.passed)db.prepare('INSERT OR IGNORE INTO lv_protected_slice_cache VALUES(?,?,?)').run(identity.workspaceId,fingerprint,JSON.stringify(compact));return compact;
  },
  purge(workspaceId){
   db.transaction(()=>{
    db.prepare('DELETE FROM lv_protected_reports WHERE workspace_id=?').run(workspaceId);
    db.prepare('DELETE FROM lv_protected_plans WHERE workspace_id=?').run(workspaceId);
    db.prepare('DELETE FROM lv_protected_slice_cache WHERE workspace_id=?').run(workspaceId);
    db.exec(`DELETE FROM lv_protected_artifacts WHERE sha256 NOT IN (
     SELECT json_extract(outcome.value,'$.artifactHash') FROM lv_protected_reports,
     json_each(report_json,'$.report.outcomes') outcome WHERE json_extract(outcome.value,'$.artifactHash') IS NOT NULL)`);
   })();
  },
  reports(identity){return db.prepare('SELECT id,run_id runId,plan_hash planHash,subject_hash subjectHash,report_hash reportHash,report_json,created_at createdAt FROM lv_protected_reports WHERE workspace_id=? AND conversation_id=? ORDER BY rowid DESC LIMIT 100').all(identity.workspaceId,identity.conversationId).map(({report_json,...row})=>({...row,...JSON.parse(report_json)}));}};
}
