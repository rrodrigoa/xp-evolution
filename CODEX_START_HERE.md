# CODEX START HERE — XP Evolver V2 (one usable increment per session)

You are acting as a distinguished engineer and implementation owner. **Implement code and produce a demo; do not return another architecture essay.** The mission is to create a self-evolving agent on LangVision in **small, continuously usable vertical slices**, never in one long invisible construction phase. Preserve the full Phase 0–6 architecture, security model and release gates.

## FIRST SESSION: highest priority

1. Read **only** `AGENTS.md`, `NEXT_TASK.md`, `STATUS.md`, `docs/delivery/CODEX_SESSION_PROTOCOL.md`, and the relevant `Vxx` section of `docs/delivery/VERTICAL_SLICES.md`. Consult other documents *on demand*, not all 200KB of research at every turn.
2. Run baseline without paid models or LangVision: `python -m pip install -e '.[dev]'`; `python -m xp_libs_evolver demo --out .evolver-demo/first`; `python -m pytest -q`. The included V00 synthetic offline workbench is deliberately small and **already usable**. If blocked by dependencies, use `PYTHONPATH=src python -m xp_libs_evolver demo` first and record why other checks are unavailable.
3. Implement **exactly one** next small user-visible capability from `NEXT_TASK.md` / `SLICES.json` (normally V01 or V02), with positive/negative tests and a copy/paste demo command. If a slice is too large for the turn, implement **one stable substep** and leave the previous usable demo intact.
4. Run **the minimal relevant tests** plus a smoke command. Do not run an expensive live endpoint or broad multi-OS build on every session. Record precisely what ran and what didn't.
5. Update `STATUS.md`, `NEXT_TASK.md` and `docs/evidence/slices/Vxx.md` with evidence: commit/status, commands, test results, demo instructions, known limitations, next task. End the response with short **TRY NOW**, **CHANGED**, **VERIFIED**, **NEXT** sections.
6. Stop. Do **not** begin another slice or claim Phase 6 delivered. On the next Codex invocation, resume from the ledger. User can explicitly authorize continuing several slices.

## Following sessions

User says: `Read NEXT_TASK.md, STATUS.md and AGENTS.md. Complete only the next unfinished vertical slice (or one safe substep), prove that I can run it, update evidence and stop.`

The next session must use actual Git state and preserve all local edits. Always move the product one usable notch forward; prioritize a tiny working CLI or visual demonstration over a broad incomplete infrastructure layer.

## What 'vertical slice' means

Each slice covers end-to-end: task input -> smallest implementation -> typed contract -> user-facing command/UI -> deterministic positive/negative tests -> evidence -> documentation. The prior slice must still work. Never spend a session only implementing invisible scaffolding unless a named blocker requires it; in that case pair it with a visible diagnostic/doctor command or runnable contract smoke.

## LangVision strategy: progressive not blocking

- V00–V03 function without LangVision as **offline contract/workbench**. They **do not** claim model reasoning, graph execution, or autonomous learning.
- V04 audits the real local LangVision source and records its commit, existing APIs and missing minimal contracts. V05 brings up the **first real LangVision run**, implementing only its immediately required missing API upstream, with tests and Chronusphaera compatibility.
- Future slices add missing upstream contracts only when needed. Do not write a parallel runtime or paste a full LangVision implementation into Evolver. Adapter fakes exist only for deterministic tests and explicitly labeled demos.
- If LangVision is absent or broken, keep the offline workbench usable, mark the real integration **BLOCKED**, produce an actionable upstream test/patch, and do not lie about running against LangVision.

## Scope / cost constraints

- Default one `Vxx` objective per Codex turn, target small diffs with 1–3 cohesive behavior changes. Split anything too large to finish safely. No paid/cloud model calls, browser crawls or live benchmarking in default developer workflow.
- Use deterministic fake model/tool implementations, small fixture suites, targeted pytest while editing. Full matrix, dependency audit, packaging and branch coverage on PR/release or before declaring a phase complete. Security tests accompany their own changes immediately.
- User approval is required for spending, network egress, host automation, filesystem access outside chosen workspace, release publishing, enabling privileged sandbox, model downloads, signing and credential configuration.
- Never weaken the immutable policy/authorization kernel, execute generated code on host, or bypass sandbox just to make a demo pass.

## Sources of truth (in priority order)

1. Security: `docs/security/THREAT_MODEL.md` and `AGENTS.md`.
2. Actual repository implementation and real LangVision API/commit.
3. `SLICES.json` (work order and targets) + `NEXT_TASK.md` (one current task).
4. `docs/delivery/VERTICAL_SLICES.md` (per-slice demos/acceptance) and `docs/delivery/CODEX_SESSION_PROTOCOL.md`.
5. `docs/langvision/REQUIREMENTS.md` and `docs/phases/PHASE_0.md` ... `PHASE_6.md` (final architecture and release criteria).
6. Original research, advanced benchmark plans, release handbook and backlog as references.

If a source conflicts with current code, write a minimal ADR explaining it; do not silently mark missing features as passing. Build on the current working increment, not on speculative future code.

## Completion definition

The project is **not** complete until Phase 6 release gates, security and evaluation evidence are genuinely met on supported OSes. Individual slices are complete only when their demo and tests have actually run, with output stored in evidence. A passing synthetic demo is a completed **offline POC** only.
