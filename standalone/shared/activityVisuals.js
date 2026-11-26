/** Pure presentation metadata. Never derives execution success from model prose. */
export const TOOL_KINDS = Object.freeze({
  files: { icon: 'file-pen-line', tone: 'blue', label: 'File operation' },
  code: { icon: 'braces', tone: 'violet', label: 'Code Mode program' },
  file_add: { icon: 'file-plus-2', tone: 'green', label: 'Create file' },
  file_remove: { icon: 'file-minus-2', tone: 'red', label: 'Remove file' },
  file_move: { icon: 'file-symlink', tone: 'violet', label: 'Move file' },
  search: { icon: 'search-code', tone: 'cyan', label: 'Search source' },
  git: { icon: 'git-branch', tone: 'orange', label: 'Git operation' },
  internet: { icon: 'globe-2', tone: 'cyan', label: 'Web navigation' },
  browser: { icon: 'app-window', tone: 'cyan', label: 'Browser interaction' },
  desktop: { icon: 'monitor-smartphone', tone: 'purple', label: 'Windows application' },
  terminal: { icon: 'terminal-square', tone: 'yellow', label: 'Terminal session' },
  thinking: { icon: 'brain-circuit', tone: 'violet', label: 'Model reasoning' },
  memory: { icon: 'database-zap', tone: 'teal', label: 'Past experience' },
  evolution: { icon: 'git-pull-request-arrow', tone: 'purple', label: 'Graph experiment' },
  model: { icon: 'cpu', tone: 'purple', label: 'Model loading' },
  approval: { icon: 'shield-alert', tone: 'amber', label: 'Approval required' },
  other: { icon: 'wrench', tone: 'slate', label: 'Agent tool' },
});
const pending = new Set(['requested','pending','executing','running','loading','queued','starting']);
export function toolVisual(call = {}) {
  const name = String(call.toolName ?? call.name ?? '').toLowerCase();
  const args = call.arguments ?? call.args ?? {};
  let kind = 'other', action = name.split('.').at(-1)?.replaceAll('_',' ') || 'Tool';
  if (/^code\.execute/.test(name)) kind='code';
  else if (/^workspace\.(edit|patch|read|list)|^code\.(edit|patch)|file\./.test(name)) {
    kind = 'files';
    const op = String(args.operation ?? '').toLowerCase();
    if (/delete|remove|unlink/.test(name) || op === 'delete') kind = 'file_remove';
    else if (/create|add/.test(name) || op === 'mkdir' || (op === 'write' && call.preview?.before === null)) kind = 'file_add';
    else if (/rename|move/.test(name) || op === 'rename') kind = 'file_move';
  } else if (/^workspace\.search|rg\.search|code\.search|symbol\./.test(name)) kind = 'search';
  else if (/^git\.|^vcs\.|^workspace\.git_/.test(name)) kind = 'git';
  else if (/^web\.|^research\./.test(name)) kind = 'internet';
  else if (/^browser\.|^edge\./.test(name)) kind = 'browser';
  else if (/^windows\.|^desktop\.|^ui\./.test(name)) kind = 'desktop';
  else if (/^terminal\.|^shell\.|^workspace\.run/.test(name)) kind = 'terminal';
  else if (/^history\.|^experience\.|^skills\./.test(name)) kind = 'memory';
  else if (/^evolution\.|^graph\.experiment/.test(name)) kind = 'evolution';
  else if (/^llama\.|^model\./.test(name)) kind = 'model';
  const state = String(call.status ?? 'requested').toLowerCase();
  const phase = ['failed','error','denied','rejected'].includes(state) ? 'error' :
    ['completed','success','applied'].includes(state) ? 'success' : pending.has(state) ? 'working' : 'neutral';
  const path = args.path ?? args.destination ?? call.preview?.summary ?? null;
  return { ...TOOL_KINDS[kind], kind, phase, action, path: typeof path === 'string' ? path.slice(0,220) : null,
    isPending: pending.has(state), state, label: `${TOOL_KINDS[kind].label}: ${action}` };
}
export function thinkingLines(value, maxLines = 80) {
  if (typeof value !== 'string') return [];
  const lines = value.replace(/\r\n?/g,'\n').split('\n').map(x => x.trimEnd()).filter(Boolean);
  const visible = lines.slice(0,maxLines).map((text,i)=>({index:i+1,text:text.slice(0,500)}));
  return lines.length > maxLines ? [...visible,{index:maxLines+1,text:`… ${lines.length-maxLines} more lines; inspect the original model trace in Historia.`}] : visible;
}
export function groupGitFlow(actions=[]) {
  return actions.map((action,index)=>({ ...action, visual:toolVisual(action), step:index+1, continuation:index < actions.length-1 }));
}
