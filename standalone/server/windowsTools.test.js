import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createWindowsCodeTools, applyExactReplacements, safePath } from './windowsCodeTools.js';
import { createWindowsUiSuite } from './windowsUiMcp.js';
import { createWindowsTerminalObserveTools } from './windowsTerminalObserve.js';
import { allowedNavigation, createInteractiveWindowsBrowser } from './windowsInteractiveBrowser.js';
import { protectProjectToolCapabilities } from './projectGrantGuard.js';
import { enhanceWindowsCodingDefinition } from '../shared/windowsCodingTools.js';

const digest = text => createHash('sha256').update(text).digest('hex');
const identity = { identity: { workspaceId: 'project-00000000-0000-4000-8000-000000000001', conversationId: 'conversation-1', userMessageId: 'turn-1' } };
const lease = { granted: true, workspaceId: identity.identity.workspaceId, root: '/tmp/work', id: 'lease', write: true };
function mockWorkspace() {
  let contents = 'export function hello() {\n  return 1;\n}\n';
  const read = { name: 'workspace.read', risk: 'read', execute: () => ({ contents }) };
  const edit = { name: 'workspace.edit', risk: 'write', revision: () => digest(contents), execute: (args, _context, approved) => {
    if (!approved.approvedAt || approved.expectedRevision !== digest(contents)) throw Error('STALE');
    contents = args.contents; return { path: args.path, sha256: digest(contents) };
  } };
  return { workspace: { tools: [read,edit], status: () => lease }, read, edit, text: () => contents };
}

test('exact replacement refuses ambiguity and no-op', () => {
  assert.equal(applyExactReplacements('a\nb\n', [{ find: 'b', replace: 'c' }]), 'a\nc\n');
  assert.throws(() => applyExactReplacements('aaa', [{ find: 'a', replace: 'b' }]), /once/);
  assert.throws(() => applyExactReplacements('aaa', [{ find: 'a', replace: 'a' }]), /once/);
});
test('relative paths exclude traversal, secret paths, device paths', () => {
  assert.equal(safePath('src/foo.ts'), 'src/foo.ts');
  for (const name of ['../secret', '.env', '.git/config', 'C:\\Windows\\win.ini', '/etc/passwd', 'src/../../x', 'src/secret.pem']) assert.throws(() => safePath(name));
});
test('patch needs SHA, approval, exact revision, and rechecks after change', () => {
  const x = mockWorkspace(), tool = createWindowsCodeTools({ workspace: x.workspace }).find(t => t.name === 'workspace.patch');
  const args = { path: 'src/index.ts', expected_sha256: digest(x.text()), changes: [{ find: 'return 1;', replace: 'return 2;' }] };
  assert.throws(() => tool.execute(args, identity, {}), /approval/i);
  const revision = tool.revision(args, identity);
  assert.equal(tool.execute(args, identity, { approvedAt: '2026-11-20', expectedRevision: revision }).path, 'src/index.ts');
  assert.match(x.text(), /return 2/);
  assert.throws(() => tool.execute(args, identity, { approvedAt: '2026-11-20', expectedRevision: revision }), /changed/);
});
test('code tools enforce project identity at tool boundary', () => {
  const x = mockWorkspace(), tools = createWindowsCodeTools({ workspace: x.workspace });
  protectProjectToolCapabilities(tools, () => lease);
  const patch = tools.find(t => t.name === 'workspace.patch'), args = { path:'x.ts',expected_sha256:digest(x.text()),changes:[{find:'return 1',replace:'return 2'}]};
  assert.throws(() => patch.revision(args, { identity: { workspaceId: 'other' } }), /not authorized/i);
  assert.throws(() => patch.execute(args, {}, {}), /not authorized/i);
});
test('ripgrep result parsing and bounded matches', async () => {
  const x = mockWorkspace(); const calls=[];
  const tools = createWindowsCodeTools({ workspace: x.workspace, run: async (bin, args) => { calls.push([bin,args]); return { code: 0, stdout: JSON.stringify({ type:'match', data: { path: { text:'src/f.ts' },line_number:9,lines:{text:'hello()\n'} } })+'\n' }; } });
  const result = await tools.find(t => t.name === 'workspace.grep').execute({pattern:'hello'}, identity);
  assert.deepEqual(result.matches, [{path:'src/f.ts',line:9,text:'hello()'}]);
  assert.equal(calls[0][0], 'rg'); assert.ok(calls[0][1].includes('--'));
});
test('Windows UI tools are opt in and only expose fixed safe methods', async () => {
  let called=0;
  const ui = createWindowsUiSuite({ platform:'win32', enabled:true, exe:'C:\\Tools\\FlaUI-MCP.exe', clientFactory: async () => ({ client: {
    listTools: async()=>({tools:[{name:'windows_snapshot'},{name:'windows_list_windows'},{name:'windows_click'}]}),
    callTool: async()=>{ called++; return {content:[{type:'text',text:'- window Calculator [ref=w1]'}]}; }
  }, close:async()=>{} }) });
  assert.equal(ui.tools.some(t=>t.name==='windows.batch'), false);
  assert.equal(ui.tools.find(t=>t.name==='windows.click').risk, 'write');
  assert.equal((await ui.tools.find(t=>t.name==='windows.snapshot').execute({handle:'w1'},identity)).text.includes('Calculator'), true);
  assert.equal(called,1);
  await assert.rejects(ui.tools.find(t=>t.name==='windows.launch').execute({app:'powershell.exe'},identity), /Only Notepad/);
  await ui.shutdown();
});
test('Windows UI adapter not registered on non-Windows', () => {
  assert.deepEqual(createWindowsUiSuite({platform:'linux',enabled:true}).tools, []);
});
test('terminal.observe combines output and real screen without issuing commands', async () => {
  const calls=[];
  const terminal = { tools: ['read_output','get_screen','wait_for'].map(name=>({name:'terminal.'+name,execute:async args=>{calls.push(name);return name==='read_output'?{text:'ok',next_offset:2}:name==='get_screen'?{revision:7,lines:['ok'],current_line:'ok'}:{matched:true};}})) };
  const result = await createWindowsTerminalObserveTools(terminal)[0].execute({session_id:'id',wait_ms:50},identity);
  assert.equal(result.output.text,'ok'); assert.equal(result.screen.revision,7); assert.equal(result.waited.matched,true);
  assert.deepEqual(calls, ['wait_for','read_output','get_screen']);
});
test('browser host allowlist disallows arbitrary network targets', () => {
  assert.equal(allowedNavigation('http://localhost:3000/', ['localhost']).host, 'localhost:3000');
  for (const host of ['https://evil.example','file:///etc/passwd','http://[::1]:9000','https://user:pass@example.com']) assert.throws(() => allowedNavigation(host,['localhost']));
  assert.deepEqual(createInteractiveWindowsBrowser({platform:'linux',enabled:true}).tools, []);
});
test('graph enhancement scopes tools to reason, verifier and read-only planning', () => {
  const graph = {nodes:['approach','plan_changes','reason','tools','verify','verify_tools','plan'].map(id=>({id,handler:id.endsWith('tools')?'tool':'llm',settings:{toolNames:[],systemPrompt:'',instructionSkillIds:[]}})),resources:{skills:[]}};
  const available = ['workspace.grep','workspace.patch','workspace.hash','terminal.observe','windows.snapshot','windows.click','browser.navigate','browser.snapshot'];
  assert.equal(enhanceWindowsCodingDefinition(graph,available),true);
  assert.equal(enhanceWindowsCodingDefinition(graph,available),false);
  assert.ok(graph.nodes.find(n=>n.id==='reason').settings.toolNames.includes('windows.click'));
  assert.ok(!graph.nodes.find(n=>n.id==='approach').settings.toolNames.includes('windows.click'));
  assert.ok(!graph.nodes.find(n=>n.id==='plan').settings.toolNames.includes('workspace.patch'));
  assert.ok(graph.resources.skills.length >= 3);
});

test('UIA capture is stored only for the matching project and has a bounded local lifetime', async t => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'langvision-ui-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c636000020000050001a5f645400000000049454e44ae426082', 'hex');
  const ui = createWindowsUiSuite({ enabled: true, platform:'win32', exe:'C:\\Tools\\FlaUI-MCP.exe', captureDir: directory, clientFactory: async () => ({
    client: { listTools: async () => ({ tools: [{ name: 'windows_snapshot' },{name:'windows_list_windows'},{ name:'windows_screenshot' }] }),
      callTool: async () => ({ content: [{ type:'image',mimeType:'image/png',data: png.toString('base64') }] }) }, close: async () => {}
  }) });
  const shot = await ui.tools.find(x=>x.name==='windows.screenshot').execute({handle:'w1'},identity);
  const id = shot.images[0].captureId;
  assert.ok(ui.getCapture(id, identity.identity.workspaceId));
  assert.equal(ui.getCapture(id, 'project-other'), null);
  assert.equal(ui.listCaptures(identity.identity.workspaceId).length, 1);
  await ui.shutdown();
});

test('interactive browser returns element refs and never accepts unapproved hosts', async () => {
  let closed=0, clicks=0;
  const page = {
    address: 'about:blank',
    on() {}, url() { return this.address; }, async title() { return 'Local dev'; },
    async goto(url) { this.address = url; },
    async screenshot() { return Buffer.from('89504e470d0a1a0a', 'hex'); },
    locator(query) {
      return {
        async ariaSnapshot() { return '- heading "Local test"'; },
        async evaluateAll(_code, prefix) { return [{ ref:prefix+'1', role:'button', name:'Execute test' }]; },
        first() { return { async click() {clicks++;} }; }
      };
    },
  };
  const browser = createInteractiveWindowsBrowser({ enabled: true, platform:'win32', hosts:'localhost', chromiumFactory: {
    async launch() { return { async newContext() { return { routeWebSocket: async () => {}, route: async () => {}, newPage: async () => page, on(){}, close: async()=>{} }; }, close: async()=>{closed++;} }; }
  } });
  const navigate = browser.tools.find(x=>x.name==='browser.navigate');
  assert.equal(navigate.risk,'write');
  await assert.rejects(navigate.execute({url:'https://unknown.example/'},identity), /not operator-allowlisted/);
  const first = await navigate.execute({url:'http://localhost:3000'},identity);
  assert.equal(first.elements[0].role,'button');
  const click = browser.tools.find(x=>x.name==='browser.click');
  const after = await click.execute({ref:first.elements[0].ref},identity);
  assert.equal(clicks,1);
  assert.ok(after.accessibility.includes('Local test'));
  await browser.shutdown();
  assert.equal(closed,1);
});
test('git history shows real local branch topology without issuing mutating git commands', async () => {
  const x=mockWorkspace(),commands=[];
  const tools=createWindowsCodeTools({workspace:x.workspace,run:async (_git,args)=>{commands.push(args);return args.includes('log')
    ? {code:0,stdout:'* 72de1e9 (HEAD -> main) Fix test\n| * fe88bd1 (feature) Add branch\n|/\n* a830c99 Base\n',stderr:''}
    : {code:0,stdout:'main\n',stderr:''};}});
  const result=await tools.find(t=>t.name==='workspace.git_history').execute({max_commits:12},identity);
  assert.equal(result.branch,'main');assert.equal(result.graph.length,4);
  assert.equal(result.source,'local-git');
  assert.ok(commands.some(args=>args.includes('log')));
  assert.ok(commands.every(args=>!args.some(a=>['fetch','checkout','merge','push','reset','commit','rebase'].includes(a))));
  await assert.rejects(tools.find(t=>t.name==='workspace.git_history').execute({max_commits:1000},identity),/1–40/);
});
