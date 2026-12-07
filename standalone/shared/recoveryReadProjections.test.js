import test from 'node:test';import assert from 'node:assert/strict';import {codingAgent} from './codingAgent.js';import {invalidateRecoveryReadProjections} from './recoveryReadProjections.js';import {availableNativeExits} from './primitiveNativeProtocol.js';
test('RECOVERY-READ-PROJECTION-01: invalidating inspection evidence exposes the pinned reinspection exit without resetting budgets',()=>{
 const definition=codingAgent(),node=definition.nodes.find(value=>value.id==='approach'),values={variables:{codingInspection:{targetPlatform:'win32',files:[]},codingPlan:{plan:'Preserved'}},native:{observations:[{requestId:'list-old',name:'workspace.list',success:true}],callTotals:{approach:3,inspect:3},sessions:{approach:{calls:3,input:{saved:{codingInspection:{targetPlatform:'win32',files:[]},codingPlan:{plan:'Preserved'}}}}}}};
 assert.ok(!availableNativeExits(definition,node,{input:values.native.sessions.approach.input}).some(edge=>edge.id==='inspect_workspace'));
 assert.deepEqual(invalidateRecoveryReadProjections(values,definition,new Set(['list-old'])),['codingInspection']);
 assert.ok(availableNativeExits(definition,node,{input:values.native.sessions.approach.input}).some(edge=>edge.id==='inspect_workspace'));
 assert.deepEqual(values.native.callTotals,{approach:3,inspect:3});assert.equal(values.native.sessions.approach.calls,3);assert.deepEqual(values.variables.codingPlan,{plan:'Preserved'});
 assert.deepEqual(invalidateRecoveryReadProjections(values,definition,new Set(['list-old'])),[]);
});
test('RECOVERY-READ-PROJECTION-02: unrelated invalidation preserves the inspected workspace',()=>{
 const values={variables:{codingInspection:{targetPlatform:'win32',files:[]}},native:{observations:[{requestId:'web-old',name:'web.fetch'}],sessions:{}}};
 assert.deepEqual(invalidateRecoveryReadProjections(values,codingAgent(),new Set(['web-old'])),[]);assert.ok(values.variables.codingInspection);
});
