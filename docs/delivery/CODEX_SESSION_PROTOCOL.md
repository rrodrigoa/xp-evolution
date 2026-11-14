# Codex low-credit, multi-day implementation protocol

## Purpose

Codex invocations are short and the user has a finite budget. Design the workflow so stopping after **any** successful slice is a good stopping point. Never treat a multi-day gap or context reset as permission to replan the whole product or throw away working code. Every session should spend its context on the **next executable delta** rather than restating all six phases.

## The single-turn algorithm

1. **Recover facts (quick):** `git status --short`, current branch/SHA, `NEXT_TASK.md`, `STATUS.md`, one relevant `Vxx` in `docs/delivery/VERTICAL_SLICES.md`; only consult required design/security/reference docs. Record uncommitted modifications and do not overwrite them.
2. **Prove baseline:** run previous user-demo command or exact reduced smoke. A failure becomes the first task; do not build on broken main.
3. **Pick one outcome:** a single CLI verb/UI screen/permission refusal/real integration demonstrable by a user. State in evidence the before/after behavior and a one-line acceptance check.
4. **Choose minimal vertical footprint:** data/contract -> implementation -> typed errors -> UI/CLI -> tests, in one coherent change. Avoid broad speculative abstractions. Prefer narrow adapters in XP Evolver and small upstream API PRs in LangVision.
5. **Do the work.** Add one success, one invalid-input, one regression, plus any relevant adversarial case. Run targeted tests between edits. Do not spend inference credits on live model calls when fixtures suffice.
6. **Verify cheaply:** smoke command, targeted tests, Ruff/type check on touched code as reasonable; run full local suite when practical or when finishing a slice. Full matrix on CI/phase gate. If unable to run a check, label it **NOT RUN** rather than green.
7. **Persist handoff:** update current slice evidence, ledger and next pointer; include exact reproduction and blockers. End with a short user-focused Try Now.
8. **Stop.** One turn, one increment by default. User requests `continue` to advance. Do not create an automation or imply work happens between turns.

## Definition of a usable increment

A slice is user-usable when (A) it has an explicit, accessible command or UI path, (B) the command is actually run or cleanly blocked by an external prerequisite, (C) one real input produces inspectable output, (D) errors are understandable, (E) the previous demo still works, (F) tests cover success and failure, and (G) evidence says exactly which engine/mode ran.

A slice is **not** complete simply because Python types compile, schemas exist, infrastructure was scaffolded, CI YAML was added, or Codex wrote a plan. If an infrastructure contract is necessary, ship a `doctor`, `validate`, `inspect`, `diff`, `test` or `simulate` interface with it so users can exercise the result.

## Turn-sizing and splitting rules

- Work on one public behavior. Prefer one core implementation area + its tests + minimal documentation. Avoid simultaneous frontend/backend/upstream refactors unless a tiny integration absolutely requires it.
- When more work is needed, split `Vxx` into **A interface + test, B implementation + CLI, C integration + failure cases, D UX/demo + evidence**. Each substep leaves a runnable previous baseline. `STATUS.md` must show `IN_PROGRESS Vxx.B` not `DONE Vxx`.
- If external prerequisites block an increment, record a specific blocker, implement a `doctor`/contract test that detects it, and make progress on a safe unrelated dependency. Never automatically loosen policy.
- Prefer deterministic offline unit fixtures and test models. Live model prompts, large web queries, end-to-end OS suites, and full CI matrix are **opt-in** and run when their feature requires it or phase/release gate demands it.
- Do not endlessly update docs without code. A pure investigation slice is acceptable only when it unblocks a named tested integration, gives an actual diagnostics command, and has immediate follow-on implementation.

## Multi-day restart and reliable state

On every restart, trust **checked-in artifacts and actual Git state**, not the last assistant message. Recommended ledger:

```text
CURRENT_SLICE=V07.B
LATEST_USABLE_SLICE=V06
LATEST_DEMO=python -m xp_libs_evolver plan "..." --dry-run
BLOCKER=local-model-endpoint-not-configured
FILES=src/... tests/... docs/...
VERIFIED=pytest tests/test_x.py -q [PASS], ruff [PASS], three-OS CI [NOT RUN]
NEXT=finish timeout and denial tests, run fake model demo, no live endpoint
```

Always include `git rev-parse HEAD` if in a Git repository. If no commit is possible/authorized, report actual working-tree diff instead. Do not auto-commit or tag when the user's environment forbids it.

Use `docs/evidence/slices/Vxx.md` with the template in `docs/delivery/EVIDENCE_TEMPLATE.md`. Keep a small `STATUS.md` summary, and update `NEXT_TASK.md` so the next prompt is unambiguous. `SLICES.json` is an ordered target roadmap, not proof of completion; status values must match evidence.

## Codex prompt to use every day

> Read `AGENTS.md`, `NEXT_TASK.md`, `STATUS.md` and the specific next vertical slice. Verify the last working demo. Implement one usable increment end-to-end with positive/negative tests and, when relevant, adversarial tests. Keep existing demos working. Do not spend paid API credits or perform broad repo refactors. Run targeted checks, update evidence and the next task pointer, and stop with an exact `TRY NOW` command.

## Before marking a full phase complete

Run Python tests+aggregate/critical coverage, lint/type checking, contract integration with real installed LangVision, dependency audit and package build. For P2+ run the relevant sandbox threat tests on actual platform providers; for P3+ run held-out evaluation/rollback; for P6 verify signed/distributed artifacts and installed E2E on all claimed platforms. Document missing external credentials and OS testing as **release blockers**, not passing indicators.
