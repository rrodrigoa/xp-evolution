# Interfaces, graph IR, mutation, artifacts and API contracts

**Authority:** LangVision owns the canonical graph IR and compiler. Schemas included in `contracts/schemas/` are ***XP Evolver negotiation proposals*** until Codex reconciles them with the actual installed LangVision version and records an ADR. Never silently replace LangVision's existing public schema.

## 1. Graph v1 — illustrative logical document

```yaml
schema_version: "evolver.graph.v1"
id: research-agent
metadata:
  family: research
  description: Evidence-led research workflow
nodes:
  - id: goal
    kind: goal
    input_ports: [request]
    output_ports: [task]
  - id: research
    kind: agent
    input_ports: [task]
    output_ports: [evidence]
    skill_ref: sha256:SKILL_HASH
    model_profile: researcher
    capability_requests: [browser.read]
  - id: verify
    kind: agent
    input_ports: [evidence]
    output_ports: [verified]
    model_profile: verifier
edges:
  - {from_node: goal, from_port: task, to_node: research, to_port: task}
  - {from_node: research, from_port: evidence, to_node: verify, to_port: evidence}
entry: goal
budgets: {max_steps: 30, max_tokens: 12000, max_seconds: 300, max_cost_usd: 1.00}
```

`capability_requests` are requests, not grants; compiler may reject unavailable capabilities but is **not** the OS authorization boundary. Inputs and outputs must be typed or schema-referenced in real LangVision IR, with stronger types than the illustrative ports above.

## 2. Typed mutation operators

Allowed default proposal operations:
- `add_node(node, expected_graph_digest)`
- `remove_node(node_id, require_no_active_refs=true)`
- `connect(edge, expected_port_types)`
- `disconnect(edge_id | edge_tuple)`
- `replace_node_config(node_id, allowed_keys)`
- `replace_model_profile(node_id, profile_ref)`
- `replace_skill_ref(node_id, content_hash)`
- `extract_subgraph(selected_node_ids, new_subgraph_ref)`
- `inline_subgraph(subgraph_ref)` only if permissions unchanged

Banned: `grant_permission`, `remove_approval`, `update_policy_kernel`, `replace_evaluator`, `rewrite_sealed_holdout`, `replace_trusted_tool_dispatch`, `install_unsigned_dependency` or arbitrary untyped Python graph rewriting.

Mutation application must be atomic: compare `base_digest`, validate all operations, run static checks and write *new* digest; never mutate base. Unknown op => reject. Graphs with cycles must have an explicit bounded loop operator; otherwise reject; prohibit recursion by default. Reject unreachable nodes except explicitly marked metadata/disabled components. Reject dangling edges, missing nodes/ports, type mismatch, incompatible state schema, unknown capability identifiers and node codes without registered hash.

## 3. Recommended Python adapter protocols (signatures to reconcile in P0)

```python
class LangVisionAdapter(Protocol):
    async def inspect_capabilities(self) -> RuntimeCapabilities: ...
    async def validate_graph(self, graph: GraphDocument) -> ValidationReport: ...
    async def compile_graph(self, graph: GraphDocument) -> CompiledGraphRef: ...
    async def put_graph_revision(
        self, graph: GraphDocument, *, parent: str | None
    ) -> GraphRevision: ...
    async def get_graph_revision(self, revision: str) -> GraphDocument: ...
    async def diff_revisions(self, base: str, candidate: str) -> GraphDiff: ...
    async def run(self, revision: str, request: RunRequest, *, auth: AuthContext) -> RunRef: ...
    async def resume(self, run_id: str, input: dict, *, auth: AuthContext) -> RunRef: ...
    async def cancel(self, run_id: str, *, auth: AuthContext) -> None: ...
    async def events(self, run_id: str) -> AsyncIterator[RunEvent]: ...
    async def checkpoints(self, run_id: str) -> list[CheckpointRef]: ...
    async def compare_and_swap_active(self, graph_id: str, expected: str, new: str) -> bool: ...
```

These are contract sketches, not implemented imports. Translate to actual LangVision APIs via adapter; make contract tests runnable against fake, local and separately installed/package versions. `AuthContext` must come from trusted broker, never graph-provided data.

## 4. Evaluation and candidate contracts

Candidate record must include:

```json
{
  "candidate_id": "sha256:<canonical digest>",
  "schema_version": "evolver.candidate.v1",
  "parent_graph_revision": "sha256:<parent>",
  "proposed_graph_revision": "sha256:<candidate>",
  "mutation_ops": [],
  "skill_digests": [],
  "node_binary_digests": [],
  "model_policy_digest": "sha256:<model-policy>",
  "reason": "trace-grounded diagnosis with references",
  "proposer_run_id": "run-...",
  "status": "PROPOSED"
}
```

Transitions: `PROPOSED -> STATIC_VALIDATED -> SANDBOX_TESTED -> EVALUATED -> (PROMOTED | REJECTED | ARCHIVED)`; allow `BLOCKED`, `EXPIRED`, `REVOKED` terminals. Only trust kernel can promote/authorize. Promotion requires immutable evaluation-manifest hash, legal transition and CAS. `ARCHIVED` does not imply safe-to-use.

Evaluator API:
- `prepare_case(case_id, fixture_hash, split, version)` -> immutable fixture in isolated runner.
- `run_candidate(candidate_digest, case_id, seed, budget)` -> trace and result references.
- `grade(run_ref, rubric_version)` -> deterministic pass/fail + privacy/security violations + optional judge scores.
- `compare(candidate, baseline, paired_case_ids, seeds)` -> per-case deltas, confidence intervals, cost/latency/safety.
- `recommend_promotion` returns evidence and reason, **not a grant**.

Optimizer cannot access sealed test data or rubric internals during proposal search. Add cross-domain validation for reusable skills.

## 5. Typed error catalog (`docs/architecture/ERRORS.md`)

Use stable machine-readable code and sanitized message + incident ID; errors never leak credentials or sensitive paths. Recoverability explicitly labeled. Each code has positive and negative tests.

## 6. IPC protocol and compatibility

- JSON-RPC or versioned typed IPC transport with `protocol_version`, `request_id`, `session_id`, nonce, trace_id and envelope size limits. Favor Rust↔sidecar integration through Tauri IPC, not unsecured loopback.
- Commands: `runtime.capabilities`, `goal.submit`, `runs.get`, `runs.cancel`, `runs.subscribe`, `graphs.get`, `graphs.diff`, `candidates.list`, `candidates.test`, `candidates.promote`, `skills.list`, `permissions.request`, `permissions.approve`, `settings.modelProfiles`, `diagnostics.export`.
- Streaming events: `run.started`, `node.started`, `model.called`, `tool.requested`, `approval.pending`, `node.completed`, `checkpoint`, `candidate.created`, `evaluation.updated`, `candidate.promoted`, `run.finished`, `run.failed`.
- No IPC command can accept raw Python source and evaluate it in trusted host. No `shell.execute` generic privileged command.
- All input objects validated with size/type/rate limits; outputs redacted and structured.

## 7. Artifact manifests

Each run/experiment manifest must record: versioned graph digest, node/skill hashes, tool descriptions/schemas hash, model route including model ID/temperature/endpoint class, evaluator/rubric hash, seed, task family, dataset manifest, environment/sandbox image digest, policy version, user approvals by action digest, resource quotas, used tokens/cost/latency, source references, time, parent lineage and output hash. Never silently use latest artifact version.

## 8. Dependency/version policy

LangVision and XP Evolver may evolve independently through semver; pin min/max supported versions, handshake capabilities and contract tests. Missing required API -> explicit `LANGVISION_CAPABILITY_UNAVAILABLE` with upgrade instructions. No monkey patches into LangVision internals; propose upstream changes. Language models are external services and their behavior/version should be recorded, not treated as deterministic dependencies.
