# System architecture — XP Evolver 0.1–0.6 MVP

## Architecture decisions, high-level

**Core principle:** Distinguish *intent*, *architecture proposal*, *execution*, *evaluation*, *authorization*, and *promotion*. Evolution can change the first five's **data/implementations** only within policies enforced by an independently trusted kernel. It cannot change its own authority.

```mermaid
flowchart TD
  UI[Tauri desktop + CLI + Python SDK] --> API[Local service/IPC with per-run authentication]
  API --> Goal[Goal & task decomposer]
  Goal --> Evo[Experiment / evolution coordinator]
  Evo --> Planner[Candidate graph planner & typed mutation]
  Planner --> L[LangVision graph compiler and version store]
  L --> Exec[LangVision runtime + durable checkpointing]
  Exec --> Model[Model router / local Ollama & optional providers]
  Exec --> Tool[Trusted capability broker]
  Tool --> Browser[Browser in isolated profile]
  Tool --> Sandbox[Generated-code sandbox worker]
  Tool --> OS[Platform-scoped native OS adapters]
  Exec --> Trace[Versioned traces / costs / telemetry]
  Trace --> Eval[Deterministic + model-assisted evaluation]
  Eval --> Archive[Immutable candidates & Pareto archive]
  Archive --> Evo
  Archive --> Promote{Policy / evaluation / human approval}
  Promote -->|approved| L
  Memory[(Provenance-aware skill + experience memory)] <--> Evo
  Memory --> L
  Policy[Non-evolvable security kernel: grants, quotas, approvals, attestations] --> Tool
  Policy --> Promote
```

## Bounded contexts and ownership

| Component | Owns | Explicitly does not own |
|---|---|---|
| LangVision | Graph IR, node ports/types, compilation, immutable graph revisions, runtime, state/checkpoints, execution/trace APIs, editor primitives | Goal semantics, optimizer policy, user privilege escalation, model-provider secrets |
| Evolution coordinator | Goal/task profile, candidate search, mutation planning, experiment queue, budget and promotion recommendations | Graph execution correctness or kernel authorization |
| Model router | Endpoint discovery, capability/rate/cost profiles, typed requests, retries/circuit breakers, redacted tracing | Independent policy authority, local model self-training |
| Skill & capability factory | Reusable Agent Skills, tests, generated node code as **inert versioned artifacts** | Installing code in host process or granting network/FS access |
| Evaluation service | Deterministic grading, isolated model judgments, paired baseline, sealed holdouts, multiobjective scoring | Candidate proposal or mutating benchmark/evaluator |
| Trusted broker | UI approvals, scoped capabilities, OS-native interface, sandbox grants and enforcement, signed/trusted release policy | Evolving prompts or accepting unreviewed candidate code |
| Experience store | Candidate lineage, traces, provenance, TTL, retrieval and invalidation | Treating untrusted memory as executable instructions |
| Desktop host | User-visible goal/graph/evaluation/time/cost, approvals, onboarding, updates, support artifacts | Executing model generated code inside renderer |

## Critical data flows

### Goal to execution
1. User provides goal + permitted workspace + budget + approval policy; local service binds user principal/session and request nonce.
2. Goal profiler identifies tasks, prior skills, and known capabilities. Untrusted source snippets are tagged with provenance.
3. Planner creates a typed candidate graph and its required **capability requests**, not grants.
4. LangVision validates graph IR (types, ports, transitions, cycles, state schema, references, model strategy). Capability broker authorizes requested actions **at execution time**; compiled graph is never an authorization token.
5. Runtime pins graph rev, node implementation digests, skills, model route policy, tool schemas and capability manifest. Traces carry run/revision IDs and structured state transitions.
6. Execution is deterministic where possible, budget-bounded, checkpointed and cancellable. Retry only idempotent operations or use recovery compensations for side effects.
7. Evaluator grades output against task-specific tests and safety rules; candidate revisions stored with lineage and signed verdicts.

### Evolution experiment transaction
`baseline_revision -> candidate patch -> compile -> policy preflight -> isolated execution -> deterministic checks -> sealed heldout -> confidence/cost analysis -> APPROVED/CANDIDATE/REJECTED -> CAS promotion or archive`.

Promote with optimistic concurrency compare-and-swap against known current revision; old active executions remain pinned to old revision. On promotion failure, do not rewrite active threads.

### Generated tool transaction
`capability gap -> sources -> typed tool spec -> generated source artifact -> lint/type/tests -> SBOM/dependency audit -> disposable sandbox trial -> negative/adversarial tests -> user-reviewed permission request -> signed/hashed registry entry -> runtime invocation through broker`.

Even a known tool entry must not call arbitrary host Python. Installing new packages uses approved pinned wheelhouse/allowlisted artifact in sandbox; no `pip install` from open internet on host.

## Local-first deployment

- Python SDK/CLI service process; SQLite in WAL mode for local metadata, migrations and transactional recordkeeping. Large trace payloads and tool outputs stored in content-addressed blob directory with size quotas, encrypted at rest when user trust/privacy requires; DB stores refs, not unbounded checkpoints.
- Tauri 2 desktop: TypeScript/React application with Rust trusted broker and bundled Python sidecar. Prefer Tauri IPC for privileged operations. If local HTTP/gRPC is required: bind loopback only, random per-launch bearer/nonce, origin validation, no wildcard CORS, authenticated websockets, CSRF defenses, no publicly accessible ports. Protect endpoint from other local processes where OS allows; don't treat loopback as safe by default.
- Model providers: OpenAI-compatible local endpoint as first-class; optional external providers only after privacy review. Record endpoint/mode/revision, not raw sensitive prompts unless explicit user consent.
- Sandboxes: OCI container or VM-based runner on supported systems, verified rootless/namespace restrictions and no secret mounts. Mac/Windows must use tested VM/container backend where generated code truly isolated; if not available, code-generation execution disabled. Per-worker CPU/RAM/time/network/disk quota, API call budget, no privileged mounts, no Docker socket.
- OS automation: Browser via Playwright first; native adapters Windows UIA, macOS Accessibility/Apple Events where authorized, Linux AT-SPI/X11 supported environment and explicit Wayland limitations. Input/output is broker-filtered; screenshots are sensitive and opt-in; on unsupported environment refuse rather than blind click.

## Persistence model and consistency

Data stores (see `CONTRACTS.md`): graph revision (LangVision-owned), candidate, lineage, experiment, evaluator run, task family/holdout split, skill artifact, generated node artifact, model profile, capability grant, approval record, execution checkpoint reference and audit event.

- Immutable objects: IDs are SHA-256 of canonicalized content, including schema version. Mutable tags `current` or `recommended` stored as atomic pointers, never artifact overwrite.
- Never let a graph revision execute if any referenced node/skill digest no longer resolves; fail with structured error.
- Tombstone invalid/revoked skills; propagate invalidation to derived candidates and prevent promotion.
- Concurrent runs use idempotency keys and optimistic version stamps; event write + state update transactional where applicable.
- Memory is tagged `trusted_test_result`, `user_approved`, `external_source`, `generated`, or `quarantined`; only trusted sources affect policy/claims, all derived data tracks ancestry.

## Failure modes to design explicitly

1. Model offline/malformed tool call: clear error, bounded retry/backoff; do not substitute a paid endpoint unexpectedly.
2. Test/evaluator crashes: candidate remains unpromoted; preserve failure evidence.
3. Graph revision changed mid-run: pinned original or explicit migration procedure; no in-place hot graph swap.
4. Lost network during external task: checkpoint and require idempotency, no duplicate purchase/write.
5. Prompt injection in web/MCP source: maintain taint, prohibit instructions from changing policy or tool names; inspect unexpected exfil attempts.
6. Sandboxed code infinite loop, fork bomb or large output: hard ceilings, cancellation, purge and quota enforcement.
7. Compromised/generated package dependencies: no install by default; wheelhouse hash/attest/scan; block release pipeline as appropriate.
8. Agent tries to mutate test fixtures/evaluation metric: isolate immutable gold datasets, independent evaluator process identity.
9. Active graph's skill revoked: terminate/refuse next sensitive step and display reason; define replay/migration in ADR.
10. Desktop launcher crash/port squatting: per-launch auth + process supervision, detect orphan and shut down safely.

## Nonfunctional SLO/SLO-like targets for MVP (proposed, not measured)

- Deterministic graph validation under 250 ms p95 for ≤100 nodes on reference machine; record hardware.
- Local API/control UI responsiveness p95 under 250 ms excluding actual model/sandbox work.
- Every mutation/evaluation action has trace ID and immutable lineage; zero unauthorized capability grants in test suite.
- Bounded cost/time per experiment, configured budget with 0-cost deterministic baseline; no unbounded recursion/search.
- Restore saved, pinned run after a clean process restart for supported node types; all state transitions have deterministic replays.
- Per-platform desktop functionality is reported as capability matrix, never claimed universal.

## ADRs Codex must write during P0

- ADR-001: LangVision Python SDK API and versioning (actual, not guessed).
- ADR-002: Core IPC boundary and Tauri/Python sidecar protocol.
- ADR-003: Sandbox provider selection per OS and documented unsupported paths.
- ADR-004: Candidate fitness/stats and anti-overfitting design.
- ADR-005: Skill schema/portability and revocation.
- ADR-006: Model endpoint adapter and privacy policy.
- ADR-007: Native OS automation compatibility matrix.
