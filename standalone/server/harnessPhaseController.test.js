import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {createHarnessPhaseController} from './harnessPhaseController.js';
import {createHarnessFailureObserver} from './harnessFailureObserver.js';
import {digestJson} from './deterministicHarness.js';
import {starterPrimitiveAgent} from '../shared/primitiveAgentStarter.js';
test('native persisted phase controller defaults to teacher, rejects self-certified advancement and latches operator kill across recreation',()=>{
 const db=new Database(':memory:');let stopped=0;try{
  let service=createHarnessPhaseController({db,onStop:()=>stopped++});
  assert.equal(service.get('p').mode,'teacher');assert.equal(service.learnerAllowed('p'),false);
  assert.throws(()=>service.transitionOperator('p',{next:'supervised',expectedRevision:0,operatorConsent:false}),/consent/);
  assert.throws(()=>service.transitionOperator('p',{next:'supervised',expectedRevision:0,operatorConsent:true,gate:{passed:true,evidenceHash:digestJson('fake')}}),/independent gate/);
  assert.equal(service.transitionOperator('p',{next:'teacher',expectedRevision:0,operatorConsent:true,killSwitch:true}).killed,true);assert.equal(stopped,1);
  service=createHarnessPhaseController({db});assert.equal(service.get('p').killed,true);assert.equal(service.learnerAllowed('p'),false);
  assert.throws(()=>service.transitionOperator('p',{next:'teacher',expectedRevision:0,operatorConsent:true,resetKillSwitch:true}),/Stale/);
  assert.equal(service.transitionOperator('p',{next:'teacher',expectedRevision:1,operatorConsent:true,resetKillSwitch:true}).killed,false);
  assert.equal(service.audit('p').length,2);assert.equal(service.audit('p')[0].reviewer,'operator');assert.equal(service.get('other').revision,0);
 }finally{db.close();}
});
test('operator kill aborts an actual in-flight observer inference and prevents staging, even if its callback returns late',async()=>{
 const db=new Database(':memory:');try{
  // The phase gate below is a declared controller fixture, not measured M3 evidence.
  let observer,entered,release,signal;
  const started=new Promise(resolve=>entered=resolve),late=new Promise(resolve=>release=resolve);
  const phases=createHarnessPhaseController({db,resolveGate:()=>({passed:true,evidenceHash:digestJson('protocol-fixture')}),onStop:id=>observer.cancelWorkspace(id)});
  observer=createHarnessFailureObserver({db,validate:()=>[],enabled:id=>phases.learnerAllowed(id),infer:async(_input,options)=>{signal=options.signal;entered();await late;return {};}});
  phases.transitionOperator('p',{next:'supervised',expectedRevision:0,operatorConsent:true,gateRef:'declared-fixture'});
  const pending=observer.observe({workspaceId:'p',runId:'run-a',workflow:{definition:JSON.parse(JSON.stringify(starterPrimitiveAgent('Phase fixture')))},outcome:'failed',profile:{model:'fixture'},allowLearner:true});
  await started;phases.transitionOperator('p',{next:'teacher',expectedRevision:1,operatorConsent:true,killSwitch:true});assert.equal(signal.aborted,true);release();
  const result=await pending;assert.equal(result.status,'canceled');assert.equal(observer.candidates.list('p').length,0);
  assert.equal(observer.ledger.list('p',{kind:'ExecutionEvent'}).some(item=>item.record.kind==='learner-error'&&item.record.outcome==='canceled'),true);
 }finally{db.close();}
});
