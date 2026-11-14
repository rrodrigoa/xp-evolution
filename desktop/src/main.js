import { maxArtifactBytes, parseArtifact } from './artifact.js';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { startWorkspace } from './workspace.js';
import './style.css';

const get = (id) => document.getElementById(id);
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
};

function display(view, source) {
  get('title').textContent = view.title;
  get('source').textContent = source;
  get('schema').textContent = view.schema;
  get('node-count').textContent = `${view.nodes.length} nodes`;
  get('nodes').replaceChildren(...view.nodes.map((node) => {
    const item = make('li', '', 'node');
    item.append(make('span', node.kind, 'node-kind'), make('strong', node.id));
    for (const [route, target] of node.exits) item.append(make('span', `${route} → ${target}`, 'route'));
    return item;
  }));
  get('run-id').textContent = view.runId ?? 'No run ID';
  get('empty-events').hidden = view.events.length !== 0;
  get('events').replaceChildren(...view.events.map((event) => {
    const item = make('li', '', 'event');
    item.append(make('strong', event.kind.replaceAll('_', ' ')), make('code', event.node || 'run'));
    return item;
  }));
}

const offlineSample = {
  schema_version: 'evolver.graph.v1', id: 'research-workflow', name: 'Research workflow',
  nodes: [{ id: 'start', kind: 'goal' }, { id: 'research', kind: 'agent' },
    { id: 'verify', kind: 'agent' }, { id: 'finish', kind: 'terminal' }],
  edges: [{ from: 'start', out: 'task', to: 'research' },
    { from: 'research', out: 'result', to: 'verify' }, { from: 'verify', out: 'verified', to: 'finish' }],
};
display(parseArtifact(JSON.stringify(offlineSample)), 'Offline sample');

const operate = (method, params = {}) => invoke('desktop_operation', { method, params });
let stagedDigest = null;
let busy = false;

async function runComparison() {
  const result = await operate('run_comparison');
  if (result.status !== 'completed') throw new Error('The local run did not complete.');
  display(parseArtifact(JSON.stringify(result)), 'Live LangVision run');
  return `Comparison result: ${result.output.comparison}`;
}

async function action(handler) {
  if (busy) return;
  busy = true;
  const buttons = [...get('runtime-actions').querySelectorAll('button')];
  for (const button of buttons) button.disabled = true;
  get('action-result').textContent = 'Working…';
  try {
    get('action-result').textContent = await handler();
  } catch (error) {
    get('action-result').textContent = String(error).slice(0, 160);
  } finally {
    busy = false;
    for (const button of buttons) button.disabled = false;
    get('revoke-candidate').disabled = stagedDigest === null;
  }
}

get('run-comparison').addEventListener('click', () => action(runComparison));
get('evaluate-candidates').addEventListener('click', () => action(async () => {
  const result = await operate('evaluate_candidates');
  return `${result.scores.map((trial) => `${trial.name} ${trial.passed}`).join(' · ')}. ${result.verdict.replaceAll('_', ' ')}.`;
}));
get('stage-candidate').addEventListener('click', () => action(async () => {
  const result = await operate('stage_candidate');
  stagedDigest = result.status === 'staged' ? result.digest : null;
  return `Candidate ${result.status} · ${result.digest}`;
}));
get('revoke-candidate').addEventListener('click', () => action(async () => {
  const result = await operate('revoke_candidate', { digest: stagedDigest });
  stagedDigest = null;
  return `Candidate ${result.status} · ${result.digest}`;
}));
get('rollback-revision').addEventListener('click', () => action(async () => {
  const { active } = await operate('revision_status');
  if (!window.confirm(`Roll back the active revision ${active}?`)) return 'Rollback cancelled.';
  const result = await operate('rollback', { expected: active });
  return `Active revision · ${result.active}`;
}));

get('research-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const status = get('research-status');
  const view = get('research-result');
  const button = event.submitter;
  if (button?.disabled) return;
  if (button) button.disabled = true;
  view.hidden = true;
  try {
    const url = get('research-url').value;
    const domain = new URL(url).hostname;
    const preview = await operate('research_preview', { url, domain });
    status.textContent = 'Waiting for native approval…';
    const result = await invoke('desktop_research_confirm', { requestId: preview.request_id, url, domain });
    if (result.status === 'denied') {
      status.textContent = 'Research request declined.';
      return;
    }
    const source = result.sources[0];
    view.replaceChildren(make('strong', source.source), make('p', source.text), make('code', source.content_digest));
    view.hidden = false;
    status.textContent = 'Extracted untrusted source text';
  } catch (error) {
    status.textContent = String(error).slice(0, 160);
  } finally {
    if (button) button.disabled = false;
  }
});

let noteDigest = null;
function showNote(result) {
  noteDigest = result.digest;
  get('note-content').value = result.text;
  get('note-form').hidden = false;
  get('note-status').textContent = result.path;
}

get('open-note').addEventListener('click', async (event) => {
  event.target.disabled = true;
  try {
    showNote(await operate('note_open'));
  } catch (error) {
    get('note-status').textContent = String(error).slice(0, 160);
  } finally {
    event.target.disabled = false;
  }
});

get('note-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  if (!noteDigest || button?.disabled) return;
  if (button) button.disabled = true;
  try {
    const after = get('note-content').value;
    const beforeDigest = noteDigest;
    const preview = await operate('note_preview', { before_digest: beforeDigest, after });
    const result = await invoke('desktop_note_confirm', { requestId: preview.request_id, beforeDigest, after });
    if (result.status === 'denied') {
      get('note-status').textContent = 'Edit declined.';
    } else {
      showNote(result);
    }
  } catch (error) {
    get('note-status').textContent = String(error).slice(0, 160);
  } finally {
    if (button) button.disabled = false;
  }
});

if (isTauri()) {
  invoke('desktop_status').then(async (status) => {
    if (status.status !== 'ready') return;
    get('runtime').textContent = `Python runtime ${status.version}`;
    get('runtime-actions').hidden = false;
    get('research').hidden = false;
    get('note').hidden = false;
    if (status.smokeRun) {
      get('action-result').textContent = await runComparison();
      if (get('events').childElementCount > 0) await invoke('desktop_smoke_rendered');
    } else {
      await startWorkspace(operate);
    }
  }).catch(() => {
    get('runtime').textContent = 'Python runtime unavailable';
  });
}

get('artifact').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const notice = get('notice');
  try {
    if (file.size > maxArtifactBytes) throw new Error('Artifact exceeds 1 MiB.');
    display(parseArtifact(await file.text()), file.name);
    notice.hidden = true;
  } catch (error) {
    notice.textContent = error instanceof SyntaxError ? 'Invalid JSON artifact.' : error.message;
    notice.hidden = false;
  } finally {
    event.target.value = '';
  }
});
