// Programmatic Windows browser smoke. Start `xp-evolver ui` before running this.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [url, folder, profile, edge = `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`] = process.argv.slice(2);
assert(url && folder && profile, 'Usage: node smoke_coding_ui.mjs URL PROJECT_FOLDER NEW_PROFILE [EDGE_EXE]');
assert.equal(new URL(url).hostname, '127.0.0.1');
await mkdir(profile);
const browser = spawn(edge, [
  '--headless=new', '--disable-background-networking', '--no-first-run', '--disable-sync',
  '--remote-debugging-port=0', `--user-data-dir=${resolve(profile)}`, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
let socket;
let id = 0;
const pending = new Map();

async function until(action, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const value = await action();
    if (value) return value;
    await delay(120);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function cdp(method, params = {}) {
  const current = ++id;
  return new Promise((done, reject) => {
    const timeout = setTimeout(() => { pending.delete(current); reject(new Error(`CDP timed out on ${method}`)); }, 5000);
    pending.set(current, (response) => {
      clearTimeout(timeout);
      if (response.error) reject(new Error(response.error.message));
      else done(response.result);
    });
    socket.send(JSON.stringify({ id: current, method, params }));
  });
}

async function evaluate(expression) {
  const response = await cdp('Runtime.evaluate', { expression, returnByValue: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description);
  return response.result.value;
}

const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const fill = (id, value) => evaluate(`document.getElementById(${JSON.stringify(id)}).value = ${JSON.stringify(value)}`);
const idle = () => until(() => evaluate(`!document.body.hasAttribute('aria-busy')`), 'workbench request');
const text = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent`);
const scriptProbe = '<img src=x onerror="window.xpExecuted=true">';

try {
  const port = await until(async () => {
    try { return (await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; }
    catch { return null; }
  }, 'Edge DevTools');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((done, reject) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', (event) => {
    const response = JSON.parse(event.data);
    pending.get(response.id)?.(response);
    pending.delete(response.id);
  });
  await cdp('Page.navigate', { url });
  await until(() => evaluate(`Boolean(document.getElementById('new-project')) && document.readyState === 'complete'`), 'workbench');
  await idle();
  await click('#new-project');
  await fill('project-name', 'Offline library');
  await fill('project-root', resolve(folder));
  await click('#root-grant');
  await click('#project-form button');
  await idle();
  assert.equal(await text('#context'), 'Offline library');
  await fill('chat-name', 'Design notes');
  await click('.chats form button');
  await idle();
  assert.equal(await text('#title'), 'Design notes');
  await fill('note', scriptProbe);
  await click('#note-form button');
  await idle();
  assert.equal(await text('.note'), scriptProbe);
  await click('#inspect-toggle');
  await idle();
  await evaluate(`[...document.querySelectorAll('#files button')].find(b => b.textContent === 'README.md').click()`);
  await idle();
  assert.equal(await text('#file-text'), scriptProbe);
  assert(await evaluate(`!window.xpExecuted && !document.querySelector('.note img, #file-text img')`));
  await click('#graph-tab');
  await idle();
  assert.match(await text('#graph-score'), /3\/6 → 6\/6/);
  await cdp('Page.reload');
  await until(async () => await text('.note') === scriptProbe, 'persisted note after reload');
  assert.equal(await text('#title'), 'Design notes');
  console.log(JSON.stringify({ project: true, conversation: true, reload: true, literalFile: true, xssInert: true, syntheticGraph: true }));
} finally {
  if (socket?.readyState === WebSocket.OPEN) await cdp('Browser.close').catch(() => {});
  socket?.close();
  browser.kill();
}
