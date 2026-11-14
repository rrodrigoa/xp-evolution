# Continuously usable UX journeys, not a Phase-6-only interface

## Journey J0: inspect a self-modifying graph today (V00–V03)

User runs `demo`, sees an initial graph, a candidate with a verifier inserted, and a synthetic score comparison. User inspects candidate JSON, intentionally attempts a forbidden permission mutation, and gets an explicit refusal. The workbench eventually renders those graph revisions in a read-only view. **Every interaction here is offline.**

## Journey J1: create and run a goal-specific LangVision graph (V05–V11)

User enters a small goal (e.g. compare several approved local documents), selects deterministic/local-model profile, reviews a proposed typed graph, approves requested capabilities, then sees LangVision node events and final output. On unsupported topology or missing model, user gets a diagnosis and retains ability to inspect the plan. The graph revision remains immutable while execution is in flight; cancellation is safe. Each of plan, run, trace, model selection is an independent usable slice.

## Journey J2: teach one new safe capability (V12–V17)

User requests an unfamiliar read-only operation; system reports missing capability, drafts a skill as **data**, retrieves approved references, generates a proposed node in quarantine, runs adversarial tests and only offers execution after sandbox and permission checks. User can read the source, reject it, approve exact scope or revoke. If isolation is unavailable, the safe outcome is a denial plus reusable skill **metadata**, not host code execution.

## Journey J3: measure evolution (V18–V21)

User chooses one task set and a baseline graph. System creates a few bounded variants, runs independent evaluations on the same fixture bundle, displays correctness/cost/latency, enforces sealed holdout, and offers to promote only an eligible candidate. Human can roll back. A no-improvement result is a successful evaluation feature, not a reason to fabricate an improvement.

## Journey J4: remember and transfer (V22–V25)

User restarts, asks a related question, and sees which approved graph/skill was reused with exact hash and provenance. Invalidated knowledge does not silently execute. The user can export, delete and inspect the history. Evaluation accounts for savings/quality and possible harm from stale memories.

## Journey J5: evolve the way the system plans (V26–V28)

User sees alternative planner topologies; optimization can modify model routing or verification strategies but **cannot** touch policy broker or held-out scorer. User can inspect meta-graph and understand why a candidate failed. Bounded budgets and manual promotion are always present.

## Journey J6: desktop progressively (V29–V35)

First build is a real desktop window that displays existing saved graph artifacts. Next, an authenticated Python sidecar and trace. Then interactive graph review, browser approval, and a small OS-specific example like editing an explicitly selected temporary text file. Preview installers are tested on actual OSes before production signing/release. Desktop can be useful **well before** broad native automation is complete.

## Core UX principle

The user can always open the newest stable journey even while Codex is halfway through the next one. Unfinished capabilities remain explicitly disabled or labeled as preview; previous working commands, files, and app views do not disappear during refactors.
