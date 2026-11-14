const get = (id) => document.getElementById(id);
const token = document.querySelector('meta[name="xp-session"]').content;
let projects = [];
let project = null;
let chat = null;
let directory = '';
let tab = 'files';
let busy = false;

function element(tag, text = '', className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function request(method, args = {}) {
  const response = await fetch('/api', {
    method: 'POST', mode: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-XP-Session': token },
    body: JSON.stringify({ method, args }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || result.error);
  return result;
}

async function perform(action) {
  if (busy) return;
  busy = true;
  document.body.setAttribute('aria-busy', 'true');
  get('status').hidden = true;
  try {
    await action();
  } catch (error) {
    get('status').textContent = error.message;
    get('status').hidden = false;
  } finally {
    busy = false;
    document.body.removeAttribute('aria-busy');
  }
}

function button(text, action, className) {
  const item = element('button', text, className);
  item.type = 'button';
  item.addEventListener('click', () => perform(action));
  return item;
}

function management(kind, item, args) {
  const group = element('div', '', 'actions manage');
  const label = kind === 'project' ? 'project' : 'conversation';
  group.append(button(`Rename ${label}`, async () => {
    const name = window.prompt(`Rename ${label}`, item.name);
    if (!name || name === item.name) return;
    await request(`${kind}_rename`, { ...args, name });
    await refresh();
  }), button(`Remove ${label}`, async () => {
    if (!window.confirm(`Remove ${label} “${item.name}” and its saved notes?`)) return;
    await request(`${kind}_delete`, args);
    chat = null;
    if (kind === 'project') project = null;
    await refresh();
  }));
  return group;
}

function sidebar() {
  get('projects').replaceChildren(...projects.map((item) => {
    const group = element('section', '', 'group');
    const selected = project?.id === item.id;
    const link = button(item.name, async () => {
      project = { id: item.id };
      chat = null;
      directory = '';
      await refresh();
    }, 'link');
    link.setAttribute('aria-expanded', String(selected));
    group.append(link);
    if (!selected) return group;
    group.append(management('project', project, { project: project.id }));
    const nested = element('div', '', 'chats');
    for (const thread of project.chats) {
      const entry = button(thread.name, async () => {
        chat = await request('chat_open', { project: project.id, chat: thread.id });
        renderChat();
        sidebar();
      }, 'link');
      if (thread.id === chat?.id) entry.setAttribute('aria-current', 'page');
      nested.append(entry);
      if (thread.id === chat?.id) nested.append(management('chat', chat, { project: project.id, chat: chat.id }));
    }
    const form = element('form', '', 'form');
    const label = element('label', 'Conversation name');
    const input = element('input');
    input.id = 'chat-name';
    label.htmlFor = input.id;
    input.required = true;
    input.maxLength = 60;
    form.append(label, input, element('button', 'New conversation'));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      perform(async () => {
        chat = await request('chat_create', { project: project.id, name: input.value });
        await refresh();
      });
    });
    nested.append(form);
    group.append(nested);
    return group;
  }));
}

function renderChat() {
  get('context').textContent = project?.name ?? '';
  get('title').textContent = chat?.name ?? 'Coding workbench';
  get('empty').textContent = project ? 'Start a conversation in this project.' : 'Add a project to attach a folder and start a conversation.';
  get('empty').hidden = Boolean(chat);
  get('note-form').hidden = !chat;
  get('note').value = '';
  get('messages').replaceChildren(...(chat?.notes ?? []).map((note) => element('p', note, 'note')));
}

function clearFiles() {
  get('root-label').textContent = project?.root ?? 'Select a project.';
  get('files').replaceChildren();
  get('file-location').textContent = '';
  get('file-name').textContent = '';
  get('file-text').hidden = true;
  get('file-text').textContent = '';
  get('parent').hidden = true;
}

async function showFiles(path) {
  clearFiles();
  if (!project) return;
  const result = await request('files', { project: project.id, path });
  directory = result.path;
  get('parent').hidden = !directory;
  get('file-location').textContent = directory || 'Project root';
  for (const item of result.items) {
    const child = directory ? `${directory}/${item.name}` : item.name;
    const itemButton = button(item.directory ? `${item.name}/` : item.name, async () => {
      if (item.directory) return showFiles(child);
      get('file-text').hidden = true;
      get('file-name').textContent = '';
      const preview = await request('preview', { project: project.id, path: child });
      get('file-name').textContent = preview.path;
      get('file-text').textContent = preview.text;
      get('file-text').hidden = false;
    }, 'link');
    get('files').append(itemButton);
  }
  if (result.truncated || result.items.length === 0) {
    get('files').append(element('p', result.truncated ? 'Directory listing reached its limit.' : 'No previewable files here.', 'muted'));
  }
}

async function showGraph() {
  const demo = await request('graph');
  const { baseline, candidate } = demo.evaluation;
  get('graph-score').textContent = `Synthetic fixture · ${baseline.correct}/${baseline.total} → ${candidate.correct}/${candidate.total} · Offline illustration`;
  get('graphs').replaceChildren(...[
    ['Baseline', demo.graph_before], ['Candidate', demo.graph_after],
  ].map(([label, graph]) => {
    const article = element('article', '', 'graph');
    article.append(element('h2', label));
    for (const node of graph.nodes) article.append(element('p', `${node.id} · ${node.kind}`));
    for (const edge of graph.edges) article.append(element('p', `${edge.from} → ${edge.to}`, 'muted'));
    return article;
  }));
}

async function showInspect() {
  get('file-pane').hidden = tab !== 'files';
  get('graph-pane').hidden = tab !== 'graph';
  get('files-tab').setAttribute('aria-pressed', String(tab === 'files'));
  get('graph-tab').setAttribute('aria-pressed', String(tab === 'graph'));
  await (tab === 'files' ? showFiles(directory) : showGraph());
}

async function refresh() {
  ({ projects } = await request('projects'));
  if (!project && projects.length) project = { id: projects[0].id };
  if (project) {
    project = await request('project_open', { project: project.id });
    const selected = chat?.id ?? project.chats[0]?.id;
    chat = selected ? await request('chat_open', { project: project.id, chat: selected }) : null;
  }
  sidebar();
  renderChat();
  if (!get('inspect').hidden && tab === 'files') await showFiles(directory);
}

get('new-project').addEventListener('click', () => {
  get('project-form').hidden = !get('project-form').hidden;
  if (!get('project-form').hidden) get('project-name').focus();
});
get('project-form').addEventListener('submit', (event) => {
  event.preventDefault();
  perform(async () => {
    project = await request('project_create', {
      name: get('project-name').value, root: get('project-root').value, read_only: get('root-grant').checked,
    });
    chat = null;
    directory = '';
    event.target.reset();
    event.target.hidden = true;
    await refresh();
  });
});
get('note-form').addEventListener('submit', (event) => {
  event.preventDefault();
  perform(async () => {
    const result = await request('note_add', { project: project.id, chat: chat.id, text: get('note').value });
    chat.notes.push(result.text);
    renderChat();
  });
});
get('inspect-toggle').addEventListener('click', () => perform(async () => {
  const visible = get('inspect').hidden;
  get('inspect').hidden = !visible;
  get('inspect-toggle').setAttribute('aria-expanded', String(visible));
  if (visible) await showInspect();
}));
get('files-tab').addEventListener('click', () => perform(async () => { tab = 'files'; await showInspect(); }));
get('graph-tab').addEventListener('click', () => perform(async () => { tab = 'graph'; await showInspect(); }));
get('parent').addEventListener('click', () => perform(() => showFiles(directory.split('/').slice(0, -1).join('/'))));
perform(refresh);
