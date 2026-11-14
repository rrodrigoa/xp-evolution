// Run explicitly against a native Windows debug build, with a new app-data directory.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [binary, dataDirectory, modelUrl, modelId] = process.argv.slice(2);
assert(binary && dataDirectory && Boolean(modelUrl) === Boolean(modelId),
  'Usage: node windows-workbench.mjs EXE NEW_DATA_DIRECTORY [MODEL_URL MODEL_ID]');
await mkdir(dataDirectory);

const listener = createServer();
await new Promise((ready) => listener.listen(0, '127.0.0.1', ready));
const { port } = listener.address();
await new Promise((ready) => listener.close(ready));
const app = spawn(resolve(binary), ['--workbench-test-data', resolve(dataDirectory)], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
    `--remote-debugging-address=127.0.0.1 --remote-debugging-port=${port}` },
  stdio: 'ignore',
});

let socket;
let nextId = 0;
const pending = new Map();

async function waitFor(check, label, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await delay(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function evaluate(expression) {
  const id = ++nextId;
  const result = await new Promise((done, reject) => {
    const timer = setTimeout(() => reject(new Error('DevTools command timed out')), 5000);
    pending.set(id, (value) => { clearTimeout(timer); done(value); });
    socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
  });
  if (result.error || result.result.exceptionDetails) {
    throw new Error(result.error?.message ?? result.result.exceptionDetails.exception?.description);
  }
  return result.result.result.value;
}

const click = (id) => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
const fill = (id, value) => evaluate(`document.getElementById(${JSON.stringify(id)}).value = ${JSON.stringify(value)}`);
const submit = (id) => evaluate(`document.getElementById(${JSON.stringify(id)}).querySelector('button:not([type=button])').click()`);
const idle = () => waitFor(() => evaluate(`!document.body.hasAttribute('aria-busy')`), 'workspace operation');
const content = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent`);
const settings = async () => { await click('show-settings'); await idle(); };

async function createProject(name) {
  await click('new-project');
  await fill('project-name', name);
  await submit('project-form');
  await idle();
  assert.equal(await content('#project-context'), name);
}

async function createChat(name) {
  await evaluate(`document.querySelector('.project-chats input').value = ${JSON.stringify(name)}`);
  await evaluate(`document.querySelector('.project-chats form button').click()`);
  await idle();
  assert.equal(await content('#workspace-title'), name);
}

async function selectSidebar(name) {
  await evaluate(`[...document.querySelectorAll('#projects button')].find(b => b.textContent === ${JSON.stringify(name)}).click()`);
  await idle();
}

try {
  const page = await waitFor(async () => {
    if (app.exitCode !== null) throw new Error(`Native executable exited ${app.exitCode}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1200) });
      return (await response.json()).find((target) => target.type === 'page');
    } catch {
      return null;
    }
  }, 'WebView2 DevTools');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ready, reject) => {
    socket.addEventListener('open', ready, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', (event) => {
    const result = JSON.parse(event.data);
    pending.get(result.id)?.(result);
    pending.delete(result.id);
  });
  await waitFor(() => evaluate(`!!document.getElementById('workspace-nav') && !document.getElementById('workspace-nav').hidden && !document.body.hasAttribute('aria-busy')`), 'native workspace');
  await createProject('Operations');
  await createChat('Capacity triage');
  await createChat('Follow-up');
  await createProject('Experiments');
  await createChat('Sandbox');
  assert.equal(await content('.project-chats'), 'SandboxNew chat');
  await selectSidebar('Operations');
  assert.equal(await content('.project-chats'), 'Follow-upCapacity triageNew chat');
  await settings();
  await fill('mcp-label', 'Read-only incident records');
  await evaluate(`document.querySelectorAll('#mcp-tools input').forEach(input => input.click())`);
  if (modelUrl) {
    await fill('model-endpoint', modelUrl);
    await click('discover-models');
    await idle();
    assert(await evaluate(`[...document.querySelectorAll('#models option')].some(o => o.value === ${JSON.stringify(modelId)})`));
    await fill('model-id', modelId);
  }
  await submit('settings-form');
  await idle();
  assert.equal(await content('#workspace-status'), 'Project settings saved.');
  await click('show-agents');
  await idle();
  assert.equal(await evaluate(`document.querySelectorAll('#agent-nodes li').length`), 5);
  await fill('agent-name', 'Capacity reviewer');
  const example = new URL('../examples/desktop/capacity-triage.agent.json', import.meta.url);
  const { nodes } = JSON.parse(await readFile(example, 'utf8'));
  for (const { id, prompt } of nodes.filter(({ id }) => !['plan', 'done'].includes(id))) {
    await evaluate(`document.querySelector(${JSON.stringify(`[aria-label="Edit ${id}"]`)}).click()`);
    assert.equal(await content('#node-title'), `Edit ${id}`);
    await fill('node-prompt', prompt);
    await submit('node-form');
  }
  assert.match(await content('#agent-nodes'), /repair → repair/);
  assert.match(await content('#agent-nodes'), /GAMMA was intentionally omitted/);
  await submit('agent-form');
  await idle();
  assert.equal(await content('#workspace-status'), 'Saved revision 2.');
  await selectSidebar('Capacity triage');
  assert.equal(await content('#chat-agent option:checked'), 'Capacity reviewer');
  const proof = { projects: 2, chats: 3, agentRevision: 2, mockToolsEnabled: 2 };
  if (modelUrl) {
    await fill('chat-prompt', "For ALPHA, BETA and GAMMA, maximize combined impact within each region's own capacity budget. Use evidence. Report both selected incident IDs, combined impact, and unused east capacity.");
    await submit('chat-send');
    await waitFor(() => evaluate(`!document.body.hasAttribute('aria-busy')`), 'live model turn', 165000);
    assert.equal(await content('#workspace-status'), '');
    assert.equal(await content('.trace-route'), 'plan → investigate → verify → repair → done');
    assert.deepEqual(JSON.parse(await content('.chat-answer > p')), {
      east_choice: 'BETA', west_choice: 'GAMMA', impact: 130, unused_east: 0,
    });
    proof.model = modelId;
    proof.trace = await content('.chat-trace summary');
    assert(Number(proof.trace.match(/(\d+) tool calls/)?.[1]) >= 5);
    await selectSidebar('Follow-up');
    assert.equal(await evaluate(`document.querySelectorAll('.turn').length`), 0);
    await selectSidebar('Capacity triage');
    assert.equal(await evaluate(`document.querySelectorAll('.turn').length`), 1);

    await click('show-agents');
    await idle();
    await click('new-agent');
    await idle();
    await fill('agent-name', 'History reader');
    await evaluate(`document.querySelector('[aria-label="Edit start"]').click()`);
    await fill('node-prompt', 'Report the impact value from the most recent assistant message in chat history.');
    await submit('node-form');
    await submit('agent-form');
    await idle();
    assert.equal(await content('#workspace-status'), 'Saved revision 1.');
    await selectSidebar('Capacity triage');
    await evaluate(`(() => {
      const select = document.getElementById('chat-agent');
      select.value = [...select.options].find(option => option.textContent === 'History reader').value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await fill('chat-prompt', 'What combined impact did the previous answer report?');
    await submit('chat-send');
    await waitFor(() => evaluate(`!document.body.hasAttribute('aria-busy')`), 'history reader turn', 165000);
    assert.equal(await content('#workspace-status'), '');
    assert.deepEqual((await content('.turn:last-child .chat-answer > p')).match(/\b\d+\b/g), ['130']);
    assert.equal(await content('.turn:last-child .trace-route'), 'start → done');
    assert.match(await content('.turn:last-child .chat-trace summary'), /0 tool calls/);
    proof.historyAgent = true;
  }
  await selectSidebar('Experiments');
  await settings();
  assert.equal(await evaluate(`document.querySelectorAll('#mcp-tools input:checked').length`), 0);
  console.log(JSON.stringify(proof));
} finally {
  socket?.close();
  app.kill();
}
