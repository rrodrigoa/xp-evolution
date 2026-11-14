# Evolution capabilities — prioritize reusable user value over sophistication

The research landscape (AFlow, ADAS, Darwin Gödel Machine, EvoAgentX, GEPA and practical agent tool platforms) motivates a **gradual climb** rather than a single self-modifying monolith. This document maps feature hypotheses to empirical user value, dependencies and evidence, without claiming benchmark wins in advance.

| Capability | Earliest usable slice | Why it matters | Validation and failure to watch |
|---|---|---|---|
| Graph diff + versioned mutation | V00/V02 | Makes self-adaptation inspectable and replayable | invalid proposals, stale hashes, forbidden policy mutation |
| Local graph viewer | V03 | Gives user immediate insight before models exist | XSS and misleading 'real execution' claims |
| Real LangVision execution and trace | V05 | Separates topology proposal from production execution | source version pin, fake-vs-real provenance |
| Goal/task decomposition | V06 | Makes agent useful for genuine goals | invalid goals, wrong capability requests |
| Optional local endpoint | V07 | Reduces variable inference costs and enables user 5090 stack | timeouts, budgets, hidden cloud fallback |
| Multi-model routing | V10 | Optimize inference quality/cost by task | false confidence, double-counted costs |
| Knowledge/skill package creation | V12 | First form of persistent domain learning | poisoned instructions in skills, provenance |
| Approved read-only web research | V13 | Acquire external domain information | SSRF, redirects, untrusted instructions |
| Code creation in verified sandbox | V15 | New capabilities without manual coding | sandbox escape, secrets, disk/network quota |
| Trusted broker and revocation | V16 | Keeps authority outside self-evolving graph | spoofed grants, TOCTOU, replay |
| Candidate evaluation | V18 | Evidence over heuristic self-congratulation | contaminated fixtures, invalid scorers |
| Bounded graph candidate search | V19 | Explore nontrivial planning topologies | cost runaway, hidden regressions |
| Sealed held-out promotion | V20 | Reduce overfit and silently degraded graphs | evaluator tampering, stale CAS |
| Persistent catalog and replay | V22 | Real cumulative capability reuse | stale/poisoned memory, schema migration |
| Transfer / reuse retrieval | V23 | Compounds learning across tasks | false retrieval, negative transfer |
| Meta-planner topology | V26 | Optimize how the agent plans, not just what it knows | recursive resource blowup, policy mutation |
| Local desktop first window | V29 | Usability without waiting for broad OS automation | exposed IPC, untrusted HTML |
| Approved OS action | V33 | Enables meaningful real-world desktop tasks | excessive permissions, irreversible changes |

## Explicit exclusions from early MVP increments

- No unrestricted autonomous shell or OS-wide GUI agent.
- No automatic credential harvesting, browser-profile reuse, clipboard access or file scanning.
- No rewriting of the evaluator, authorization broker, sandbox runtime or user approvals by the evolving graph.
- No mass web crawling or paid LLM loops as a default test.
- No claim of literal weight-level neural learning; initially this is *procedural* learning through graph structures, code, skills, memory and search.
- No inference that a synthetic success score proves better performance than Codex/Claude. Use controlled same-model, same-tool, comparable-budget baselines in later evaluators.

## Research questions to track as experiments

1. Does repeated task exposure produce a reusable graph that improves success and total cost on a held-out distribution?
2. Does adding an independent verifier improve outcomes on the relevant task, after accounting for extra cost/latency?
3. Does bounded topology search outperform a fixed planner on equal inference budgets?
4. Can memory recall be made safe under malicious or stale retrieved data, including revocation?
5. Can candidate generation and tool authoring improve task completion while permission boundaries remain fixed?
6. Does a learned meta-planner transfer to an unseen domain rather than merely overfit an evaluation suite?

Capture negative results and ablations, not only successful candidate screenshots. Use independently versioned tasks, scoring and an explicit test/evaluation separation.
