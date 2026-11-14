# LangVision prerequisite contract and upstream work plan

> **V2 progressive implementation policy:** This document lists **final** contracts, not an upfront prerequisite for a usable POC. V00–V03 run offline without LangVision; V04 audits actual code and V05 makes the **smallest real LangVision run**. Other contracts are implemented in LangVision only as consumed by later slices. See [`docs/delivery/LANGVISION_PROGRESSIVE_INTEGRATION.md`](../delivery/LANGVISION_PROGRESSIVE_INTEGRATION.md).

**Status:** Required *target capabilities*, not claims that the current LangVision repo already has them. Codex must inspect the actual local `xp-libs-langvision` checkout/release, produce the audit table, implement missing features upstream, and maintain consumer-driven contract tests in both repos. Public remote GitHub on 2026-11-11 had README only; local code can be ahead.

## Phase-0 discovery commands for Codex

```bash
# From XP Evolver repo; use PowerShell equivalents on Windows
pwd && git status --short && git rev-parse HEAD
find .. -maxdepth 3 -iname '*langvision*' -print
# In actual LangVision repo once found:
git status --short && git rev-parse HEAD
find . -maxdepth 3 -type f | sort | head -200
python -m pip install -e '.[dev]'   # only if actual extras exist
python -m pytest                    # only if dependencies available
```

Read pyproject/package entrypoints, docs/editor YAML schema, serializers, graph compiler, node/edge registry, runtime, backend LangGraph version, revisions/checkpoints, CLI, HTTP/SDK, tracing/OTel and security. Record **observed pass/fail, exact APIs and code references**, not invented names. Validate Chronusphaera acceptance baseline from previous LangVision migration plans where accessible; Evolver must not weaken existing Consilium/Historia behavior.

## Required capabilities by phase and upstream owner

| ID | Contract | Earliest phase | Exact exit test |
|---|---|---|---|
| LV-01 | Versioned, canonical YAML/JSON graph IR; migration/deprecation policy | P0/P1 | serialize→parse→serialize stable hash; unknown schema rejected |
| LV-02 | Typed node/edge ports, state schemas, bounded loops, subgraphs and routing | P1 | valid graph compiles; mismatched ports/cycle fail with precise error |
| LV-03 | Pure graph validator/compiler with structured diagnostics and no side effects | P1 | deterministic validation; invalid graph cannot start |
| LV-04 | Immutable graph revisions and content-addressed artifacts | P1 | run pinned to rev A while B is edited; no alias drift |
| LV-05 | SDK to create/retrieve/diff/clone graphs; programmatic graph mutation | P1 | external client can add/remove/rewire nodes without UI |
| LV-06 | Durable resumable state, concurrency, checkpoint/replay and cancellation | P1 | crash/resume exact pinned run; canceled run never acts after cancellation |
| LV-07 | Structured tracing of model/tool/node calls, token costs, errors and approvals | P1 | trace has run_id/node_id/revision/parent spans; redaction tests |
| LV-08 | Node registry with versioned impl refs; generated-code nodes require sandbox executor | P2 | cannot import generated module in trusted process; revoked hash fails |
| LV-09 | Named, versioned skills and MCP/tool schema refs with provenance | P2 | unavailable/changed tool schema blocks or reapproval |
| LV-10 | Capability mediation hook before every sensitive tool call | P2 | unauthorized call denied independently of graph text |
| LV-11 | Evaluation/hook API and deterministic fixture-backed runtime | P3 | baseline and candidate run against same cases/seeds/tool fakes |
| LV-12 | Graph diff, CAS promotion pointer, archival/rollback hooks | P3 | stale promotion fails; old run unaffected; diff inspectable |
| LV-13 | Artifact pinning for skills/code/models; invalidation and migrations | P4 | same run replay uses exact artifact versions; revocation enforced |
| LV-14 | Compile arbitrary *candidate* meta-planner graphs within policy | P5 | mutate search strategy without altering security kernel |
| LV-15 | Cross-platform Python SDK/runtime + local IPC/server integration | P6 | wheels/test runs Windows/macOS/Linux, Python embedded sidecar |
| LV-16 | Visual graph readonly/interactive embedding and live trace event stream | P6 | XP desktop can show diff, trace, checkpoint/revision and cancel |
| LV-17 | Auth-context separation from definition and trusted side-effect operations | P1/P2 | graph YAML cannot supply valid grants or forge approval tokens |
| LV-18 | Backward compatibility/Chronusphaera MVP regression suite | all | existing pinned schema 5 workflow behaviors unchanged unless explicit migration |

## Suggested upstream packages / APIs

`xp_libs_langvision.ir` (definition+ports+state), `.compiler` (validate/compile), `.registry` (nodes+skills+MCP descriptions), `.runtime` (execute/resume/cancel), `.store` (revision+checkpoint), `.tracing`, `.testing` (deterministic executor). **Only a suggestion; adapt to real module layout.** Expose typed Python protocols rather than requiring desktop UI internals. No bound-to-vendor LLM APIs in graph IR.

## Compatibility handshake

```json
{
  "sdk_protocol": "langvision.agent-runtime.v1",
  "implementation_version": "<discovered>",
  "ir_versions": ["<discovered>"],
  "features": {
    "graph_mutation": true,
    "revision_pin": true,
    "durable_resume": true,
    "trace_stream": true,
    "typed_port_validation": true,
    "sandbox_node_executor": true,
    "capability_broker_hook": true,
    "cas_promotion": true
  }
}
```

The JSON above is a **target example**. If actual runtime reports false/unknown, block dependent capability, produce `LANGVISION_CAPABILITY_UNAVAILABLE` and an upstream implementation task. Do not fabricate capability readiness.

## Test suite to contribute to LangVision

- Positive: typed DAG, branch/join, subgraph, valid bounded loop, YAML round-trip, error mapping, tool invocation through broker, checkpoint and resume, parallel steps, idempotent retry, trace and cancellation.
- Negative: broken edges, duplicate node IDs, incompatible output/input types, unbounded loop, stale CAS, schema migration missing, deleted skill/impl, compromised tool manifest, malformed model output, missing auth context, interrupted run resumes on changed graph.
- Security: graph creates spoofed `grant` field, generated node executes privileged shell, MCP changes schema after approval, raw prompt injects tool instructions, workspace escapes via symlinks, unauthenticated IPC, revoked capability mid-run. All must fail closed.
- Regression: Chronusphaera visual/editor schema version 5 and Historia AI existing acceptance scenarios remain stable; first map and pin their test cases during audit.
- CI: Linux/Windows/macOS, pinned dependency resolution and test + wheel build, no paid endpoint needed.

## Upstream delivery process

1. Write LV gap matrix and rank earliest blockers.
2. Implement smallest compatible LangVision APIs incrementally, each with tests and changelog; deprecate rather than overwrite existing contracts.
3. Publish/develop compatible `xp-libs-langvision` wheel to local dev/test index after contract tests pass; do NOT automatically publish to PyPI from Codex.
4. XP Evolver depends on a compatible pin range plus capability handshake. Do not embed a private copy of LangVision and silently diverge.
5. Maintain cross-repo integration tests in a CI matrix against supported releases and local editable checkout.
6. API/graph revision version changes get migration tests; expired schema versions rejected with remediation.

## Full phase-gate criterion for XP P1/P2 (not V00 start)

P1: LV-01/02/03/04/05/06/07/17 pass with real LangVision build. P2: LV-08/09/10 plus externally verified sandbox policy. P3: LV-11/12. P4: LV-13. P5: LV-14. P6: LV-15/16/18. For any missing critical contract, use deterministic fake only in unit/contract tests and **do not call the dependent phase complete**.
