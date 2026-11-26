/** User-approved interactive Windows browser: Playwright is already an upstream
 * dependency (Apache-2.0; no new dependency introduced). MIT Stagehand remains
 * an optional higher-level adapter, not required by this deterministic layer.
 */
import { randomUUID, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const bad = (code, description) => Object.assign(new Error(description), { code });
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const text = (maxLength = 2000) => ({ type: 'string', minLength: 1, maxLength });
const SESSION_LIMIT = 2, TTL_MS = 10 * 60_000;
function hostsFrom(value) {
  return value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean).filter(s => /^\*\.[a-z0-9.-]+$|^[a-z0-9.-]+$/.test(s));
}
export function allowedNavigation(raw, allowedHosts) {
  let url;
  try { url = new URL(raw); } catch { throw bad('BROWSER_INVALID_URL', 'Provide a valid HTTP(S) URL.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048 || url.hostname.endsWith('.local')) throw bad('BROWSER_INVALID_URL', 'Only approved HTTP(S) origins without credentials are permitted.');
  const hostname = url.hostname.toLowerCase();
  if (!allowedHosts.some(host => host.startsWith('*.') ? hostname.endsWith(host.slice(1)) && hostname !== host.slice(2) : hostname === host)) throw bad('BROWSER_HOST_DENIED', `Host '${hostname}' is not operator-allowlisted for the interactive browser.`);
  return url;
}
export function createInteractiveWindowsBrowser({ enabled = false, hosts = process.env.LANGVISION_BROWSER_ALLOWED_HOSTS ?? 'localhost,127.0.0.1', chromiumFactory, captureDir, platform = process.platform } = {}) {
  if (!enabled || platform !== 'win32') return { tools: [], status: () => ({ enabled: false }), cleanupTurn: async () => {}, shutdown: async () => {}, getCapture: () => null };
  const allowlist = hostsFrom(hosts);
  if (!allowlist.length) throw bad('BROWSER_CONFIG_INVALID', 'Set LANGVISION_BROWSER_ALLOWED_HOSTS to a comma-separated list of explicit hostnames.');
  const sessions = new Map(), captures = new Map();
  let browserPromise;
  const root = captureDir ?? path.join(process.cwd(), 'data', 'browser-captures');
  const openBrowser = async () => {
    const factory = chromiumFactory ?? (await import('playwright')).chromium;
    return factory.launch({ channel: 'msedge', headless: false, args: ['--disable-background-networking'] });
  };
  async function cleanupTurn(id) {
    const session = sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    clearTimeout(session.idle);
    try { await session.context.close(); } catch {}
  }
  const getTurn = context => {
    const id = context?.identity?.userMessageId;
    if (!id) throw bad('BROWSER_IDENTITY_REQUIRED', 'Browser control requires a known agent execution.');
    return id;
  };
  async function ensureSession(context, create) {
    const id = getTurn(context);
    let session = sessions.get(id);
    if (!session && !create) throw bad('BROWSER_SESSION_REQUIRED', 'Call browser.navigate to start a session first.');
    if (!session) {
      if (sessions.size >= SESSION_LIMIT) throw bad('BROWSER_SESSION_LIMIT', 'Close an existing browser before opening another.');
      browserPromise ??= openBrowser().catch(error => { browserPromise = null; throw error; });
      const browser = await browserPromise;
      const contextBrowser = await browser.newContext({ acceptDownloads: false, serviceWorkers: 'block', permissions: [] });
      await contextBrowser.routeWebSocket('**/*', route => route.close());
      await contextBrowser.route('**/*', route => {
        try { allowedNavigation(route.request().url(), allowlist); return route.continue(); }
        catch { return route.abort('blockedbyclient').catch(() => {}); }
      });
      const page = await contextBrowser.newPage();
      session = { context: contextBrowser, page, elements: new Set(), generation: 0, queue: Promise.resolve(), events: [], idle: null };
      page.on('console', msg => { if (msg.type() === 'error' || msg.type() === 'warning') session.events.push({ level: msg.type(), text: msg.text().slice(0, 1000) }); if (session.events.length > 100) session.events.shift(); });
      page.on('pageerror', e => { session.events.push({ level: 'exception', text: e.message.slice(0, 1000) }); if (session.events.length > 100) session.events.shift(); });
      contextBrowser.on('page', tab => { if (tab !== page) void tab.close().catch(() => {}); });
      sessions.set(id, session);
    }
    clearTimeout(session.idle);
    session.idle = setTimeout(() => void cleanupTurn(id), TTL_MS);
    session.idle.unref();
    return session;
  }
  function pruneCaptures(force = false) {
    for (const [id, record] of captures) if (force || Date.now() - record.createdAt > 15 * 60_000) {
      try { fs.unlinkSync(record.filename); } catch {}
      captures.delete(id);
    }
  }
  function safeCapture(buffer, workspaceId) {
    pruneCaptures();
    if (buffer.length > 2 * 1024 * 1024) throw bad('BROWSER_CAPTURE_LIMIT', 'Screenshot exceeded 2 MiB.');
    const id = randomUUID();
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    const filename = path.join(root, id + '.png');
    fs.writeFileSync(filename, buffer, { flag: 'wx', mode: 0o600 });
    const value = { id, workspaceId, filename, bytes: buffer.length, createdAt: Date.now(), sha256: createHash('sha256').update(buffer).digest('hex') };
    captures.set(id, value);
    if (captures.size > 24) { const oldest = captures.keys().next().value; try { fs.unlinkSync(captures.get(oldest).filename); } catch {} captures.delete(oldest); }
    return { captureId: id, bytes: value.bytes, sha256: value.sha256, previewUrl: `/api/windows-tools/browser-captures/${id}` };
  }
  async function snapshot(session) {
    const page = session.page;
    const accessibility = (await page.locator('body').ariaSnapshot({ timeout: 6000 })).slice(0, 16000);
    session.generation++;
    const prefix = 'lv' + session.generation + '-';
    const elements = await page.locator('a,button,input,textarea,select,[role="button"],[role="link"],[contenteditable="true"]').evaluateAll((els, prefix) => {
      const results = []; let i = 0;
      for (const el of els) {
        if (i >= 90) break;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || el.getClientRects().length === 0) continue;
        const ref = prefix + (++i); el.setAttribute('data-langvision-ref', ref);
        const role = el.getAttribute('role') || ({ A: 'link', BUTTON: 'button', INPUT: 'input', TEXTAREA: 'textbox', SELECT: 'select' }[el.tagName] || 'control');
        const name = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.innerText || el.getAttribute('title') || '').trim().slice(0, 120);
        results.push({ ref, role, name });
      }
      return results;
    }, prefix);
    session.elements = new Set(elements.map(el => el.ref));
    return { url: page.url(), title: (await page.title()).slice(0, 240), accessibility, elements, untrusted: true };
  }
  function locator(session, ref) {
    if (!session.elements.has(ref) || !/^lv\d+-\d+$/.test(ref)) throw bad('BROWSER_REF_STALE', 'Element reference is stale. Call browser.snapshot to refresh it.');
    return session.page.locator(`[data-langvision-ref="${ref}"]`).first();
  }
  const defs = [
    ['navigate', 'write', object({ url: text(2048) }, ['url']), 'Open an operator-allowlisted URL in a managed Microsoft Edge window. Explicit approval required.'],
    ['snapshot', 'read', object({}, []), 'Read an accessibility snapshot and stable element references in the open browser.'],
    ['click', 'write', object({ ref: text(100) }, ['ref']), 'Click an inspected element; web actions may submit data and require approval.'],
    ['fill', 'write', object({ ref: text(100), value: { type: 'string', maxLength: 4000 } }, ['ref', 'value']), 'Fill an inspected input with exact approved text.'],
    ['press', 'write', object({ ref: text(100), key: text(80) }, ['ref', 'key']), 'Send a key/chord to an inspected element; approval required.'],
    ['console', 'read', object({}, []), 'Read bounded browser console warnings/errors and runtime exceptions.'],
    ['screenshot', 'read', object({}, []), 'Capture a bounded PNG locally for user review; does not send images to the LLM.'],
    ['close', 'navigate', object({}, []), 'Close the browser for the current agent execution.'],
  ];
  const tools = defs.map(([method, risk, schema, description]) => ({
    name: `browser.${method}`, description, schema, risk, version: 1,
    preview: args => ({ summary: `Browser ${method}`, url: args.url, ref: args.ref, ...(args.value ? { value: '[provided in the approved arguments]' } : {}) }),
    async execute(args, context) {
      const id = getTurn(context);
      if (method === 'close') { await cleanupTurn(id); return { closed: true }; }
      if (method === 'navigate') allowedNavigation(args.url, allowlist);
      const s = await ensureSession(context, method === 'navigate');
      const work = s.queue.then(async () => {
        context?.signal?.throwIfAborted();
        if (method === 'navigate') { s.elements.clear(); await s.page.goto(args.url, { waitUntil: 'domcontentloaded', timeout: 15000 }); return snapshot(s); }
        if (method === 'snapshot') return snapshot(s);
        if (method === 'console') return { entries: s.events.slice(-60), untrusted: true };
        if (method === 'screenshot') return safeCapture(await s.page.screenshot({ type: 'png', timeout: 7000 }), context?.identity?.workspaceId);
        const target = locator(s, args.ref);
        if (method === 'click') await target.click({ timeout: 7000 });
        if (method === 'fill') await target.fill(args.value, { timeout: 7000 });
        if (method === 'press') await target.press(args.key, { timeout: 7000 });
        s.elements.clear();
        return snapshot(s);
      });
      s.queue = work.catch(() => {});
      return work;
    },
  }));
  return { tools, status: () => ({ enabled: true, hosts: allowlist, sessions: sessions.size }), cleanupTurn,
    getCapture(id, workspaceId) { pruneCaptures(); const v = captures.get(id); return v && v.workspaceId === workspaceId && Date.now() - v.createdAt <= 15 * 60_000 ? { file: v.filename, bytes: v.bytes } : null; },
    listCaptures(workspaceId) { pruneCaptures(); return [...captures.values()].filter(c => c.workspaceId === workspaceId && Date.now()-c.createdAt <= 15*60_000).map(({id,bytes,sha256})=>({id,bytes,sha256})); },
    async shutdown() { await Promise.all([...sessions.keys()].map(cleanupTurn)); pruneCaptures(true); const active = await browserPromise?.catch(() => null); if (active) await active.close(); browserPromise = null; }
  };
}
