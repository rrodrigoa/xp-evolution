import {createHarnessPhaseStore} from './harnessPhaseStore.js';
const fail=(message,status=409)=>Object.assign(new Error(message),{status});
/** Operator boundary only. No model tools, reviewer IDs or gate outcomes from
 * HTTP bodies. The independent host evaluator supplies resolveGate separately. */
export function createHarnessPhaseController({db,resolveGate=()=>null,onStop=()=>{}}){
 let approval=null;
 const store=createHarnessPhaseStore(db,{authorize:({actor})=>({authorized:approval===actor&&actor!==null,reviewer:'operator'}),resolveGate});
 return {
  get:store.get,audit:store.audit,
  learnerAllowed(workspaceId){const phase=store.get(workspaceId);return !phase.killed&&['supervised','autonomous'].includes(phase.mode);},
  transitionOperator(workspaceId,{operatorConsent,expectedRevision,next,gateRef=null,killSwitch=false,resetKillSwitch=false}={}){
   if(operatorConsent!==true)throw fail('Explicit operator consent is required.',403);
   if(typeof workspaceId!=='string'||!workspaceId||!Number.isSafeInteger(expectedRevision))throw fail('Project and exact phase revision are required.',422);
   const before=store.get(workspaceId);approval=Symbol('operator-boundary');
   let result;try{result=store.transition(workspaceId,{actor:approval,next,expectedRevision,gateRef,killSwitch,resetKillSwitch});}
   finally{approval=null;}
   if(killSwitch||['teacher','supervised','autonomous'].indexOf(result.mode)<['teacher','supervised','autonomous'].indexOf(before.mode))onStop(workspaceId,{reason:'operator-stop'});
   return result;
  },
  purge(workspaceId){db.transaction(()=>{db.prepare('DELETE FROM lv_harness_phase WHERE workspace_id=?').run(workspaceId);db.prepare('DELETE FROM lv_harness_phase_audit WHERE workspace_id=?').run(workspaceId);})();onStop(workspaceId,{reason:'purge'});}
 };
}
