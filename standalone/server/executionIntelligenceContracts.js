import {createHash} from 'node:crypto';
import Ajv from 'ajv';
export const RECORD_FIELDS=Object.freeze({
  ExecutionRun:['runId','taskId','graphHash','modelHash','inferenceSettings','runtimeVersion','workspaceSnapshot','startedAt','status','budget'],
  ExecutionEvent:['eventId','runId','kind','timestamp','outcome'],
  FailureCase:['caseId','runId','symptom','expected','actual','severity','evidenceRefs','failureSignature','status'],
  Diagnosis:['diagnosisId','caseId','author','taxonomy','hypotheses','evidenceRefs','counterEvidenceRefs','revision','status'],
  ImprovementProposal:['proposalId','diagnosisRefs','baselineHash','targetScope','patchRef','rationale','expectedEffect','risk','rollbackRef','testPlan'],
  EvaluationRun:['evalId','baselineHash','candidateHash','suiteVersion','environment','repetitions','outcomes','metrics','gateResults','evaluator'],
  PromotionDecision:['decisionId','proposalId','evalId','policyVersion','reviewer','decision','reason','previousHash','nextHash','timestamp'],
  ReviewRecord:['reviewId','targetRef','reviewer','verdict','reproduction','evidenceRefs','rationale']
});
export const TAXONOMY=Object.freeze(['planning/graph','context/skill/prompt','tool/runtime/environment','model capability','evaluation/specification','unknown/mixed']);
const text={type:'string',minLength:1,maxLength:16000};
const identifier={type:'string',minLength:1,maxLength:200};
const sha={type:'string',pattern:'^[a-f0-9]{64}$'};
const unknownHash={anyOf:[sha,{type:'null'}]};
const timestamp={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z$'};
const references={type:'array',maxItems:1000,uniqueItems:true,items:identifier};
const details={type:['object','string','null']};
const typed={
 ExecutionRun:{runId:identifier,taskId:identifier,graphHash:sha,modelHash:unknownHash,inferenceSettings:{type:'object'},runtimeVersion:text,workspaceSnapshot:unknownHash,startedAt:{anyOf:[timestamp,{type:'null'}]},status:text,budget:{type:['object','null']}},
 ExecutionEvent:{eventId:identifier,runId:identifier,kind:identifier,timestamp,outcome:identifier},
 FailureCase:{caseId:identifier,runId:identifier,symptom:text,expected:text,actual:text,severity:identifier,evidenceRefs:references,failureSignature:sha,status:identifier},
 Diagnosis:{diagnosisId:identifier,caseId:identifier,author:identifier,taxonomy:{enum:TAXONOMY},hypotheses:{type:'array',minItems:1,maxItems:20,items:text},evidenceRefs:references,counterEvidenceRefs:references,revision:{type:'integer',minimum:1},status:identifier},
 ImprovementProposal:{proposalId:identifier,diagnosisRefs:references,baselineHash:sha,targetScope:{type:'array',minItems:1,maxItems:100,items:{type:'object'}},patchRef:identifier,rationale:text,expectedEffect:text,risk:text,rollbackRef:identifier,testPlan:details},
 EvaluationRun:{evalId:identifier,baselineHash:sha,candidateHash:sha,suiteVersion:identifier,environment:details,repetitions:{type:'integer',minimum:1,maximum:10000},outcomes:{type:'array',maxItems:10000},metrics:{type:['object','null']},gateResults:{type:['object','array']},evaluator:identifier},
 PromotionDecision:{decisionId:identifier,proposalId:identifier,evalId:identifier,policyVersion:identifier,reviewer:identifier,decision:{enum:['approve','reject','rollback','inconclusive']},reason:text,previousHash:sha,nextHash:sha,timestamp},
 ReviewRecord:{reviewId:identifier,targetRef:identifier,reviewer:identifier,verdict:{enum:['agreement','disagreement','inconclusive']},reproduction:details,evidenceRefs:references,rationale:text}
};
export const RECORD_SCHEMAS=Object.freeze(Object.fromEntries(Object.entries(typed).map(([kind,properties])=>[kind,{type:'object',required:RECORD_FIELDS[kind],properties,additionalProperties:true}])));
const ajv=new Ajv({strict:false,allErrors:true});
const validators=Object.fromEntries(Object.entries(RECORD_SCHEMAS).map(([kind,schema])=>[kind,ajv.compile(schema)]));
function metadataOnly(value,depth=0){
 if(depth>40)throw new Error('Evidence metadata nesting exceeds limit.');
 if(typeof value==='string'&&/(?:\bbearer\s+[A-Za-z0-9._~+/-]{8,}|\b(?:api[_-]?key|password|secret)\s*[=:]\s*\S{4,})/i.test(value))throw new Error('Potential credential payload requires protected redaction before recording.');
 if(Array.isArray(value)){for(const item of value)metadataOnly(item,depth+1);}
 else if(value&&typeof value==='object')for(const [key,item]of Object.entries(value)){
  if(/^(?:__proto__|constructor|prototype|stdout|stderr|rawBody|rawPrompt|apiKey|authorization|password|secret|accessToken)$/i.test(key))throw new Error('Raw or credential fields must be stored as redacted artifact references.');
  metadataOnly(item,depth+1);
 }
}
function canonical(value){
  if(value===null||typeof value==='string'||typeof value==='boolean')return value;
  if(typeof value==='number'&&Number.isFinite(value))return value;
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype)return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  throw new TypeError('Records must be plain JSON with finite numbers; use null for unknown values.');
}
export function createEvidenceEnvelope(kind,record,{workspaceId,author}){
  if(!Object.hasOwn(RECORD_FIELDS,kind))throw new Error('Unknown record kind.');
  if(typeof workspaceId!=='string'||!workspaceId||typeof author!=='string'||!author)throw new Error('Workspace and author are required.');
  if(!record||typeof record!=='object'||Array.isArray(record))throw new Error('Record object is required.');
  for(const key of RECORD_FIELDS[kind])if(!Object.hasOwn(record,key)||record[key]===undefined)throw new Error(`Missing ${key}.`);
  if(!validators[kind](record))throw new Error('Invalid '+kind+' metadata: '+ajv.errorsText(validators[kind].errors));
  if(kind==='Diagnosis'&&record.author!==author)throw new Error('Diagnosis author must match the host-attributed envelope author.');
  metadataOnly(record);
  const recordId=record[RECORD_FIELDS[kind][0]];
  if(typeof recordId!=='string'||!recordId.trim())throw new Error('Record ID is required.');
  if(kind==='Diagnosis'&&!TAXONOMY.includes(record.taxonomy))throw new Error('Invalid failure taxonomy.');
  if(kind==='ReviewRecord'&&!['agreement','disagreement','inconclusive'].includes(record.verdict))throw new Error('Invalid review verdict.');
  const envelope=canonical({schemaVersion:1,kind,workspaceId,author,record});
  const body=JSON.stringify(envelope);if(Buffer.byteLength(body)>256000)throw new Error('Large artifacts must be stored by reference.');
  return {...envelope,recordId,sha256:createHash('sha256').update(body).digest('hex')};
}
export function costPerSuccess(attempts){
  if(!Array.isArray(attempts)||attempts.some(a=>typeof a.success!=='boolean'||a.cost==null||typeof a.cost!=='number'||!Number.isFinite(a.cost)||a.cost<0))return null;
  const successes=attempts.filter(a=>a.success).length;
  return successes?attempts.reduce((sum,a)=>sum+a.cost,0)/successes:null;
}
