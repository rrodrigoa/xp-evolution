import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryCapabilities } from './memoryCapabilities.js';
const mock = {
  indexWorkspace: project => ({ indexed: project === 'a' ? 2 : 0 }),
  search: args => [{ ...args, excerpt: 'older thread memory' }],
  openConversation: args => args,
  listConversations: (project, limit) => [{ project, limit }],
};
const tools=createMemoryCapabilities(mock);
const get = name => tools.find(x=>x.name===name);
test('history tools have read risk and strict function-schema scopes',()=>{
  assert.equal(tools.length,3);
  for(const t of tools){assert.equal(t.risk,'read');assert.equal(t.schema.additionalProperties,false);}
});
test('history queries use executing identity project, never project IDs from model arguments',()=>{
  const r = get('history.search').execute({query:'message',workspaceId:'evil'}, { identity:{workspaceId:'a',conversationId:'self'} });
  assert.equal(r.scope,'a');
  assert.equal(r.matches[0].workspaceId,'a');
  assert.equal(r.matches[0].excludeConversationId,'self');
  const x=get('history.open').execute({conversationId:'old',workspaceId:'evil'}, {identity:{workspaceId:'a'}});
  assert.equal(x.workspaceId,'a');
  assert.throws(()=>get('history.search').execute({query:'x'},{}),/project-bound/);
});
