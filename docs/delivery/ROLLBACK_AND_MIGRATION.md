# No-regression upgrade, rollback and partial-work recovery

## Invariant

A failed Codex turn must not make the last stable user demo unusable. A failed graph evolution must not mutate an active pinned execution or leave the candidate pointer inconsistent. An interrupted installation/migration must not corrupt a user's approved skill catalog.

## Development changes (all slices)

- Preserve a stable previous `Vxx` demo command in `STATUS.md`. Execute it before and after each change.
- Narrow changes behind feature flags and additive schema migrations. If new feature is incomplete or tests fail, leave feature OFF and keep previous commands functioning. Do not fake a successful response.
- Prefer reviewable Git commits/PRs per user-visible slice. Before invasive edits record git status, branch/SHA and uncommitted paths. Do not reset, force-push or discard unrelated user changes.
- At a failing dependency boundary (LangVision missing, local model offline, sandbox absent), use a named error and a working earlier/offline mode. Do not silently switch the implementation to a custom substitute execution engine.
- A partial `Vxx.A` substep is allowed only if it preserves the currently usable Vxx-1 baseline and has a testable new artifact (e.g. a `doctor` or immutable contract fixture).

## Persistent graph/skill/release artifacts (P1–P6)

- Store immutable candidate graph definitions by content hash. Pointer updates use compare-and-swap; stale candidate promotions fail without modifying selected graph.
- Pin revisions of node code, skill, model routing policy and schema in every execution manifest; editing a graph cannot rewrite running/paused executions.
- Checkpoint schema migration is explicit, reversible where possible, and tested with real restart/crash fixtures. A migration that can't be reversed requires backup and explicit user consent with recovery instructions.
- Revoke compromised capability immediately in the broker; revocation can prevent future execution even if graph revision remains historically inspectable.
- Any generated capability found malicious is quarantined, disabled and retained only as minimal forensic metadata with privacy safeguards; never auto-repromote it.
- Rollback should be an ordinary user-accessible operation, not a manual database edit. Verify rollback with repeated queries, cross-process restart and interrupted promotion tests.

## Installed app upgrades (P6)

- Use staging and startup health checks. Verify app code/sidecar protocol compatibility before replacing a working package.
- Keep a rollback plan for Tauri and bundled Python versions, DB migrations and platform permission changes. Test full uninstall / reinstall / upgrade on real Windows/macOS/Linux install targets.
- Do not mix signed release identities with unsigned previews. Explicitly warn when a build isn't production signed/notarized.
- Publishing PyPI or desktop update feeds is a human-approved change; CI green is necessary but not sufficient to ship.
