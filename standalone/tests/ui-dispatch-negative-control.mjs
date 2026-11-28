import fs from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {verifyUiProjectDispatch} from './ui-project-dispatch.mjs';
import {assessCorrectionClosure} from '../server/correctionClosure.js';
import {digestJson} from '../server/deterministicHarness.js';
const baseline='c34759cc4357632c75810ccca021b717264ee10d';
const hash=value=>createHash('sha256').update(value).digest('hex');
export async function verifyUiDispatchNegativeControl(){
 const root=fileURLToPath(new URL('../..',import.meta.url));
 const candidateUrl=new URL('../server/uiAcceptance.js',import.meta.url);
 const baselineUrl=new URL('../server/.acceptance-baseline-'+randomUUID()+'.mjs',import.meta.url);
 const {stdout:source}=await promisify(execFile)('git',['show',baseline+':standalone/server/uiAcceptance.js'],{cwd:root,windowsHide:true,maxBuffer:1024*1024});
 const candidate=await fs.readFile(candidateUrl);
 const plan={version:1,checks:[{id:'ui-project-dispatch',required:true,layer:'integration',oracleHash:hash(await fs.readFile(new URL('./ui-project-dispatch.mjs',import.meta.url)))}]};
 const planHash=digestJson(plan);let negative;
 try{
  await fs.writeFile(baselineUrl,source,{flag:'wx'});
  try{await verifyUiProjectDispatch(baselineUrl);assert.fail('Negative control unexpectedly passed');}
  catch(error){
   assert.equal(error.code,'ERR_ASSERTION');assert.equal(error.actual,'dispatched');assert.equal(error.expected,'queued');
   negative={name:error.name,code:error.code,actual:error.actual,expected:error.expected,message:error.message};
  }
 }finally{await fs.unlink(baselineUrl);}
 const positive=await verifyUiProjectDispatch(candidateUrl);
 assert.ok(positive.passed&&positive.assertions>0);
 const baselineHash=hash(source),candidateHash=hash(candidate);
 const baselineProof={checkId:'ui-project-dispatch',subjectHash:baselineHash,planHash,status:'failed',artifactHash:digestJson(negative),assertions:1};
 const candidateProof={checkId:'ui-project-dispatch',subjectHash:candidateHash,planHash,status:'passed',artifactHash:digestJson(positive),assertions:positive.assertions};
 const closure=assessCorrectionClosure({correction:{caseId:'cross-tab-folder-revocation',baselineHash,candidateHash,checkId:'ui-project-dispatch',layer:'integration'},baselineProof,candidateProof,protectedPlan:plan,policyHash:planHash});
 assert.equal(closure.closed,true);
 const result={caseId:'M2-05',passed:true,baseline,plan,planHash,baselineProof,candidateProof,negative,positive,closure,
  historicalRun:'acceptance-02c4db99-cda9-4fc1-95a0-5155f8c7d46d',scope:'Actual HTTP/SSE and native SQLite dispatch regression; no model simulation is counted as fresh Tetris acceptance.'};
 const evidence=new URL('../../evidence/harness-v2/',import.meta.url);await fs.mkdir(evidence,{recursive:true});
 await fs.writeFile(new URL('ui-dispatch-negative-control.json',evidence),JSON.stringify(result,null,2));return result;
}
