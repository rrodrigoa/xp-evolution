import test from 'node:test';import assert from 'node:assert/strict';import {enhanceCodingExperienceDefinition} from './evolutionQuality.js';
const g=()=>({resources:{skills:[]},nodes:[{id:'reason',handler:'llm',settings:{toolNames:['workspace.read'],instructionSkillIds:[],skillIds:[]}},{id:'tools',handler:'tool',settings:{toolNames:[]}},{id:'plan',handler:'llm',settings:{toolNames:[]}}]});
test('scoped experience skills are idempotent and tool boundaries fixed',()=>{
 const graph=g();assert.equal(enhanceCodingExperienceDefinition(graph),true);assert.equal(enhanceCodingExperienceDefinition(graph),false);
 assert.equal(graph.resources.skills.length,1);assert.ok(graph.nodes[0].settings.toolNames.includes('experience.search'));
 assert.equal(graph.nodes[2].settings.toolNames.length,0);assert.ok(graph.nodes[0].settings.instructionSkillIds.includes('experience-grounded-recovery-v1'));
});
test('unregistered tools cannot be added',()=>{
 const graph=g();enhanceCodingExperienceDefinition(graph,['experience.search']);
 assert.equal(graph.nodes[0].settings.toolNames.includes('experience.record'),false);
});
