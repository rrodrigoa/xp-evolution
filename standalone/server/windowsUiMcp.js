/** MIT-licensed FlaUI-MCP adapter for Windows UI Automation. No arbitrary command
 * or dynamic MCP tool registration: fixed schemas, fixed exe, explicit grants.
 * See https://github.com/shanselman/FlaUI-MCP (MIT).
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const str = (length = 1024) => ({ type: 'string', minLength: 1, maxLength: length });
const optstr = (length = 1024) => ({ type: 'string', maxLength: length });
const shape = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const defs = [
  ['list_windows', 'read', shape({}, []), 'List application windows and handles; UIA text may contain sensitive information.'],
  ['snapshot', 'read', shape({ handle: optstr(100), maxDepth: { type: 'integer', minimum: 1, maximum: 12 } }, []), 'Inspect a window accessibility tree and fresh element refs.'],
  ['get_text', 'read', shape({ ref: str(100) }, ['ref']), 'Read text from a previously inspected UI Automation element.'],
  ['screenshot', 'read', shape({ handle: optstr(100), ref: optstr(100), background: { type: 'boolean' } }, []), 'Capture a screen/window image locally for manual visual inspection.'],
  ['click', 'write', shape({ ref: str(100) }, ['ref']), 'Invoke an exact inspected button or element. May have side effects; requires approval.'],
  ['type', 'write', shape({ ref: str(100), text: str(4096) }, ['ref', 'text']), 'Type into an element, subject to exact-action approval.'],
  ['fill', 'write', shape({ ref: str(100), value: { type: 'string', maxLength: 4096 } }, ['ref', 'value']), 'Replace an inspected form field value.'],
  ['send_keys', 'write', shape({ ref: optstr(100), chord: optstr(100), keys: { type: 'array', items: str(80), minItems: 1, maxItems: 8 } }, []), 'Send exact keyboard chord(s); focus-dependent and approval required.'],
  ['focus', 'write', shape({ handle: str(100) }, ['handle']), 'Focus a Windows application window.'],
  ['launch', 'run-control', shape({ app: str(100) }, ['app']), 'Launch one operator-allowlisted Windows application. Never launches interpreters or arbitrary paths.'],
];
const error = message => Object.assign(new Error(message), { code: 'WINDOWS_UI_TOOL_ERROR' });
const imageLimit = 2 * 1024 * 1024;
const allowedApp = /^(?:notepad|calc|mspaint)\.exe$/i;
const withheld = new Set(['batch', 'close']); // Batch cannot bypass approvals; close may discard unsaved work.

export function createWindowsUiSuite({ enabled = false, exe = process.env.LANGVISION_FLAUI_MCP_EXE, captureDir, clientFactory = connectFlaUI, platform = process.platform } = {}) {
  if (!enabled || platform !== 'win32') return { tools: [], status: () => ({ enabled: false, provider: 'FlaUI-MCP', ready: false }), shutdown: async () => {}, getCapture: () => null };
  if (typeof exe !== 'string' || !path.win32.isAbsolute(exe) || !/\.exe$/i.test(exe) || exe.startsWith('\\\\')) throw error('Set LANGVISION_FLAUI_MCP_EXE to an absolute local .exe path installed by the operator.');
  const captures = new Map();
  let state = null, connecting = null, lastError = null;
  const root = captureDir ?? path.join(process.cwd(), 'data', 'ui-captures');
  const available = () => [...defs.filter(([name]) => !withheld.has(name)).map(([name]) => `windows.${name}`)];
  async function connect() {
    if (state) return state;
    if (!connecting) connecting = (async () => {
      const connection = await clientFactory(exe);
      const declared = new Set((await connection.client.listTools()).tools.map(item => item.name));
      if (!declared.has('windows_snapshot') || !declared.has('windows_list_windows')) {
        await connection.close(); throw error('Installed Windows MCP provider is missing required semantic UIA tools.');
      }
      state = { ...connection, declared };
      lastError = null;
      return state;
    })().catch(failure => { lastError = failure.message; throw failure; }).finally(() => { connecting = null; });
    return connecting;
  }
  function pruneCaptures(force = false) {
    for (const [id, record] of captures) if (force || Date.now() - record.createdAt > 15 * 60_000) {
      try { fs.unlinkSync(record.file); } catch {}
      captures.delete(id);
    }
  }
  function saveCapture(item, workspaceId) {
    pruneCaptures();
    if (item.mimeType !== 'image/png' || typeof item.data !== 'string' || item.data.length > 3 * imageLimit) throw error('Unexpected or oversized UI image.');
    const binary = Buffer.from(item.data, 'base64');
    if (binary.length < 16 || binary.length > imageLimit || binary.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw error('Captured image is invalid or too large.');
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    const id = randomUUID(), file = path.join(root, id + '.png');
    fs.writeFileSync(file, binary, { flag: 'wx', mode: 0o600 });
    captures.set(id, { id, workspaceId, file, bytes: binary.length, sha256: createHash('sha256').update(binary).digest('hex'), createdAt: Date.now() });
    if (captures.size > 24) { const [oldest] = captures.keys(); const previous = captures.get(oldest); try { fs.unlinkSync(previous.file); } catch {} captures.delete(oldest); }
    return { captureId: id, bytes: binary.length, sha256: captures.get(id).sha256, previewUrl: `/api/windows-tools/captures/${id}` };
  }
  const tools = defs.map(([method, risk, schema, description]) => ({
    name: `windows.${method}`, risk, schema, description: `[Windows desktop / FlaUI-MCP] ${description}`, version: 1,
    preview: args => ({ summary: `Windows UIA ${method}`, target: args.handle ?? args.ref ?? args.app ?? 'desktop', ...(method === 'type' || method === 'fill' ? { text: '(see exact prepared arguments in Historia)' } : {}), ...(risk !== 'read' ? { warning: 'Runs on the real signed-in Windows desktop. Not sandboxed.' } : {}) }),
    async execute(args, context) {
      if (context?.signal?.aborted) throw context.signal.reason;
      if (method === 'launch' && !allowedApp.test(args.app)) throw error('Only Notepad, Calculator and Paint can be launched. Start other applications manually.');
      if (method === 'send_keys' && Boolean(args.chord) === Boolean(args.keys)) throw error('Supply exactly one of chord or keys.');
      const connection = await connect();
      if (!connection.declared.has(`windows_${method}`)) throw error(`The installed FlaUI-MCP server does not support windows_${method}.`);
      let result;
      try {
        result = await connection.client.callTool({ name: `windows_${method}`, arguments: args }, undefined,
          { timeout: 30000, signal: context?.signal });
      } catch (failure) {
        // The provider may have performed the action before timing out. Never retry side effects.
        lastError = failure.message;
        throw error(`Windows UIA call failed; outcome may be unknown. Inspect the desktop before retrying. ${failure.message}`);
      }
      if (result.isError) throw error((result.content ?? []).find(part => part.type === 'text')?.text?.slice(0, 600) ?? `Windows ${method} failed.`);
      const images = [], text = [];
      for (const item of result.content ?? []) {
        if (item.type === 'image') images.push(saveCapture(item, context?.identity?.workspaceId));
        if (item.type === 'text') text.push(item.text.slice(0, 22000));
      }
      return { tool: `windows_${method}`, text: text.join('\n').slice(0, 24000), images, untrusted: true };
    },
  }));
  return {
    tools,
    status: () => ({ enabled: true, provider: 'FlaUI-MCP (MIT)', ready: !!state, executableConfigured: true, error: lastError, tools: available() }),
    getCapture(id, workspaceId) { pruneCaptures(); const record = captures.get(id); if (!record || record.workspaceId !== workspaceId || Date.now() - record.createdAt > 15 * 60_000) return null; return record; },
    listCaptures(workspaceId) { pruneCaptures(); return [...captures.values()].filter(c => c.workspaceId === workspaceId && Date.now()-c.createdAt <= 15*60_000).map(({id,bytes,sha256}) => ({id,bytes,sha256})); },
    async shutdown() { const current = state; state = null; pruneCaptures(true); if (current) await current.close(); }
  };
}
export async function connectFlaUI(exe) {
  const [{ Client }, { StdioClientTransport }] = await Promise.all([
    import('@modelcontextprotocol/sdk/client/index.js'), import('@modelcontextprotocol/sdk/client/stdio.js')
  ]);
  const client = new Client({ name: 'langvision-windows-tools', version: '1.0.0' }, { capabilities: {} });
  const transport = new StdioClientTransport({ command: exe, args: [], stderr: 'pipe' });
  await client.connect(transport);
  return { client, close: () => client.close() };
}
