# Phase 1 — adaptive task-driven graph construction

> **V2 delivery ordering:** This file describes the **end-state requirements** for Phase 1, not the work to attempt in one Codex turn. Implement incrementally using [`docs/delivery/VERTICAL_SLICES.md`](../delivery/VERTICAL_SLICES.md), [`SLICES.json`](../../SLICES.json) and [`NEXT_TASK.md`](../../NEXT_TASK.md). Preserve the previous working demo after every substep.


**Outcome:** XP Evolver translates a goal into a **valid bounded LangVision graph** using only registered, trusted nodes and then executes/persists it. The graph may adapt topology between tasks, but no self-authored executable nodes yet.

## Work breakdown

1. **Goal API**: typed user goal, workspace/reference data, desired outputs, accepted uncertainty, time/token/cost ceilings, permission scope, deterministic scenario ID. Decompose into subtasks and preconditions; allow human corrections.
2. **Capability catalog**: discover verified built-in nodes, MCP metadata hashes, Agent Skills, models and supported tool scopes. Separate `capability_request` from actual broker grant.
3. **Planner strategy interface**: implement a deterministic rules/template baseline and model-backed planner via typed structured output. Profile tasks (research, synthesis, coding, inspection, desktop) with functional requirements and nonfunctional budgets.
4. **Graph builder**: permit add/remove/rewire/branch/join/subgraph, typed ports, state transitions, explicit bounded retries and node limits. Introduce a declarative patch format and conflict detection. Preserve LangVision canonical format.
5. **Compiler preflight**: schema, reachable nodes, deterministic registration, port compatibility, permissions, bounded cycles, provenance of all referenced skill/tool implementations. Clear errors; never try to 'repair' a policy denial by broadening grants.
6. **Execution**: LangVision owns state and execution; XP router supplies model endpoints and authorized tool invocation hooks. Add plan-only/dry-run mode; run pins graph/skill/tool/model policy versions and has stop/cancel/resume.
7. **Multi-model routing**: local OpenAI-compatible endpoint (Ollama) with fake test implementation, provider timeout/rate limit, token/cost accounting, optional verifier model, routing not hardcoded to roles. Record model ID/version/fingerprint where exposed.
8. **Observability**: OpenTelemetry-compatible spans and locally queryable event timeline; redact prompts/user data by default. Correlate goal→graph→node→tool→model→result with trace and artifact hashes.
9. **UI/CLI**: `evolver plan` and `evolver run --dry-run`, graph diff/display optional in LangVision editor; deterministic scenario fixture.

## Vertical slice

`Research and summarize a permitted local document` -> profile -> dynamically add extraction + verify nodes -> compile -> run through LangVision -> record trace/checkpoint -> present result with source evidence. Then branch a graph for a second task requiring an additional verification node. No generated-code execution.

## Required positive / negative / abuse tests

- Positive: empty goal handled with structured error; simple sequential graph; branching/join; dynamic rerouting using evaluation signals; two models selected by capabilities; deterministic fake replies; cancel/resume; freeze old revision.
- Negative: no model available, timeout/429, JSON parsing error, node missing, duplicate ID, edge/port mismatch, unbounded loop, budget exhaustion, stale graph CAS; no silent fallback to paid model.
- Security: injection payload inside document tries to set `policy.grants` or call hidden tool; unauthorized tool call is denied by broker regardless of model response; graph YAML cannot create an auth context; no trust transfer from retrieved text.
- Fault: kill during checkpoint, repeat resume, branch race, model retry and idempotency.

## Gate P1 → P2

- [ ] Task-dependent graph construction verified in ≥20 deterministic task fixtures with ≥95% valid graph compilation across supported predefined tasks (design target; measure actual).
- [ ] All graph validators, auth preflight and state transition branches covered; Python branch coverage targets pass.
- [ ] LangVision LV-01..07/17 integrated via real SDK; 3 examples save/resume/replay with pinned revisions.
- [ ] No generated code executed, no unauthorized access, all unit/negative/penetration tests green.
- [ ] Models can run entirely fake/offline in CI, optionally Ollama with operator opt-in; routing and spend explicit.
- [ ] Documentation/benchmark metrics/trace evidence committed and reviewed.
