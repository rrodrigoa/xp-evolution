import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArtifact, maxArtifactBytes } from '../src/artifact.js';

const workflow = { schema_version: 'langvision/v1', id: 'fixture', nodes: [
  { id: 'start', type: 'action', exits: { done: 'end' } }, { id: 'end', type: 'end' },
] };

test('opens a native workflow and inert trace data', () => {
  const attack = '<img src=x onerror=alert(1)>';
  const data = parseArtifact(JSON.stringify({ workflow: { ...workflow, name: attack },
    run_id: 'local-fixture', events: [{ kind: 'node_entered', node: 'start' }] }));
  assert.equal(data.title, attack);
  assert.deepEqual(data.nodes[0].exits, [['done', 'end']]);
  assert.equal(data.events[0].node, 'start');
});

test('rejects oversized, invalid, and dangling graph inputs', () => {
  assert.throws(() => parseArtifact('x'.repeat(maxArtifactBytes + 1)), /1 MiB/);
  assert.throws(() => parseArtifact('{}'), /Unsupported/);
  assert.throws(() => parseArtifact(JSON.stringify({ ...workflow, nodes: [workflow.nodes[0]] })), /unknown node/);
});

test('shows the selected meta graph alongside its own trace', () => {
  const planner = { ...workflow, id: 'planner', name: 'Planner strategy' };
  const view = parseArtifact(JSON.stringify({ selected_strategy: 'verified',
    ablation: { with_verifier: { workflow: planner } }, task_plan: { workflow },
    run: { run_id: 'native', events: [{ kind: 'run_completed', node: '' }] } }));
  assert.equal(view.title, 'Planner strategy');
  assert.equal(view.runId, 'native');
});
