import test from 'node:test';
import assert from 'node:assert/strict';
import { enhanceCodingMemoryDefinition } from './codingMemoryQuality.js';
const graph=()=>({resources:{skills:[]},nodes:[{id:'plan',handler:'llm',settings:{systemPrompt:'Plan',toolNames:['agent.report_progress'],instructionSkillIds:[],skillIds:[]}},{id:'approach',handler:'llm',settings:{systemPrompt:'Plan approach',toolNames:[]}},{id:'reason',handler:'llm',settings:{systemPrompt:'Implement',toolNames:['workspace.edit']}},{id:'verify',handler:'llm',settings:{toolNames:[]}},{id:'tools',handler:'tool',settings:{toolNames:['workspace.edit']}}],edges:[]});
test('memory graph enhancement is idempotent and never changes approval/protocol',()=>{
 const g=graph();const copy=JSON.stringify(g);assert.ok(enhanceCodingMemoryDefinition(g));assert.equal(enhanceCodingMemoryDefinition(g),false);
 assert.equal(g.nodes.find(n=>n.id==='reason').settings.toolNames.includes('workspace.edit'),true);
 assert.ok(g.nodes.find(n=>n.id==='approach').settings.toolNames.includes('history.search'));
 assert.ok(g.nodes.find(n=>n.id==='reason').settings.instructionSkillIds.includes('context-privacy-v1'));
 assert.equal(g.nodes.find(n=>n.id==='plan').settings.memoryMode,'project');
 assert.notEqual(JSON.stringify(g),copy);
});
test('only actually registered memory tools are attached',()=>{
 const g=graph();enhanceCodingMemoryDefinition(g,['history.search']);
 assert.ok(g.nodes.find(n=>n.id==='reason').settings.toolNames.includes('history.search'));
 assert.ok(!g.nodes.find(n=>n.id==='reason').settings.toolNames.includes('history.open'));
});
