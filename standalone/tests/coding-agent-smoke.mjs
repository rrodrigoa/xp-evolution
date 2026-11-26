// Opt-in acceptance against the supplied Inkling deployment only.
await import('./live-inkling.mjs');
if (!process.exitCode) await import('./live-skill-flow.mjs');
