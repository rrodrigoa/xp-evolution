# Phase 3 — evaluation-driven graph evolution and promotion

> **V2 delivery ordering:** This file describes the **end-state requirements** for Phase 3, not the work to attempt in one Codex turn. Implement incrementally using [`docs/delivery/VERTICAL_SLICES.md`](../delivery/VERTICAL_SLICES.md), [`SLICES.json`](../../SLICES.json) and [`NEXT_TASK.md`](../../NEXT_TASK.md). Preserve the previous working demo after every substep.


**Outcome:** XP Evolver compares a fixed baseline against synthesized graph variants in an experiment sandbox, maintains a lineage/archive and promotes only statistically and operationally justified improvements. It **does not** alter security kernel/evaluators.

## Work breakdown

1. **Experiment manifest**: immutable baseline graph, task family, capabilities, budget, dataset split, model IDs/versions, seeds, benchmark rubric, environment hashes and policy fingerprint.
2. **Mutation operators**: add/remove/rewire node, change strategy, split parallel/serial phase, insert verifier, change model policy, substitute approved skill and extracted subgraph; port and capability validation before expensive LLM calls.
3. **Initial search**: random+beam search with bounded population, candidate pool, novelty/diversity; must outperform/compare simple non-evolving graph. Add optional MCTS/AFlow-style search only when baseline evidence justifies complexity.
4. **Trace-informed proposals**: provide sanitized error categories, test failure summaries and approved trace slices as actionable side information; prohibit exposure to sealed holdout or trusted evaluator source.
5. **Archive**: lineage DAG including failures, novelty, metrics, cost, tasks, model, seed. No mutation overwrites. Pareto selection over accuracy, latency, monetary cost, budget, and regressions; unsafe candidates get hard reject independent of score.
6. **Evaluation pipeline**: static validator -> compile -> auth preflight -> isolated deterministic unit tests -> integration -> task-family validation -> sealed held-out replay -> security/adversarial -> resource/cost evaluation. Use paired trials (same tasks/seeds), uncertainty intervals and predeclared practical improvement threshold.
7. **Promotion**: trusted promotion service verifies suite manifests and policy hash, concurrency CAS, user approval for added capabilities, rollback snapshot. A single model's positive verdict cannot authorize promotion. Promote only from valid states; archive rejected candidates.
8. **Regression management**: protect known-success task families, prior skill users and vulnerability regressions; semver/migration if exposed schema changes. Gate benchmark artifact changes behind human review.
9. **Research ablations**: compare fixed, fixed+critic, reflective/no-topology, topology evolution without memory and full adaptive. Record added tokens/latency/cost, number of candidate trials, model mix and failure counts.
10. **UI/CLI**: `evolver experiments run`, `compare`, `list`, `promote --approve`, `rollback`, candidate DAG view and exact graph diff.

## Explicit promotion policy (proposed thresholds, not retrospective claims)

- Hard gates: **zero** known critical authorization bypass, no sandbox escape, no evaluator tampering, no secret disclosure, no uncontrolled cost; all mandatory tests green.
- Quality: benchmark has enough paired tasks to distinguish improvement; predeclare threshold such as candidate > baseline by ≥5 percentage points **with a lower confidence bound above 0** on primary success metric for promotion to default. If underpowered, label `INCONCLUSIVE` and preserve baseline; never pretend 3 cherry-picked cases establish generality.
- Secondary constraints: ≤20% p95 latency regression and ≤25% cost regression unless explicit user budget/goal weight justifies and is recorded. Safety veto independent of weights.
- **No auto-apply external writes** merely because a graph candidate scores higher; every consequential tool action still gated by broker.

## Test cases

Positive: beneficial extra verifier accepted; cheaper model candidate accepted if noninferior; candidate reuse across independent tasks; stale baseline CAS prevented; rollback restored; frozen run remains on old rev.

Negative: worse accuracy, unbounded cost, prompt injection, score hacking, test grader patch, holdout access, candidate changes auth, data leakage, corrupted archive, unstable model endpoint, trace truncation; all reject or inconclusive. Concurrency test two competing promote calls; exactly one wins.

## Gate P3 → P4

- [ ] ≥3 seeded repeat runs across a **documented sufficient held-out task set** and a baseline/ablations report; publish all attempts and confidence intervals, not winner only.
- [ ] Candidate archive/replay/diff/CAS/rollback exercised with fault injection and preserved manifests.
- [ ] A validated architecture change shows measurable benefit under pre-registered policy **or** no promotion occurs and evidence honestly records experiment inconclusive; implementation gate can pass without fabricated optimization success, but effectiveness claim cannot.
- [ ] Sealed test grader isolation and metric tamper tests green; permission kernel cannot change via candidate mutation.
- [ ] LV-11/12 real integration and full CI+critical coverage gates pass.
