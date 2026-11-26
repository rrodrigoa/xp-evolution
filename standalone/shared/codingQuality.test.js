import test from 'node:test';
import assert from 'node:assert/strict';
import { enhanceCodingDefinition, QUALITY_SKILLS, CODING_QUALITY_MARKER } from './codingQuality.js';

const node = (id, handler='llm') => ({ id, handler, settings: { systemPrompt: `Old ${id} instructions.`, purpose: `Original ${id}`, skillIds: [], instructionSkillIds: [], input: { fields: { request: {path:'entry.request'}, saved: {path:'variables'} } }, toolNames: ['workspace.read'] } });
const agent = () => ({schemaVersion:5, name:'Coding Agent', resources:{skills:[]}, nodes:[node('plan'),node('inspect'),node('approach'),node('plan_changes'),node('reason'),node('verify'),node('respond','end')], edges:[{id:'approach_ready',source:'approach',target:'reason'}]});

test('quality template is additive, idempotent and does not grant new tools', () => {
  const g=agent();
  const oldTools=g.nodes.map(n=>structuredClone(n.settings.toolNames));
  assert.equal(enhanceCodingDefinition(g),true);
  assert.equal(enhanceCodingDefinition(g),false);
  assert.equal(g.resources.skills.length,QUALITY_SKILLS.length);
  assert.deepEqual(g.nodes.map(n=>n.settings.toolNames),oldTools);
  assert.equal(g.edges.filter(e=>e.id==='plan_only').length,1);
  assert.equal(g.nodes.find(n=>n.id==='approach').settings.input.fields.mode.path,'entry.workspace.mode');
  for (const n of g.nodes.filter(n=>n.handler==='llm')) {
    assert.ok(n.settings.systemPrompt.includes(CODING_QUALITY_MARKER));
    assert.equal(n.settings.systemPrompt.split(CODING_QUALITY_MARKER).length,2);
    assert.ok(n.settings.instructionSkillIds.every(id => g.resources.skills.some(skill => skill.id === id)));
  }
});

test('plan mode exit produces answerMarkdown without joining implementation branch', () => {
  const g=agent();enhanceCodingDefinition(g);
  const plan=g.edges.find(e=>e.id==='plan_only');
  assert.equal(plan.source,'approach');
  assert.equal(plan.target,'respond');
  assert.deepEqual(plan.resultSchema.required,['answerMarkdown']);
  assert.equal(plan.evidencePolicy,'optional');
});

test('maintains incomplete or custom graph compatibility', () => {
  const g={schemaVersion:5,resources:{skills:[{id:'custom-1',body:'User'}]},nodes:[node('reason')],edges:[]};
  assert.equal(enhanceCodingDefinition(g),true);
  assert.equal(g.edges.length,0);
  assert.equal(g.resources.skills[0].id,'custom-1');
  assert.equal(enhanceCodingDefinition(g),false);
});

test('rejects non-graph arguments', () => {
  assert.throws(()=>enhanceCodingDefinition(null),TypeError);
  assert.throws(()=>enhanceCodingDefinition({nodes:12}),TypeError);
});
