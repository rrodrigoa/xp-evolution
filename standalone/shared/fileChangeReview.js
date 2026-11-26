/** UI-only, bounded diff projection of the exact prepared workspace tool call.
 * NEVER infer whether changes were applied from their preview. Status comes from
 * the persisted tool-call row, not the model's prose or result text.
 */
export const FILE_CHANGE_TOOL_NAMES = Object.freeze(['workspace.edit', 'workspace.patch']);
export const MAX_RENDER_SOURCE_BYTES = 192 * 1024;
const MAX_GRID = 260000;
const MAX_ROWS = 350;

const linesOf = value => { const raw = String(value).replace(/\r\n?/g, '\n'); if (!raw) return []; const rows = raw.split('\n'); if (raw.endsWith('\n')) rows.pop(); return rows; };
const bytes = value => new TextEncoder().encode(String(value)).length;
function sameText(a, b) { return a === b; }
const changeStatus = status => status === 'completed' ? 'applied' : status === 'failed' ? 'failed' : status === 'pending' ? 'proposed' : status === 'executing' ? 'executing' : 'unconfirmed';

export function isFileChange(call) {
  if (!call || !FILE_CHANGE_TOOL_NAMES.includes(call.name)) return false;
  if (call.name === 'workspace.patch') return true;
  return ['write', 'delete', 'rename', 'mkdir'].includes(call.arguments?.operation);
}
/** Build a bounded LCS diff; for huge dissimilar regions, show a coarse block.
 * Coarse blocks have precise before/after line counts, never invented line refs.
 */
export function diffText(before, after, { context = 3, maxRows = MAX_ROWS } = {}) {
  if (typeof before !== 'string' || typeof after !== 'string') return { available: false, reason: 'Exact file snapshots were not retained in the tool preview.' };
  if (before.includes('\0') || after.includes('\0')) return { available: false, reason: 'Binary content has no inline text diff.' };
  if (bytes(before) > MAX_RENDER_SOURCE_BYTES || bytes(after) > MAX_RENDER_SOURCE_BYTES) return { available: false, reason: 'File exceeds the bounded inline diff budget; inspect the original action in Historia.' };
  const old = linesOf(before), next = linesOf(after);
  const newlineChanged = before !== after && (before.endsWith('\n') !== after.endsWith('\n'));
  const crlfChanged = before.replace(/\r\n/g, '\n') === after.replace(/\r\n/g, '\n') && before !== after;
  let prefix = 0;
  while (prefix < old.length && prefix < next.length && sameText(old[prefix], next[prefix])) prefix++;
  let suffix = 0;
  while (suffix < old.length - prefix && suffix < next.length - prefix && sameText(old[old.length - suffix - 1], next[next.length - suffix - 1])) suffix++;
  const a = old.slice(prefix, old.length - suffix), b = next.slice(prefix, next.length - suffix);
  let core = [];
  let coarse = false;
  if (a.length * b.length > MAX_GRID) {
    coarse = true;
    core = [...a.map(text => ({ kind: 'remove', text })), ...b.map(text => ({ kind: 'add', text }))];
  } else {
    const width = b.length + 1;
    const matrix = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
      const offset = i * width + j;
      matrix[offset] = a[i] === b[j] ? matrix[(i + 1) * width + j + 1] + 1
        : Math.max(matrix[(i + 1) * width + j], matrix[i * width + j + 1]);
    }
    for (let i = 0, j = 0; i < a.length || j < b.length;) {
      if (i < a.length && j < b.length && a[i] === b[j]) { core.push({ kind: 'context', text: a[i] }); i++; j++; }
      else if (i < a.length && (j === b.length || matrix[(i + 1) * width + j] >= matrix[i * width + j + 1])) core.push({ kind: 'remove', text: a[i++] });
      else core.push({ kind: 'add', text: b[j++] });
    }
  }
  const staged = [...old.slice(0, prefix).map(text => ({ kind: 'context', text })), ...core,
    ...old.slice(old.length - suffix).map(text => ({ kind: 'context', text }))];
  let oldN = 1, newN = 1, additions = 0, deletions = 0;
  const mapped = staged.map(item => {
    const row = { ...item, oldLine: item.kind === 'add' ? null : oldN++, newLine: item.kind === 'remove' ? null : newN++ };
    if (item.kind === 'add') additions++;
    if (item.kind === 'remove') deletions++;
    return row;
  });
  const changed = mapped.flatMap((row, i) => row.kind === 'context' ? [] : [i]);
  const ranges = [];
  for (const i of changed) {
    const from = Math.max(0, i - context), to = Math.min(mapped.length, i + context + 1);
    const last = ranges.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else ranges.push([from, to]);
  }
  let remaining = Math.max(20, Math.min(1500, maxRows));
  let truncated = false;
  const hunks = [];
  for (const [start, stop] of ranges) {
    if (remaining <= 0) { truncated = true; break; }
    const subset = mapped.slice(start, stop);
    const rendered = subset.slice(0, remaining);
    if (rendered.length < subset.length) truncated = true;
    remaining -= rendered.length;
    const oldStart = mapped.slice(0, start).filter(x => x.kind !== 'add').length + 1;
    const newStart = mapped.slice(0, start).filter(x => x.kind !== 'remove').length + 1;
    hunks.push({ oldStart, newStart, oldCount: subset.filter(x => x.kind !== 'add').length,
      newCount: subset.filter(x => x.kind !== 'remove').length, rows: rendered });
    if (truncated) break;
  }
  return { available: true, additions, deletions, newlineChanged, crlfChanged, unchanged: changed.length === 0 && !newlineChanged && !crlfChanged, truncated,
    coarse, hunks, oldLines: old.length, newLines: next.length };
}

export function presentFileChange(call) {
  if (!isFileChange(call)) return null;
  const args = call.arguments ?? {}, preview = call.preview ?? {};
  const path = String(args.path || preview.path || 'Unknown file').slice(0, 512);
  const operation = call.name === 'workspace.patch' ? 'patch' : args.operation;
  const status = changeStatus(call.status);
  let before = typeof preview.before === 'string' ? preview.before : undefined;
  let after = typeof preview.after === 'string' ? preview.after : undefined;
  if (operation === 'write' && after === undefined && typeof args.contents === 'string') after = args.contents;
  if (operation === 'write' && preview.before === null) before = ''; // New file, captured as null by workspace.edit.
  if (operation === 'delete' && typeof before === 'string') after = '';
  const diff = ['write', 'delete', 'patch'].includes(operation) ? diffText(before, after)
    : { available: false, reason: 'This operation does not contain a text diff.' };
  const hunks = operation === 'patch' && !diff.available && Array.isArray(preview.hunks)
    ? preview.hunks.slice(0, 16).map(item => ({ find: String(item.find ?? '').slice(0, 12000), replace: String(item.replace ?? '').slice(0, 12000) })) : [];
  return { actionId: call.id, path, operation, status, error: call.error ?? null,
    risk: call.risk ?? 'write', createdAt: call.createdAt, completedAt: call.completedAt,
    diff, partialHunks: hunks, expectedDigest: preview.expectedSha256 ?? args.expected_sha256 ?? null,
    revision: call.expectedRevision ? 'Revision bound' : 'No revision recorded',
    destination: args.destination ?? null };
}
export function summarizeChanges(calls) {
  const changes = (Array.isArray(calls) ? calls : []).map(presentFileChange).filter(Boolean);
  const files = new Set(changes.map(x => x.path));
  return { changes, files: files.size, incompleteCounts: changes.some(x => x.status === 'applied' && ['write','delete','patch'].includes(x.operation) && !x.diff.available), additions: changes.filter(x => x.status === 'applied').reduce((sum, x) => sum + (x.diff.available ? x.diff.additions : 0), 0),
    deletions: changes.filter(x => x.status === 'applied').reduce((sum, x) => sum + (x.diff.available ? x.diff.deletions : 0), 0),
    applied: changes.filter(x => x.status === 'applied').length,
    pending: changes.filter(x => x.status === 'proposed').length,
    failed: changes.filter(x => x.status === 'failed').length };
}
/** Request-review comments are user-authored text only; no executable action. */
export function reviewReference(change, comment, { oldLine = null, newLine = null } = {}) {
  const range = newLine != null ? ` new:${newLine}` : oldLine != null ? ` old:${oldLine}` : '';
  return `Review ${change.path}${range} (tool ${change.actionId}): ${String(comment ?? '').trim().slice(0, 2000)}`;
}
