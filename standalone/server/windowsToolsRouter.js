import { Router } from 'express';
import fs from 'node:fs';

/** Routes are mounted ONLY on the loopback-only authenticated xp-evolution server.
 * Operator direct terminal input is distinct from agent tool execution; its audit
 * path must record manual commands in Historia.
 */
export function createWindowsToolsRouter({ ui, browser, terminal, grant, audit = () => {} }) {
  const router = Router();
  const fail = (res, error) => res.status(error.status ?? 422).json({ error: error.message ?? 'Windows tool operation failed.' });
  const authorized = workspaceId => {
    const current = grant(workspaceId);
    if (!current?.granted || !workspaceId || current.workspaceId !== workspaceId) throw Object.assign(new Error('The selected project has no active workspace grant.'), { status: 403 });
  };
  router.get('/status', (_req, res) => res.json({ ui: ui.status(), browser: browser.status(), terminal: Boolean(terminal), operatingSystem: process.platform, note: 'Windows automation runs as the signed-in desktop user; approval is mandatory for agent side effects.' }));
  router.get('/terminals', (req, res) => {
    try { authorized(String(req.query.workspaceId ?? '')); res.json({ sessions: terminal?.listMonitors?.(req.query.workspaceId) ?? [] }); }
    catch (error) { fail(res, error); }
  });
  router.get('/terminals/:id', (req, res) => {
    try { authorized(String(req.query.workspaceId ?? '')); res.json(terminal.monitor(req.query.workspaceId, req.params.id, Number(req.query.after ?? 0))); }
    catch (error) { fail(res, error); }
  });
  router.post('/terminals/:id/input', async (req, res) => {
    try {
      const workspaceId = String(req.body?.workspaceId ?? ''); authorized(workspaceId);
      if (req.body?.confirm !== true) throw Object.assign(new Error('Direct terminal action needs an explicit operator confirmation.'), { status: 400 });
      const text = String(req.body?.text ?? '');
      if (!text || text.length > 4096 || /[\x00-\x08\x0b-\x1f\x7f]/.test(text)) throw new Error('Enter a single supported terminal command (up to 4096 characters).');
      const value = await terminal.manualInput(workspaceId, req.params.id, text);
      audit({ workspaceId, kind: 'agent-terminal-manual-input', title: 'Operator typed in terminal', summary: 'Explicit user-supplied terminal input', status: 'completed', surface: 'ai', signature: 'manual-terminal:' + Date.now(), metadata: { sessionId: req.params.id, byteLength: Buffer.byteLength(text) } });
      res.json(value);
    } catch (error) { fail(res, error); }
  });
  router.get('/captures', (req, res) => {
    try { const workspaceId = String(req.query.workspaceId ?? ''); authorized(workspaceId); res.json({ ui: ui.listCaptures?.(workspaceId) ?? [], browser: browser.listCaptures?.(workspaceId) ?? [] }); }
    catch (error) { fail(res, error); }
  });
  for (const [route, provider] of [['captures', ui], ['browser-captures', browser]]) {
    router.get(`/${route}/:id`, (req, res) => {
      try {
        // Serve image data only after an active grant; prevent cross-project reads.
        authorized(String(req.query.workspaceId ?? ''));
        if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.sendStatus(404);
        const capture = provider.getCapture(req.params.id, req.query.workspaceId);
        if (!capture) return res.sendStatus(404);
        res.set('Cache-Control', 'no-store').type('png').send(fs.readFileSync(capture.file));
      } catch (error) { fail(res, error); }
    });
  }
  return router;
}
