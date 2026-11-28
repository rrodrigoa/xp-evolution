# Deterministic engineering and controlled harness evolution

This is the second cumulative implementation candidate for xp-evolution. It is not a completed release. See the external `XP_EVOLUTION_CODEX_HANDOFF_V2.md` for the full operator/Codex directive and `standalone/server/harnessAcceptance.todo.test.js` for the executable acceptance backlog.

## Design principle

Adapted from Lauren Tan's AI Engineer CODE 2026 presentation, [All Code Is Slop (Except Mine)](https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine) ([video](https://www.youtube.com/watch?v=O_zcc6Xl12g)): prefer architecture and executable constraints over instructions that need model judgment. The model is a proposer; acceptance is determined by trusted code and observed behavior. Each recurring mistake should produce an architecture/contract/lint/test/runtime/formal check where practical. Do not equate more prompt instructions or model assertions with a verified correction.

## Inner loop (task implementation)

1. Resolve task intent; ask for ambiguous choices, keep planning read-only. Pin requirements and independent verification plan before execution.
2. Produce a bounded implementation/change plan. Use exact capability schemas, scoped grants, immutable approved actions and individual receipts.
3. Execute a small implementation slice; snapshot its exact workspace contents. Run required dependency-ordered architecture, type, lint, contract, unit, integration, runtime, adversarial and applicable formal checks with trusted verifier adapters.
4. If a required check fails or is inconclusive, record actual evidence and take a bounded repair transition. A repeated identical repair cannot reset budgets. After each edit, invalidate the old verification and recheck the new digest.
5. Publish successful completion only when every required check on the current snapshot passes, including nonzero assertions. Preserve failed and successful receipts. Model claims and generic successful commands are not independent evidence.

## Outer loop (harness learning)

An opt-in failure observer captures real execution metadata; one bounded tool-free local-model diagnosis compares plausible causes and cites observed evidence. Allowed candidate edits are exact prompt edits, graph-local skill body revisions and a narrow tool-free reviewer insertion on a native reasoning success edge. Existing destination, tool scopes, model profiles and approvals remain unchanged. Candidate definitions are stored separately and shown in Graph Lab; no activation API is provided. Built-in tool skill revisions are independently reviewable and pinned at new execution start; automated built-in revision staging still needs its own protected integration. A model's proposed deterministic check is a hypothesis, not a protected check.

Use the same protected check to reproduce a baseline defect and verify its candidate correction (`correctionClosure.js`). Pair baseline/candidate runs with identical immutable model and environment hashes, exact case/repetition IDs, required negative controls and independent review. The included comparison is descriptive; a protected statistical gate is still required. Only an external policy controller can promote. Candidate permissions must not include evaluator or policy paths, credentials, or active graph pointers.

## Implemented code contracts and limitations

- `deterministicHarness.js`: canonical digest, requirement coverage, DAG validation, trusted verifier receipts, dependency blocking, timeout, completion eligibility and absolute retry accounting.
- `engineeringGraphController.js`: executable reference implementation of the inner graph loop; host callbacks provide real implementation, isolated snapshot, checks, and repair. It is not yet the default LangGraph workflow.
- `protectedCompletionGate.js`: optional host-only final-publication gate. Hook exists in primitive adapter; no trusted production plan/runner is installed by default. Do not mistake presence of hook for active enforcement.
- `harnessLearner.js`, `harnessFailureObserver.js`, `harnessRuntimeIntegration.js`, `harnessCandidateStore.js`: diagnosis and staging; live Inkling and real application integration unverified. Current Graph Lab legacy candidate service remains separate; consolidate behind existing registry before promotion.
- `harnessEvolutionPolicy.js`, `harnessPhaseStore.js`: paired gate/phase persistence reference implementation; not an autonomous production controller. Phase transition persistence tested locally; no authority is exposed through tools or new activation routes.
- `correctionClosure.js`: fail-then-pass negative-control check, rejects unmeasured fixes. Use trusted evidence only.
- `HarnessPromotion.tla` and `.cfg`: bounded model of verification, review, promotion and rollback. TLC execution pending; it is not a formal proof of JavaScript, security, or isolation.

Run focused tests and the strict acceptance runner. `test.todo` items are NOT accepted; the strict runner intentionally exits nonzero until each named case has a real passing assertion. Never delete tests just to obtain a passing status.
