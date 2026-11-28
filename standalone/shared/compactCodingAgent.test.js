import test from 'node:test';
import assert from 'node:assert/strict';
import {codingAgent} from './codingAgent.js';
import {compactCodingDefinition} from './compactCodingAgent.js';
import {validatePrimitiveAgent} from './primitiveAgentModel.js';
import {availableNativeExits,validateNativeFinish} from './primitiveNativeProtocol.js';

test('compact answer exit is available only for the host read-only binding; code deliveries retain verification',()=>{
 const graph=compactCodingDefinition(codingAgent()),node=graph.nodes.find(n=>n.id==='reason');
 const call={name:'finish_step',arguments:{exit:'read_only_answer',result:{answerMarkdown:'Read-only explanation'},evidenceReferences:[]}};
 assert.ok(!availableNativeExits(graph,node,{context:{}}).some(e=>e.id==='read_only_answer'));
 assert.throws(()=>validateNativeFinish(call,graph,node,[],{context:{}}));
 assert.equal(validateNativeFinish(call,graph,node,[],{context:{readOnly:true}}).id,'read_only_answer');
});
test('compact coding draft retains host approvals and post-edit behavior proof without mutating the saved graph',()=>{
  const source=codingAgent(),before=JSON.stringify(source),g=compactCodingDefinition(source);
  assert.equal(JSON.stringify(source),before);
  assert.equal(g.schemaVersion,5);
  assert.deepEqual(validatePrimitiveAgent(g),[]);
  assert.equal(g.nodes.find(node=>node.id==='reason').settings.maxNoProgressCalls,50);
  assert.ok(g.edges.some(e=>e.source==='tools'&&e.target==='approval'&&e.kind==='approval'));
  assert.ok(!g.edges.some(e=>e.id==='answer'));
  const finish=g.edges.find(e=>e.id==='ready_to_verify');
  assert.ok(finish.evidenceChecks.some(c=>c.toolName==='workspace.run'&&c.afterTool==='workspace.edit'));
  const previous=new Set(source.nodes.filter(n=>['reason','verify'].includes(n.id)).flatMap(n=>n.settings.toolNames));
  assert.ok(g.nodes.find(n=>n.id==='reason').settings.toolNames.every(n=>previous.has(n)));
});
