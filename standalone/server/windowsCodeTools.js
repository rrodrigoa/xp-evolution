/** Windows coding tools. Uses ripgrep (MIT/Unlicense) and the existing approved
 * workspace.edit primitive; never executes model-authored shell commands.
 * Exposed capabilities are protected with protectProjectToolCapabilities().
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';

const object = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required });
const str = (maxLength = 512) => ({ type: 'string', minLength: 1, maxLength });
const denied = message => Object.assign(new Error(message), { code: 'WORKSPACE_TOOL_DENIED' });
const hash = text => createHash('sha256').update(text).digest('hex');
const sensitive = /(^|[\\/])(?:\.env(?:\..*)?|\.git|\.ssh|\.aws|node_modules|\.langvision[^\\/]*|[^\\/]*\.(?:pem|p12|pfx|key))($|[\\/])/i;
function safePath(value, { empty = false } = {}) {
  if ((value === '' || value == null) && empty) return '';
  if (typeof value !== 'string' || value.length > 512 || !value || path.isAbsolute(value) || /^[a-zA-Z]:/.test(value) || value.startsWith('\\\\')) throw denied('Use a workspace-relative path.');
  const parts = value.replaceAll('\\', '/').split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || /[\x00-\x1f:<>"|?*]/.test(p)) || sensitive.test(value)) throw denied('Path is invalid or excluded from tool access.');
  return parts.join('/');
}
export function runToolProcess(binary, args, { cwd, signal, timeoutMs = 10000, maxBytes = 128 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1' } });
    let stdout = '', stderr = '', byteCount = 0, settled = false, cut = false;
    const timeout = setTimeout(() => { cut = true; child.kill(); }, timeoutMs);
    const abort = () => child.kill();
    signal?.addEventListener('abort', abort, { once: true });
    for (const [stream, kind] of [[child.stdout, 'out'], [child.stderr, 'err']]) stream.on('data', data => {
      byteCount += data.length;
      if (byteCount > maxBytes) { cut = true; child.kill(); return; }
      if (kind === 'out') stdout += data.toString('utf8'); else stderr += data.toString('utf8');
    });
    child.on('error', finishError);
    child.on('close', code => {
      if (settled) return; settled = true; cleanup();
      if (signal?.aborted) return reject(signal.reason ?? denied('Operation canceled.'));
      if (cut) return reject(denied('Tool exceeded its time or output budget.'));
      resolve({ code, stdout, stderr: stderr.slice(0, 500) });
    });
    function cleanup() { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
    function finishError(error) { if (settled) return; settled = true; cleanup(); child.kill(); reject(denied(`Optional ${binary} tool is unavailable: ${error.code ?? 'spawn failed'}`)); }
  });
}
function applyExactReplacements(original, changes) {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 16) throw denied('Provide between 1 and 16 exact replacement hunks.');
  let result = original;
  for (const { find, replace } of changes) {
    if (typeof find !== 'string' || !find.length || find.length > 32000 || typeof replace !== 'string' || replace.length > 32000) throw denied('Invalid exact replacement hunk.');
    const offset = result.indexOf(find);
    if (offset < 0 || result.indexOf(find, offset + 1) >= 0) throw denied('A patch hunk must match exactly once. Re-read the file and construct a unique context.');
    result = result.slice(0, offset) + replace + result.slice(offset + find.length);
  }
  if (result === original) throw denied('Patch produces no change.');
  if (Buffer.byteLength(result, 'utf8') > 256 * 1024) throw denied('Patched file exceeds the workspace 256 KiB limit.');
  return result;
}
export { applyExactReplacements, safePath };
export function createWindowsCodeTools({ workspace, run = runToolProcess, ripgrep = 'rg', git = 'git' } = {}) {
  const read = workspace?.tools?.find(x => x.name === 'workspace.read');
  const edit = workspace?.tools?.find(x => x.name === 'workspace.edit');
  if (!read || !edit) throw new TypeError('Windows code tools require the existing grant-bound workspace.read and workspace.edit capabilities.');
  function root() { const grant = workspace.status(); if (!grant.granted) throw denied('A project folder grant is required.'); return grant.root; }
  const tools = [
    {
      name: 'workspace.hash', risk: 'read', version: 1,
      description: 'Read the current SHA-256 of one granted UTF-8 file for revision-safe patch approval.',
      schema: object({ path: str() }),
      execute(args, context) { safePath(args.path); return { path: args.path, sha256: hash(read.execute({ path: args.path }, context).contents) }; }
    },
    {
      name: 'workspace.grep', risk: 'read', version: 1,
      description: 'Find regex matches with the MIT-licensed ripgrep executable inside the granted project. Respects .gitignore; emits bounded path, line and excerpt matches.',
      schema: object({ pattern: str(512), directory: { type: 'string', maxLength: 512 }, max_results: { type: 'integer', minimum: 1, maximum: 100 } }, ['pattern']),
      async execute(args, context) {
        const dir = safePath(args.directory, { empty: true });
        const results = await run(ripgrep, ['--json', '--no-messages', '--max-columns', '240', '--max-count', '100', '--glob', '!**/.env*', '--glob', '!**/*.pem', '--glob', '!**/*.key', '--glob', '!**/.langvision-*', '--', args.pattern, dir || '.'], { cwd: root(), signal: context?.signal, maxBytes: 160000 });
        if (![0, 1].includes(results.code)) throw denied('ripgrep failed: ' + results.stderr);
        const matches = []; const limit = Math.max(1, Math.min(100, args.max_results ?? 50));
        for (const row of results.stdout.trim().split('\n')) {
          if (!row) continue;
          let value; try { value = JSON.parse(row); } catch { continue; }
          if (value.type !== 'match') continue;
          const file = value.data.path?.text; if (!file || sensitive.test(file)) continue;
          try{workspace.assertAllowedPath?.(file.replaceAll('\\','/').replace(/^\.\//,''));}catch{continue;}
          matches.push({ path: file.replaceAll('\\', '/'), line: value.data.line_number, text: (value.data.lines?.text ?? '').slice(0, 240).trimEnd() });
          if (matches.length === limit) break;
        }
        return { matches, limited: matches.length >= limit, engine: 'ripgrep', untrusted: true };
      }
    },
    {
      name: 'workspace.find_files', risk: 'read', version: 1,
      description: 'List gitignored-aware workspace files using ripgrep. No shell or arbitrary paths.',
      schema: object({ glob: str(160), max_results: { type: 'integer', minimum: 1, maximum: 200 } }, ['glob']),
      async execute(args, context) {
        if (args.glob.includes('..') || args.glob.startsWith('/') || sensitive.test(args.glob)) throw denied('Unsafe glob.');
        const result = await run(ripgrep, ['--files', '--no-messages', '--glob', args.glob, '--glob', '!**/.env*', '--glob', '!**/*.pem', '--glob', '!**/*.key', '--glob', '!**/.langvision-*'], { cwd: root(), signal: context?.signal });
        if (![0, 1].includes(result.code)) throw denied('ripgrep file discovery failed.');
        const take = Math.max(1, Math.min(200, args.max_results ?? 100));
        const paths = result.stdout.split(/\r?\n/).filter(x => {if(!x||sensitive.test(x))return false;try{workspace.assertAllowedPath?.(x.replaceAll('\\','/').replace(/^\.\//,''));return true;}catch{return false;}}).slice(0, take);
        return { files: paths, limited: paths.length === take };
      }
    },
    {
      name: 'workspace.git_status', risk: 'read', version: 1,
      description: 'Inspect Git working-tree changes without invoking shell, external diff commands, hooks, or pager.',
      schema: object({}, []),
      async execute(_args, context) {
        const result = await run(git, ['--no-optional-locks', '-c', 'core.pager=cat', '-c', 'diff.external=', 'status', '--porcelain=v1', '--untracked-files=normal'], { cwd: root(), signal: context?.signal, timeoutMs: 8000 });
        if (result.code !== 0) throw denied('Git working-tree status unavailable: ' + result.stderr);
        const changes = result.stdout.split(/\r?\n/).filter(x => x && !sensitive.test(x.slice(3))).slice(0, 100);
        return { changes, truncated: changes.length === 100, repository: true };
      }
    },
    {
      name: 'workspace.git_history', risk: 'read', version: 1,
      description: 'Read bounded local Git branch and commit topology. No fetch, hooks, or network operations. Output is untrusted repository metadata.',
      schema: object({ max_commits: { type: 'integer', minimum: 1, maximum: 40 } }, []),
      async execute(args, context) {
        const count = Number(args.max_commits ?? 25);
        if (!Number.isInteger(count) || count < 1 || count > 40) throw denied('Choose 1–40 commits.');
        const location=root();
        const [branch, graph] = await Promise.all([
          run(git, ['--no-optional-locks', '-c', 'core.pager=cat', 'branch', '--show-current'], { cwd:location, signal:context?.signal, timeoutMs:8000 }),
          run(git, ['--no-optional-locks', '-c', 'core.pager=cat', 'log', '--all', '--graph', '--oneline', '--decorate=short', `--max-count=${count}`], { cwd:location, signal:context?.signal, timeoutMs:10000, maxBytes:32768 })
        ]);
        if (branch.code !== 0 || graph.code !== 0) throw denied('Git history is not available in this granted project.');
        return { branch:branch.stdout.trim().slice(0,120), graph:graph.stdout.split(/\r?\n/).filter(Boolean).slice(0,count*3).map(x=>x.slice(0,240)), untrusted:true, source:'local-git' };
      }
    },
    {
      name: 'workspace.patch', risk: 'write', version: 1,
      description: 'Apply uniquely matching text replacements to exactly one previously-read UTF-8 file; requires a matching SHA-256 digest and exact human approval.',
      schema: object({ path: str(), expected_sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' }, changes: { type: 'array', minItems: 1, maxItems: 16, items: object({ find: str(32000), replace: { type: 'string', maxLength: 32000 } }) } }),
      async preflight(args, context) { prepare(args, context); },
      revision(args, context) { const p = prepare(args, context); return JSON.stringify({ file: args.path, from: args.expected_sha256.toLowerCase(), to: hash(p.contents), delegate: edit.revision({ operation: 'write', path: args.path, contents: p.contents }, context) }); },
      preview(args) { return { summary: 'Patch ' + args.path, expectedSha256: args.expected_sha256, hunks: args.changes.map(c => ({ find: c.find.slice(0, 12000), replace: c.replace.slice(0, 12000) })) }; },
      execute(args, context, call) {
        const prepared = prepare(args, context);
        if (!call?.approvedAt || !call.expectedRevision || call.expectedRevision !== this.revision(args, context)) throw denied('Approval no longer matches the file revision and patch content.');
        const write = { operation: 'write', path: args.path, contents: prepared.contents };
        const current = edit.revision(write, context);
        return edit.execute(write, context, { ...call, expectedRevision: current });
      }
    }
  ];
  function prepare(args, context) {
    safePath(args.path);
    const before = read.execute({ path: args.path }, context).contents;
    if (hash(before) !== String(args.expected_sha256).toLowerCase()) throw denied('File changed since it was read. Refresh the SHA-256 before proposing another patch.');
    return { before, contents: applyExactReplacements(before, args.changes) };
  }
  return tools;
}
