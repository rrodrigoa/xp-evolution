import { Router } from 'express';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
/** Same-origin endpoints; upstream server enforces its loopback/auth/CSRF policy. */
export function createMemoryRouter({ memory, projects, agent }) {
  const router = Router();
  function validProject(id) {
    if (typeof id !== 'string' || !/^(default|project-[0-9a-f-]{36})$/.test(id)) fail('Unknown project.', 404);
    if (id !== 'default' && !projects.list().some(project => project.id === id)) fail('Unknown project.', 404);
    return id;
  }
  const wrap = fn => async (req, res) => {
    try {
      const workspaceId = validProject(req.params.workspaceId);
      const value = await fn(req, workspaceId);
      if (value === undefined) return res.status(204).end();
      return res.json(value);
    } catch (error) { return res.status(error.status ?? 422).json({ error: error.message ?? 'Memory request failed.' }); }
  };
  const working = id => Boolean(agent?.turnControllers?.has(id) || agent?.controllers?.has(id));
  router.get('/:workspaceId/status', wrap((req, workspaceId) => memory.stats(workspaceId,
    typeof req.query.conversationId === 'string' ? req.query.conversationId : null)));
  router.get('/:workspaceId/settings', wrap((_req, workspaceId) => memory.getSettings(workspaceId)));
  router.put('/:workspaceId/settings', wrap((req, workspaceId) => memory.setSettings(workspaceId, req.body ?? {})));
  router.get('/:workspaceId/search', wrap((req, workspaceId) => {
    memory.indexWorkspace(workspaceId);
    return { matches: memory.search({ workspaceId, query: String(req.query.q ?? ''), limit: Number(req.query.limit ?? 8),
      excludeConversationId: String(req.query.excludeConversationId || '') || null }), project: workspaceId };
  }));
  router.get('/:workspaceId/threads', wrap((_req, workspaceId) => ({ conversations: memory.listConversations(workspaceId, 60) })));
  router.get('/:workspaceId/threads/:conversationId', wrap((req, workspaceId) => memory.openConversation({ workspaceId,
    conversationId: req.params.conversationId, aroundSequence: Number(req.query.aroundSequence) || null,
    limit: Number(req.query.limit ?? 8) })));
  router.post('/:workspaceId/compact', wrap(async (req, workspaceId) => {
    const conversationId = String(req.body?.conversationId ?? '');
    if (working(conversationId)) fail('Finish or cancel the active agent turn before manually compacting.', 409);
    return memory.compact({ workspaceId, conversationId, force: true });
  }));
  router.get('/:workspaceId/pins', wrap((_req, workspaceId) => ({ pins: memory.listPins(workspaceId) })));
  router.post('/:workspaceId/pins', wrap((req, workspaceId) => memory.addPin(workspaceId, req.body ?? {})));
  router.delete('/:workspaceId/pins/:id', wrap((req, workspaceId) => {
    if (!memory.removePin(workspaceId, req.params.id)) fail('Pin not found in this project.', 404);
    return { deleted: true };
  }));
  router.post('/:workspaceId/purge', wrap((req, workspaceId) => {
    if (req.body?.confirmation !== workspaceId) fail('Confirm the project ID before erasing indexed memory.');
    if (agent?.turnControllers?.size) fail('Finish agent executions before erasing project memory.', 409);
    const cleared = memory.purgeWorkspace(workspaceId);
    memory.setSettings(workspaceId, { enabled: false });
    return { ...cleared, enabled: false, notice: 'Indexed project memory and checkpoints erased; original conversations remain in Historia and chats.' };
  }));
  return router;
}
