# Research: self-evolving agent systems and the competitive landscape

**Research snapshot:** 2026-11-11. Read original sources in [SOURCES.md](SOURCES.md); this is an engineering assessment, not independent replication of the papers. Paper benchmark numbers use the original authors' settings; **do not** compare them directly with vendor performance or promise equivalent results.

## 1. Taxonomy: what can actually evolve?

| Evolvable layer | Mechanism | Evidence or nearest prior art | MVP treatment |
|---|---|---|---|
| Prompt/instruction | GEPA, DSPy, TextGrad-like reflection and test feedback | GEPA, DSPy, EvoAgentX | P1 model router; P3 optimization |
| Node configuration | Change model, thresholds, budgets, skill references | Workflow search and evaluation | P1 mutable *candidate* graph |
| Topology | Add/remove/reconnect typed nodes, branches, subgraphs | AFlow (MCTS), ADAS, EvoAgentX | P1 compiler/validator, P3 search |
| Tools | Generate typed adapters wrapping trusted capabilities | DGM's improved coding-agent tools | P2 quarantined code + approvals |
| Skills | Generate skill folders, references, tests, provenance | Agent Skills standard; 2026 skill-evolution surveys | P2 + P4 reusable assets |
| Memory | Store experience, retrieved recipes, failures, skills | 2026 self-evolving agent surveys | P4 versioned/tainted memory |
| Model topology | Assign complementary models; choose verifier/diversity | Multi-agent framework patterns; research hypothesis | P1 router, P3 benchmark |
| Reasoning/coordination algorithm | Search over planners, critics, evaluators, meta-policies | ADAS, DGM, Agent0 | P5 *bounded* policy-compliant candidates |
| Model weights | Fine-tuning/RL on generated curricula | Agent0 research | **Out of MVP**; separate research, data and GPU budgets |
| Authorization/trust kernel | Never evolutionary | Security invariant, not an optimization target | Immutable policy and signed trusted updates only |

The system is a **self-evolving program/graph**, not a brain that continuously trains neural weights. 'Learns' = stores validated experiences, reusable skills and better execution architectures unless training is specifically implemented and evaluated.

## 2. Primary systems to study; key algorithms and tradeoffs

### AFlow — topology optimization through search (ICLR 2025)
- Code-represented agent workflows; tree-structured experience and Monte Carlo Tree Search over mutations.
- Reported average improvement of 5.7% over evaluated state-of-the-art baselines across six datasets; small model can outperform a larger model *on some tasks and conditions*, not generally.
- Adopt: typed mutation operators, tree/archive + incumbent comparison, execution feedback, budgeted selection.
- Avoid: unconstrained Python code as the primary graph IR; XP Evolver's authoritative representation is versioned LangVision JSON/YAML.
- Study: https://proceedings.iclr.cc/paper_files/paper/2025/hash/5492ecbce4439401798dcd2c90be94cd-Abstract-Conference.html

### ADAS / Meta Agent Search (2024)
- Meta-agent generates code for new agent designs; performance archives inform future searches; some transfer across tasks/models reported.
- Adopt: evolving planner structures, candidate diversity, population archives and meta-search; use only after robust evals and policy enforcement.
- Avoid: using unrestricted generated Python as the runtime architecture, or treating novelty as equivalent to quality.
- Study: https://arxiv.org/abs/2408.08435

### Darwin Gödel Machine (2025)
- Branching archive of agents that modify their own code; coding benchmarks select promising variants. Paper reports SWE-bench 20.0→50.0% and Polyglot 14.2→30.7% under research conditions.
- Adopt: immutable parent-child lineage, archive rather than single mutable 'best', deterministic reproduction, replay and isolated evaluation.
- Avoid: copying assumptions that a research sandbox fully protects users' laptops; threat model is broader for a desktop agent.
- Study: https://arxiv.org/abs/2505.22954 and https://github.com/kew-lab/darwin-godel-machine

### EvoAgentX (EMNLP Demo 2025)
- Five conceptual layers: components, agent, workflow, evolving, evaluation; integrates optimization algorithms including TextGrad, AFlow and MIPRO. Open-source workflow generation/evolution with benchmark evidence.
- Adopt: keep optimizer pluggable; compare algorithm family rather than lock onto MCTS; preserve evaluation layer independently.
- Avoid: taking framework benchmarks as a guarantee of generalized production performance; inspect maintenance, deps and licenses before copying.
- Study: https://aclanthology.org/2025.emnlp-demos.47/ and https://github.com/ANative-Lab/EvoAgentX

### GEPA / DSPy
- Reflective prompt/artifact optimization; uses evaluation trace and actionable side information (ASI) to improve proposed text/config/code. Pareto candidate frontier and merging described by open-source implementation.
- Adopt: evaluator returns structured failures, stack traces, cost, constraint violations; optimizer can mutate skills, plans and configuration using feedback, subject to whitelist.
- Avoid: allowing optimized text to rewrite permissions or evaluation scripts; split trusted evaluator from candidate artifacts.
- Study: https://github.com/gepa-ai/gepa and https://github.com/stanfordnlp/dspy

### Agent0 (2025) / experience-driven surveys (2025–2026)
- Curriculum agent and executor co-evolve with tool-assisted tasks; Agent0 reports gains on its evaluated reasoning benchmarks. This includes model training, unlike XP Evolver MVP architecture evolution.
- Adopt: curriculum generation and challenge escalation as optional **evaluation data generation**, always separate from sealed held-out tests.
- Avoid: conflating generated synthetic tasks with real-world transfer, or assuming retraining model weights is necessary.
- Study: https://arxiv.org/abs/2511.16043 and https://arxiv.org/abs/2608.03392

## 3. Nearby agent platforms — what NOT to recreate

| Platform | Real strengths | Proposed XP Evolver boundary |
|---|---|---|
| LangGraph | Typed graph/state workflows, persistence/checkpoints, interrupts, subgraphs, graph migration semantics | LangVision should abstract runtime and enforce immutable pins; don't reimplement a second graph engine |
| OpenHands SDK / Agent Canvas | Coding agent loop, tool dispatch, workspace isolation patterns, UI/server layering | Read for UX/event stream and sandbox patterns; XP's differentiator is validated graph evolution |
| Microsoft Agent Framework | Agent tools, MCP, typed graph workflows, cross-provider integrations, middleware | Compare interfaces; do not depend on archived AutoGen for a new product |
| OpenAI Agents SDK | Tool/handoff/approval/tracing patterns | Optional SDK comparison; not a required paid model backend |
| Microsoft UFO | Windows desktop OS integration via UI Automation / Win32 / COM | Study OS-specialized adapters and privilege concerns; don't promise native parity from browser automation |
| Playwright | Browser automation, reproducible browser tests | P2 verified browser adapter in isolated profile; never equate with native desktop automation |
| Agent Skills | Portable SKILL.md package format | P2 skill representation compatible with its standard, plus XP-specific signed manifest |
| OpenEvolve | Fitness-driven code optimization and reproducibility patterns | Research reference for candidate search; not a general-purpose execution kernel |

**Current nuance:** Microsoft's original `microsoft/autogen` GitHub repository says it is archived/no longer maintained and directs new projects toward Microsoft Agent Framework. Recheck when implementation begins. Source: https://github.com/microsoft/autogen

## 4. Competitive strategy and measurable differentiation

A new agent platform will not beat Codex/Claude simply by adding more nodes. It must demonstrate *persistent, transferable improvement* and safer evolution, holding the model and tools constant.

Run at least five baselines:
1. Fixed LangVision agent graph with the exact same foundation models/tools.
2. Fixed planner–executor–critic graph.
3. Self-reflection without graph mutation.
4. XP evolving graph but without skill memory (ablation).
5. XP evolving graph + persistent memory + capability generation.

Optional external comparators: OpenHands and model-specific coding agents, only when compatible with evaluation terms, comparable budgets and audit logs. Avoid comparison based on a single anecdotal task or different API spend.

Primary measurable hypotheses:
- H1: typed graph mutation improves held-out task success vs same-model fixed graph under equal token/time/tool budgets.
- H2: learned reusable skill/node reduces latency and cost on *new* tasks of a related family; no net regression or unsafe actions.
- H3: independent model verification improves factual correctness over single-model reasoning after accounting for cost.
- H4: a Pareto archive avoids quality collapse and allows efficient adaptation to varied tasks.
- H5: policy-enforced code generation can safely acquire new capabilities without opening host credentials or general write access.

Report failure as well as success. Statistical comparison: paired tasks and seeds, confidence intervals, minimum practical improvement, pre-registered primary metrics, sealed holdout not touched by the optimizer. Respect benchmark license/usage terms and never train on secret held-out tasks.

## 5. Recommended feature priorities

### Must-have for phases 1–3
- Goal decomposition, dynamic graph synthesis, typed mutation operations and compile-time validation.
- Model registry for OpenAI-compatible local endpoints and optional external providers; deterministic fake endpoint.
- Reusable node/skill registry with content hashes; least-privilege capability declarations.
- Source-aware browser research, explicit research tools, data provenance and citations.
- Sandbox-bound generated code: canary, timeout, network/file restrictions, approval before use.
- Immutable graph/run revisions; diff/rollback and trace replay.
- Cost-aware evaluation, smoke tests, held-out tests, negative/abuse gates and promotion decisions.
- User visibility: propose/approve/deny/diff of new capabilities and consequential actions.

### Must-have for phases 4–6
- Reuse/memory with provenance, trust level, expiration and deletion; skill deduplication.
- Bounded meta-search over planning strategy; measure actual incremental benefit.
- Cross-platform desktop shell, browser & native adapters with restricted permissions.
- Offline mode, workspace scoping, user-initiated updates, telemetry opt-in, support/export diagnostics.
- Reproducible packaging and signed/notarized desktop builds; Python library published through OIDC.

### Nice-to-have after MVP (explicitly do NOT block P6)
- Model fine-tuning/RL, multimodal vision and voice, distributed/cloud agents, mobile clients, automatic purchases, marketplace for skills, peer-to-peer agent sharing, unrestricted full-desktop operation, enterprise multi-tenancy and hosted vector search. All have major privacy/safety/operational surface.

## 6. Critical design decision

Start with **constrained, typed search** over LangVision graphs + reusable skills. A candidate's graph changes cannot expand trusted permissions. Generated code is inert until sandboxed, independently tested and approved. Search itself is bounded by time, compute, depth and budget. Hardest problem is not code generation; it is obtaining a trustworthy measurement of improvement and enforcing boundaries that remain valid when code evolves.

## 7. Explicit limitations / knowledge gaps

- Paper results are not independent reproduced measurements by this project.
- Cross-platform OS-native automation APIs, permissions and Linux display-server coverage differ; Phase 6 includes a documented support matrix and safe fallback.
- No single sandbox technology suffices for all OS configurations; test real containment and disable capability where absent.
- Skill quality and model-based judges are subject to reward hacking and correlated errors; held-out deterministic or human-labeled evidence must have priority.
- Tool registries and remote MCP servers can change behavior after approval; attest/pin tool definitions, reauthorize changes.
- `xp-libs-langvision` local implementation is not yet audited by Codex. The user-visible remote repository snapshot is not evidence of the local checkout's completeness.
