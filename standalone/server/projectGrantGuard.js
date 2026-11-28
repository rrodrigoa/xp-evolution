/**
 * Project-level tool authorization. These checks run inside the registered capability
 * methods; UI project selection and LLM-authored paths are NOT trust boundaries.
 *
 * The caller must bind these guards before publishing the capabilities to the
 * primitive agent registry. The workspace grant is a one-root, ephemeral lease.
 */
const denied = () => Object.assign(new Error('The active project is not authorized for this coding workspace grant. Grant a folder in the current project.'), {
  code: 'PROJECT_ACCESS_DENIED', status: 403
});

export function protectProjectToolCapabilities(tools, getGrant) {
  if (!Array.isArray(tools) || typeof getGrant !== 'function') throw new TypeError('Expected capability array and a server-owned grant lookup.');
  for (const tool of tools) {
    if (!tool || typeof tool.name !== 'string' || typeof tool.execute !== 'function') throw new TypeError('Expected an executable named coding capability.');
    if (tool.__langvisionProjectBound) continue;
    for (const method of ['execute', 'revision', 'preflight', 'preview']) {
      if (typeof tool[method] !== 'function') continue;
      const original = tool[method];
      tool[method] = function (...args) {
        const context = args[1];
        const workspaceId = context?.identity?.workspaceId;
        const grant = getGrant(args[0],context);
        // No fall-through for ambiguous identities. The grant is valid only for
        // the bound project; the grant's own expiry/root checks run downstream.
        if (!grant?.granted || !workspaceId || workspaceId !== grant.workspaceId) throw denied();
        return original.apply(this, args);
      };
    }
    Object.defineProperty(tool, '__langvisionProjectBound', { value: true, enumerable: false, configurable: false });
  }
  return tools;
}
