import test from 'node:test';
import assert from 'node:assert/strict';
import {enhanceCodingTaskDefinition,TASK_HIERARCHY_SKILL} from './taskAgentQuality.js';
const graph=()=>({nodes:[{id:'plan',handler:'llm',settings:{toolNames:['agent.report_progress'],skillIds:[],instructionSkillIds:[]}},{id:'verify',handler:'llm',settings:{toolNames:['workspace.run','agent.report_progress']}},{id:'reason',handler:'llm',settings:{toolNames:['workspace.edit']}},{id:'tools',handler:'tool',settings:{toolNames:['agent.report_progress']}}],resources:{skills:[]}});
test('adds role-scoped versioned skill without any new capabilities',()=>{const g=graph();const allowed=g.nodes.map(n=>[...n.settings.toolNames]);assert.equal(enhanceCodingTaskDefinition(g),true);assert.ok(g.resources.skills.some(s=>s.id===TASK_HIERARCHY_SKILL.id));assert.deepEqual(g.nodes.map(n=>n.settings.toolNames),allowed);assert.equal(g.nodes[2].settings.instructionSkillIds,undefined);assert.equal(g.nodes[3].settings.instructionSkillIds,undefined);});
test('enhancement idempotent and preserves existing selections',()=>{const g=graph();enhanceCodingTaskDefinition(g);const snapshot=JSON.stringify(g);assert.equal(enhanceCodingTaskDefinition(g),false);assert.equal(JSON.stringify(g),snapshot);});
test('rejects missing graph structure',()=>assert.throws(()=>enhanceCodingTaskDefinition({}),/graph/));
