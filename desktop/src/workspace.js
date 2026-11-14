const get = (id) => document.getElementById(id);

function element(tag, text, className) {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
}

const messages = {
  WORKBENCH_MODEL_REQUIRED: 'Choose a model in Models & MCP before sending a message.',
  WORKBENCH_INVALID: 'Check the names, message length, and settings fields.',
  WORKBENCH_LIMIT: 'This workspace has reached its project, chat, or agent limit.',
  MODEL_ENDPOINT_DENIED: 'Use an HTTP URL with a numeric loopback address, port, and /v1.',
  MODEL_ENDPOINT_UNAVAILABLE: 'The local model endpoint is unavailable.',
  LANGVISION_WORKFLOW_INVALID: 'Check the entry, node IDs, and route targets. Every node needs a path to an end.',
  AGENT_GRAPH_INVALID: 'Check the agent graph fields and node limits.',
  AGENT_REVISION_CONFLICT: 'This agent changed. Reopen it before saving again.',
  LV_MODEL_UNAVAILABLE: 'The local model call failed. Check the model server and selected model.',
  LV_MODEL_OUTPUT_INVALID: 'The model returned a response that did not match the agent contract.',
};

export function showGraph(graph, target, edit) {
  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length > 10 || typeof graph.entry !== 'string') {
    throw new Error('A graph needs an entry and a list of up to ten nodes.');
  }
  const nodes = graph.nodes.map((node) => {
    if (!node || typeof node.id !== 'string' || !node.exits || typeof node.exits !== 'object' || Array.isArray(node.exits)) {
      throw new Error('Each node needs an ID and a map of named exits.');
    }
    const exits = Object.entries(node.exits);
    const card = element('li', '', 'node');
    const kind = [node.id === graph.entry ? 'Entry' : '', exits.length ? 'Agent' : 'End'].filter(Boolean).join(' · ');
    card.append(element('span', kind, 'node-kind'), element('strong', node.id));
    if (node.tools === true) card.append(element('span', 'Project MCP tools', 'route'));
    if (typeof node.prompt === 'string') card.append(element('p', node.prompt, 'node-prompt'));
    for (const [route, destination] of exits) {
      if (typeof destination !== 'string') throw new Error('Exit targets must be node IDs.');
      card.append(element('span', `${route} → ${destination}`, 'route'));
    }
    if (exits.length && edit) {
      const button = element('button', 'Edit node');
      button.type = 'button';
      button.setAttribute('aria-label', `Edit ${node.id}`);
      button.addEventListener('click', () => edit(node.id));
      card.append(button);
    }
    return card;
  });
  target.replaceChildren(...nodes);
}

export async function startWorkspace(operate) {
  let projects = [];
  let project = null;
  let chat = null;
  let agent = null;
  let selectedNode = null;
  let before = null;
  let currentView = 'workspace-empty';
  let busy = false;
  const picks = new Map();
  const status = get('workspace-status');

  function notice(text) {
    status.textContent = text;
    status.hidden = !text;
  }

  async function perform(task) {
    if (busy) return;
    busy = true;
    document.body.setAttribute('aria-busy', 'true');
    notice('');
    try {
      await task();
    } catch (error) {
      const code = error?.message ?? String(error);
      notice(messages[code] ?? code.slice(0, 200));
    } finally {
      busy = false;
      document.body.removeAttribute('aria-busy');
    }
  }

  function view(id, title) {
    currentView = id;
    get('top').hidden = false;
    get('legacy-workbench').hidden = true;
    for (const panel of ['workspace-empty', 'conversation', 'agent-view', 'settings-view']) get(panel).hidden = panel !== id;
    get('project-context').textContent = project?.name ?? '';
    get('workspace-title').textContent = title;
    get('project-actions').hidden = !project;
    get('show-agents').setAttribute('aria-pressed', String(id === 'agent-view'));
    get('show-settings').setAttribute('aria-pressed', String(id === 'settings-view'));
  }

  function sidebar() {
    get('projects').replaceChildren(...projects.map((item) => {
      const group = element('section', '', 'project-group');
      const active = item.id === project?.id;
      const button = element('button', item.name, 'sidebar-link project-link');
      button.type = 'button';
      button.setAttribute('aria-expanded', String(active));
      button.addEventListener('click', () => perform(() => openProject(item.id)));
      group.append(button);
      if (!active) return group;
      const chats = element('div', '', 'project-chats');
      const form = element('form', '', 'sidebar-form');
      const input = element('input', '');
      input.placeholder = 'Chat name';
      input.setAttribute('aria-label', 'Chat name');
      input.required = true;
      input.maxLength = 60;
      const submit = element('button', 'New chat');
      form.append(input, submit);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        perform(async () => {
          const { id } = await operate('chat_create', { project: project.id, name: input.value });
          await refreshProject();
          await openChat(id);
        });
      });
      for (const item of project.chats) {
        const link = element('button', item.name, 'sidebar-link chat-link');
        link.type = 'button';
        if (chat?.id === item.id && currentView === 'conversation') link.setAttribute('aria-current', 'page');
        link.addEventListener('click', () => perform(() => openChat(item.id)));
        chats.append(link);
      }
      chats.append(form);
      group.append(chats);
      return group;
    }));
  }

  async function refreshProject() {
    project = await operate('workspace_open', { project: project.id });
  }

  async function openProject(id) {
    project = await operate('workspace_open', { project: id });
    chat = null;
    agent = null;
    get('chat-prompt').value = '';
    if (project.chats.length) return openChat(project.chats[0].id);
    showSettings();
  }

  function agentOptions(target, selected) {
    target.replaceChildren(...project.agents.map((item) => {
      const option = element('option', item.name);
      option.value = item.id;
      return option;
    }));
    if (project.agents.some((item) => item.id === selected)) target.value = selected;
  }

  function renderTurn(turn) {
    const block = element('article', '', 'turn');
    const receipt = turn.receipt;
    const user = element('div', '', 'chat-user');
    user.append(element('strong', 'You'), element('p', turn.prompt));
    const answer = element('div', '', 'chat-answer');
    answer.append(element('strong', receipt.agent), element('p', turn.answer));
    const trace = element('details', '', 'chat-trace');
    trace.append(element('summary', `${receipt.model_calls} model calls · ${receipt.tool_calls} tool calls`));
    trace.append(element('p', `${receipt.model} · Revision ${receipt.revision} · ${receipt.run_id}`, 'muted'));
    trace.append(element('p', receipt.visited_nodes.join(' → '), 'trace-route'));
    const timeline = element('ol', '', 'events');
    for (const event of receipt.events) {
      timeline.append(element('li', `${event.kind.replaceAll('_', ' ')}${event.node ? ` · ${event.node}` : ''}`, 'event'));
    }
    trace.append(timeline);
    if (receipt.events_truncated) trace.append(element('p', 'Trace preview shows the first 36 events.', 'muted'));
    answer.append(trace);
    block.append(user, answer);
    return block;
  }

  async function openChat(id) {
    const next = project.chats.find((item) => item.id === id);
    const page = await operate('chat_open', { project: project.id, chat: id, before: null });
    if (chat?.id !== id) get('chat-prompt').value = '';
    chat = next;
    before = page.before;
    get('older-turns').hidden = !before;
    agentOptions(get('chat-agent'), picks.get(id));
    get('messages').replaceChildren(...page.turns.map(renderTurn));
    view('conversation', chat.name);
    sidebar();
  }

  function showSettings() {
    get('model-endpoint').value = project.endpoint;
    get('model-id').value = project.model;
    get('models').replaceChildren();
    get('mcp-label').value = project.mcp.label;
    get('mcp-tools').replaceChildren(...Object.entries(project.mcp.tools).map(([tool, description]) => {
      const label = element('label', '');
      const input = element('input', '');
      input.type = 'checkbox';
      input.value = tool;
      input.checked = project.mcp.enabled.includes(tool);
      label.append(input, element('span', description));
      return label;
    }));
    view('settings-view', 'Models & MCP');
    sidebar();
  }

  function preview() {
    get('node-form').hidden = true;
    selectedNode = null;
    try {
      showGraph(JSON.parse(get('agent-graph').value), get('agent-nodes'), editNode);
      get('agent-preview-status').textContent = '';
    } catch (error) {
      get('agent-nodes').replaceChildren();
      get('agent-preview-status').textContent = error.message;
    }
  }

  function editNode(id) {
    const graph = JSON.parse(get('agent-graph').value);
    const node = graph.nodes.find((item) => item.id === id);
    selectedNode = id;
    get('node-title').textContent = `Edit ${id}`;
    get('node-prompt').value = node.prompt ?? '';
    get('node-tools').checked = node.tools === true;
    get('node-exits').replaceChildren(...Object.entries(node.exits).map(([route, destination]) => {
      const label = element('label', '');
      const select = element('select', '');
      select.dataset.route = route;
      for (const target of graph.nodes) {
        const option = element('option', target.id);
        option.value = target.id;
        select.append(option);
      }
      select.value = destination;
      label.append(element('span', route), select);
      return label;
    }));
    get('node-form').hidden = false;
    get('node-prompt').focus();
  }

  async function openAgent(id) {
    agent = id ? await operate('agent_get', { project: project.id, agent: id }) : {
      id: null, revision: null, name: '', graph: { entry: 'start', nodes: [
        { id: 'start', prompt: 'Answer the current chat request.', tools: false, exits: { complete: 'done' } },
        { id: 'done', exits: {} },
      ] },
    };
    agentOptions(get('agent-select'), agent.id);
    if (!id) get('agent-select').selectedIndex = -1;
    get('agent-name').value = agent.name;
    get('agent-graph').value = JSON.stringify(agent.graph, null, 2);
    preview();
    view('agent-view', agent.name || 'New agent');
    sidebar();
  }

  get('new-project').addEventListener('click', () => {
    get('project-form').hidden = !get('project-form').hidden;
    if (!get('project-form').hidden) get('project-name').focus();
  });
  get('project-form').addEventListener('submit', (event) => {
    event.preventDefault();
    perform(async () => {
      const { id } = await operate('workspace_create', { name: get('project-name').value });
      ({ projects } = await operate('workspace_list'));
      event.target.reset();
      event.target.hidden = true;
      await openProject(id);
    });
  });
  get('open-tools').addEventListener('click', () => {
    if (busy) return;
    get('top').hidden = true;
    get('legacy-workbench').hidden = false;
    currentView = '';
    sidebar();
  });
  get('show-settings').addEventListener('click', () => perform(showSettings));
  get('show-agents').addEventListener('click', () => perform(() => openAgent(project.agents[0]?.id)));
  get('agent-select').addEventListener('change', (event) => perform(() => openAgent(event.target.value)));
  get('new-agent').addEventListener('click', () => perform(() => openAgent(null)));
  get('agent-graph').addEventListener('input', preview);
  get('node-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy || selectedNode === null) return;
    const graph = JSON.parse(get('agent-graph').value);
    const node = graph.nodes.find((item) => item.id === selectedNode);
    node.prompt = get('node-prompt').value;
    node.tools = get('node-tools').checked;
    node.exits = Object.fromEntries([...get('node-exits').querySelectorAll('select')].map(
      (select) => [select.dataset.route, select.value],
    ));
    get('agent-graph').value = JSON.stringify(graph, null, 2);
    preview();
    get('agent-form').querySelector('button').focus();
  });
  get('agent-form').addEventListener('submit', (event) => {
    event.preventDefault();
    perform(async () => {
      const graph = JSON.parse(get('agent-graph').value);
      const { id } = await operate('agent_save', { project: project.id, agent: agent.id, revision: agent.revision,
        name: get('agent-name').value, graph });
      await refreshProject();
      await openAgent(id);
      notice(`Saved revision ${agent.revision}.`);
    });
  });
  get('discover-models').addEventListener('click', () => perform(async () => {
    const { models } = await operate('workspace_models', { endpoint: get('model-endpoint').value });
    get('models').replaceChildren(...models.map((model) => {
      const option = element('option', '');
      option.value = model;
      return option;
    }));
    notice(`${models.length} models found. Choose one in the Model field.`);
  }));
  get('settings-form').addEventListener('submit', (event) => {
    event.preventDefault();
    perform(async () => {
      await operate('workspace_settings', { project: project.id, endpoint: get('model-endpoint').value,
        model: get('model-id').value, label: get('mcp-label').value,
        tools: [...get('mcp-tools').querySelectorAll('input:checked')].map((input) => input.value) });
      await refreshProject();
      notice('Project settings saved.');
    });
  });
  get('chat-agent').addEventListener('change', (event) => picks.set(chat.id, event.target.value));
  get('chat-send').addEventListener('submit', (event) => {
    event.preventDefault();
    perform(async () => {
      const input = get('chat-prompt');
      const selected = get('chat-agent').value;
      const prompt = input.value;
      input.readOnly = true;
      event.submitter.disabled = true;
      notice('Running agent…');
      try {
        const turn = await operate('chat_send', { project: project.id, chat: chat.id, agent: selected, prompt });
        get('messages').append(renderTurn(turn));
        input.value = '';
        notice('');
      } finally {
        input.readOnly = false;
        event.submitter.disabled = false;
        input.focus();
      }
    });
  });
  get('older-turns').addEventListener('click', () => perform(async () => {
    const page = await operate('chat_open', { project: project.id, chat: chat.id, before });
    before = page.before;
    get('older-turns').hidden = !before;
    get('messages').prepend(...page.turns.map(renderTurn));
  }));

  get('workspace-nav').hidden = false;
  view('workspace-empty', 'Projects');
  await perform(async () => {
    ({ projects } = await operate('workspace_list'));
    sidebar();
    if (projects.length) await openProject(projects[0].id);
  });
}
