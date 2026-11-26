import test from 'node:test';
import assert from 'node:assert/strict';
import { protectProjectToolCapabilities } from './projectGrantGuard.js';

const ctx = workspaceId => ({ identity: { workspaceId } });
const cap = () => ({name:'workspace.read',risk:'read',execute:(_args,context)=>context.identity.workspaceId,
  revision:()=> 'rev-1',preflight:()=> 'ok'});

test('tool wrapper denies absent and cross-project identities at execution and revision', () => {
  const tool=cap(), grant={granted:true, workspaceId:'project-a'};
  protectProjectToolCapabilities([tool],()=>grant);
  assert.equal(tool.execute({},ctx('project-a')),'project-a');
  assert.equal(tool.revision({},ctx('project-a')),'rev-1');
  assert.throws(()=>tool.execute({},ctx('project-b')),e=>e.code==='PROJECT_ACCESS_DENIED');
  assert.throws(()=>tool.revision({},ctx('project-b')),e=>e.code==='PROJECT_ACCESS_DENIED');
  assert.throws(()=>tool.preflight({},{}),e=>e.code==='PROJECT_ACCESS_DENIED');
});

test('switching leases invalidates prepared actions even for same root', () => {
  const grant={granted:true,workspaceId:'project-a'};
  const tool=cap();protectProjectToolCapabilities([tool],()=>grant);
  assert.equal(tool.execute({},ctx('project-a')),'project-a');
  grant.workspaceId='project-b';
  assert.throws(()=>tool.execute({},ctx('project-a')),/active project is not authorized/);
  assert.equal(tool.execute({},ctx('project-b')),'project-b');
  grant.granted=false;
  assert.throws(()=>tool.execute({},ctx('project-b')),/authorized/);
});

test('tool wrapping is idempotent and covers terminal-style capabilities', () => {
  const grant={granted:true,workspaceId:'default'};
  const tool={ name:'terminal.open',risk:'run-control',execute:()=>42 };
  protectProjectToolCapabilities([tool],()=>grant);
  const once=tool.execute;
  protectProjectToolCapabilities([tool],()=>grant);
  assert.equal(tool.execute,once);
  assert.equal(tool.execute({},ctx('default')),42);
  assert.throws(()=>tool.execute({},ctx('other')),e=>e.status===403);
});
