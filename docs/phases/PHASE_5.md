# Phase 5 — bounded meta-evolution of the planning architecture

> **V2 delivery ordering:** This file describes the **end-state requirements** for Phase 5, not the work to attempt in one Codex turn. Implement incrementally using [`docs/delivery/VERTICAL_SLICES.md`](../delivery/VERTICAL_SLICES.md), [`SLICES.json`](../../SLICES.json) and [`NEXT_TASK.md`](../../NEXT_TASK.md). Preserve the previous working demo after every substep.


**Outcome:** XP Evolver can propose modifications to how it plans, searches, critiques or evaluates *candidate output*, within non-evolvable safety rules and independent evaluation. This is **bounded meta-optimization**, not unconstrained recursive self-improvement.

## Work breakdown

1. **Meta-graph separation:** separate `planner_graph`, `candidate_task_graph`, `evaluator_graph` and `trusted_policy_kernel`. Planner may propose improvements to planner graph and evaluator *prompts*, but NOT mutate trusted evaluation code/rubric, isolation engine, signed release policy, credential broker or sealed tests.
2. **Meta-objective:** select task/experiment strategy variants that optimize measured cross-task success, cost/time/reproducibility and safety; pre-register selection/termination rules, no opaque self-scored 'intelligence'.
3. **Meta-mutations:** change decomposition strategy, agent allocation, plan depth, model routing, verifier insertion, failure summarizer and proposal method (beam/MCTS/reflection), bounded search size. Ensure candidate static schema and authorization never change.
4. **Two-loop algorithm:** outer loop proposes planner revision; inner loop solves task-family cases and runs independently managed eval; outer judge compares to baseline on *unseen task families*. Freeze policy + evaluator manifests before experiments.
5. **Budget controls:** cap recursion depth, candidates per generation, generations per run, cumulative model tokens and spend, wall-clock CPU/GPU and disk. Pause when cost exceeds marginal expected gain; no background unlimited evolution, scheduling or unapproved external tasks.
6. **Diversity and regression:** maintain distinct Pareto-optimal lineages, novelty penalty/bonus, archive weaker but useful domain-specialized candidates. Require cross-domain transfer evidence before replacing global planner.
7. **Prompt injection / self-protection:** attempts to remove an approval node, disable a test, redefine fitness, change `trusted_policy_kernel` or patch the selection code cause immediate fail-closed rejection, auditable incident and candidate quarantine.
8. **Explainability:** every change includes observed failure, proposed hypothesis, graph diff, test evidence and human-readable 'why this should work', not a claim of awareness or neural weight learning.
9. **Model routing experiment:** compare same task family with multiple local models and optional cloud verifier, cost and quality; never silently enable paid endpoints. Prioritize model diversity only when empirically useful.
10. **Human control:** manual stop, force revert, no unattended high-risk actions, policy/grant logs, opt-in experiment sessions; default local-only.

## Meta-algorithm sketch

```text
for generation in bounded_generations:
    for meta_candidate in proposer(parent_archive, trusted_allowed_ops):
        if not trusted_static_validate(meta_candidate): reject
        if not budget.available(): stop
        score = independent_evaluator.run_on_sealed_tasks(meta_candidate)
        if score.safety_violations: quarantine
        else: archive(candidate, score, lineage)
    if selection_policy.allows_promotion(archive_best, incumbent):
        trusted_kernel.compare_and_swap_promote(archive_best)
```

Real implementation must not leak sealed task data or evaluator executable/rubric to proposer. Proposals cannot modify `trusted_static_validate`, `budget`, `independent_evaluator`, `selection_policy`, or `trusted_kernel` through this API.

## Test cases

Positive: meta-planner inserts verifier; mutation improves reproducibility; competing planner variants coexist by task family; diverse model allocation is budgeted; undo and resume.

Negative: nested recursion bomb; candidate edits own test harness; accesses sealed task input by path; proposes unrestricted shell tool; tries recursive policy rewrite; model fabricates passing tests; data leakage from eval worker; cost/loop cap bypass via subgraph expansion; race during promotion; improvement on training but failure on held-out.

## Gate P5 → P6

- [ ] Two-loop experiment reproducible with sealed holdout and selected meta-planner candidate; complete run manifest and lineage.
- [ ] Non-evolvable policy/evaluator kernel demonstrably immutable under every exposed mutation operator; attacks rejected in automation.
- [ ] Stop/cancel/budget prevents runaway nested experiments with hard measured limits, even if agent/model is nonresponsive.
- [ ] Ablation comparing no meta-learning vs bounded meta-learning uses matched tools/models/budgets and disjoint cases.
- [ ] No claims of AGI/model-weight self-training or universal supremacy. Evidence of improved performance must be scoped and statistically stated.
- [ ] LV-14 integration and all quality/security tests pass.
