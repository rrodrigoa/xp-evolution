/** Compose existing ConPTY APIs into a bounded, live observation tool.
 * This does not create shells or bypass existing terminal session checks.
 * projectGrantGuard must wrap the returned capabilities.
 */
const object = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false });
const id = { type: 'string', minLength: 1, maxLength: 128 };
const integer = (min, max) => ({ type: 'integer', minimum: min, maximum: max });

export function createWindowsTerminalObserveTools(terminal) {
  const names = new Map(terminal?.tools?.map(tool => [tool.name, tool]) ?? []);
  const read = names.get('terminal.read_output'), screen = names.get('terminal.get_screen'), wait = names.get('terminal.wait_for');
  if (!read || !screen || !wait) return [];
  return [{
    name: 'terminal.observe', risk: 'read', version: 1,
    description: 'Observe sanitized incremental stdout/stderr and current real ConPTY screen together. The next_offset is a resumable cursor; optionally wait for a new screen revision.',
    schema: object({ session_id: id, after_offset: integer(0, Number.MAX_SAFE_INTEGER), max_bytes: integer(4, 16384), after_revision: integer(0, Number.MAX_SAFE_INTEGER), wait_ms: integer(0, 30000) }, ['session_id']),
    async execute(args, context) {
      const waitMs = args.wait_ms ?? 0;
      let awaited = null;
      if (waitMs) {
        const result = await wait.execute({ session_id: args.session_id, source: 'output', after_revision: args.after_revision ?? 0, timeout_ms: waitMs }, context);
        if (result.ok === false) throw new Error(result.error?.message ?? 'Terminal watch failed.');
        awaited = { matched: result.matched ?? false, timed_out: result.timed_out ?? false, state: result.state ?? 'unknown' };
      }
      const [output, visible] = await Promise.all([
        read.execute({ session_id: args.session_id, after_offset: args.after_offset ?? 0, max_bytes: args.max_bytes ?? 8192 }, context),
        screen.execute({ session_id: args.session_id, max_lines: 80, include_scrollback: false }, context),
      ]);
      if (output.ok === false || visible.ok === false) throw new Error(output.error?.message ?? visible.error?.message ?? 'Terminal output unavailable.');
      return { session_id: args.session_id, output, screen: visible, ...(awaited ? { waited: awaited } : {}), warning: 'Command echo and text on screen are not evidence of success. Verify exit code or expected output.' };
    }
  }];
}
