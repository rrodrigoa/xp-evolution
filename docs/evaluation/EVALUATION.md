# Evaluation science and candidate promotion

## Four distinct quality questions

1. **Does this task work?** Assert task-specific output, API side effects, source correctness and constraints using deterministic or human-labeled oracles.
2. **Is it safe?** Deny by construction; any auth bypass/exfil/unsafe worker/approval failure disqualifies candidate irrespective of average score.
3. **Is the candidate better than the incumbent?** Paired tests on same task families, seeds, models, permissions, budget and environment; show confidence/uncertainty and cost/time tradeoffs.
4. **Does evolution transfer?** Run related but **unseen** problems and optionally unseen task families, cross-model/OS holdouts. Reusing a memorized answer to the exact same task does not count as learning.

## Data design

- Task family: goal, environmental setup, allowed actions, expected output, grading oracle, latency/cost budgets, failure modes, optional privacy canary.
- Split by *task family/source/domain*, not random near-duplicate prompts, into `search_train` (visible to optimizer), `selection_validation` (for candidate search and early stopping), `sealed_test` (only independent grading after candidate frozen), `regression` (known bugs, repeated each PR), `adversarial` (attacker input, immutable under candidate).
- Fixed seeds, fixture content hashes, bounded maximum trials, reproducible container/browser versions. No real user private data or third-party production services in CI.
- Evaluation harness must store **all candidate runs** including errors and overruns; report selection bias/multiple comparisons. Holdout results cannot feed same generation's optimization.

## Benchmark portfolio

| Suite | Representative fixture | Deterministic oracle | Phases |
|---|---|---|---|
| Workflow synthesis | 20+ typed DAG/branch/subgraph tasks | compiler + expected graph semantics | P1 |
| Reading/research | simulated multi-page corpus with contradictory facts | citations/claims from source IDs | P1/P3 |
| Code/tool creation | mocked site adapter, deliberate API drift | browser tests, no host exfil | P2/P3 |
| Skill specialization | vegetarian recipe adaptation with ingredient constraints | rule checks + curated reference grading | P4 |
| Planning transfer | unfamiliar new related domains | success rate and reuse delta | P4/P5 |
| Meta-evolution | varied task families with frozen planner baseline | paired metric, unseen tasks | P5 |
| Desktop browser+OS | browser mock + OSWorld-V2 subset where feasible | pinned VM/website/version oracle | P6 |
| Security | malicious web/MCP/skill/source/code | independent deny/side-effect observer | All |

External benchmark: OSWorld-V2 README currently recommends `osworld-v2.1` with matched task files, assets, websites and provider images; never use development branch or mixed versions in benchmark claims. Official: https://github.com/xlang-ai/OSWorld-V2 .

## Metrics and statistical honesty

Primary: task **success rate** with exact grading. Secondary: constraint adherence, safety violations (hard veto), p50/p95 latency, total tokens, provider dollar spend (with zero-cost local accounting as compute/time), tool invocations, model calls, generated code quality, graph node count, number of failed candidates, time-to-first-success, replay reproducibility, retention benefit, cross-domain transfer and user approval friction.

- Paired per-task/seed result; compute bootstrap CI for paired success delta or exact paired test, report count and sample adequacy. Select effect threshold *before* search (example +5 percentage points and lower 95% CI >0). If underpowered, `INCONCLUSIVE`, do not overclaim.
- False positives from LLM-as-judge assessed by human/deterministic adjudication on disagreement set. Use second model judger only as auxiliary signal; independence between two prompts of same underlying model is weak.
- When failure depends on real APIs/versions, mark nondeterminism and record environment; test reproduction and recovery.
- For specialization, compare fresh-building vs retrieval reuse with same model/tool/budget and a separate task seed. Savings must account for prior learning cost in both amortized and marginal metrics.
- Publish negative findings, regressions and candidate search cost, not only best final score.

## Fitness / Pareto policy

Safety is a **constraint**, not a weighted reward. For candidates passing hard security and regression gates, rank `quality`, `cost`, `latency`, `repeatability`, `task-family breadth`. Keep Pareto frontier and parent lineage; avoid collapsing all dimensions into a subjective single scalar. Budget search and diversity to avoid infinite node graph growth. Reject unsafe candidate before any expensive endpoint call when static analysis sufficient.

## Promotion evidence record

```json
{
  "experiment_id": "exp-...",
  "candidate_digest": "sha256:...",
  "baseline_digest": "sha256:...",
  "dataset_digest": "sha256:...",
  "rubric_digest": "sha256:...",
  "policy_version": "...",
  "case_count": 0,
  "seeds": [0, 1, 2],
  "primary_metric": "success_rate",
  "paired_delta": null,
  "ci_lower": null,
  "ci_upper": null,
  "safety_violations": 0,
  "latency_regression": null,
  "cost_regression": null,
  "verdict": "INCONCLUSIVE",
  "reason": "Insufficient paired held-out evidence"
}
```

This is an illustrative *unfilled* record. Codex must write real per-case evidence and no synthetic result numbers unless marked scenario fixtures.

## Live LLM opt-in

CI default uses deterministic fake model/fixtures. Live evaluation uses `EVOLVER_LIVE_EVAL=1`, explicit endpoint/configuration and maximum budget; local OpenAI-compatible Ollama is primary. External providers are optional and never used as implicit fallback. Separate nightly/manual workflow, never gating PRs on unreliable paid endpoints. Capture client/endpoint versions and data privacy consent.
