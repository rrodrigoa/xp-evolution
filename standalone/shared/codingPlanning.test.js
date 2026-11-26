import test from 'node:test';import assert from 'node:assert/strict';
import {codingAgent} from './codingAgent.js';import {refineCodingPlanningDefinition,codingHandoffHint} from './codingPlanning.js';
import {validatePrimitiveAgent} from './primitiveAgentModel.js';
test('planning refinement keeps graph topology, permissions and saved source immutable',()=>{
 const source=codingAgent(),before=JSON.stringify(source),g=refineCodingPlanningDefinition(source);
 assert.equal(JSON.stringify(source),before);assert.deepEqual(g.edges,source.edges);
 assert.deepEqual(g.nodes.map(n=>n.settings.toolNames),source.nodes.map(n=>n.settings.toolNames));
 assert.equal(g.nodes.find(n=>n.id==='approach').settings.maxNoProgressCalls,12);assert.deepEqual(validatePrimitiveAgent(g),[]);
});
test('handoff examples use only available saved routes and actual inspection evidence',()=>{
 const g=codingAgent(),node=g.nodes.find(n=>n.id==='approach');
 const before=codingHandoffHint({workflow:g,node,input:{saved:{}},exitEvidence:[]});assert.match(before,/"exit":"inspect_workspace"/);
 const after=codingHandoffHint({workflow:g,node,input:{mode:'code',saved:{codingInspection:{files:[]}}},exitEvidence:[{exit:'approach_ready',tool:'workspace.list',requestId:'real-list'}],taskEvidence:[]});
 assert.match(after,/"exit":"approach_ready"/);assert.match(after,/"evidenceReferences":\["real-list"\]/);assert.doesNotMatch(after,/"exit":"inspect_workspace"/);
});
