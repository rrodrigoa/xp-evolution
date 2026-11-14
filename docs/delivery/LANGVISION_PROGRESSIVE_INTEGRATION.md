# LangVision integration: incremental contract realization rather than a giant upfront rewrite

## Problem from V1

The earlier blueprint described P0 as finishing LV-01..07 plus many cross-repo facilities before building an adaptive agent. That risks multiple Codex days of invisible work and a budget-consuming dependency wall. V2 preserves the **same eventual LangVision contracts**, but schedules only the smallest prerequisites necessary to make each new demo real.

## Contract fulfillment ladder

| Checkpoint | Smallest upstream LangVision behavior required | Visible Evolver proof |
|---|---|---|
| V00–V03 | **None**, pure prototype workbench | Offline graph validation/proposal and synthetic comparison; cannot claim actual runtime |
| V04 | Repository audit, version/feature handshake, tested `doctor` | Clear capability status and one upstream test/command |
| V05 | Canonical two-node IR, compile, in-process fixture-backed runner, run metadata | A real two-node LangVision run vs offline demo explicitly distinguished |
| V06–V08 | Typed task/port metadata, node registry, mutation/revision pinning | Goal-to-graph proposal compiled and stored |
| V09–V11 | LV checkpoint/cancel/trace + broker hook before side effects | Run, pause/stop and visible LangVision trace |
| V12–V17 | Versioned skills/code refs + isolation connector + trusted mediation | Generated skill/candidate run only in approved sandbox |
| V18–V21 | Deterministic test runner, candidate diff, CAS promotion/rollback | Independent compared evals and safe selection |
| V22–V25 | Content-pinned artifacts, migrations and catalog | Reuse after restart without provenance loss |
| V26–V28 | Meta-planner graph types constrained by immutable policy | Planner topology can change, enforcement cannot |
| V29–V35 | Cross-platform runtime/IPC, trace stream and Chronusphaera compatibility suite | Desktop executable and progressively verified package |

## Integration rules

1. On V04 discover actual sibling checkout, upstream SHA, installed versions and tests. Do not assume remote `main` reflects local files; do not invent methods from target contract docs.
2. Each missing LV feature gets an **upstream issue or PR** with a consumer-driven contract test and a minimal Evolution adapter integration test. Separate commits/branches when possible; no wholesale runtime rewrite.
3. Preserve any existing Chronusphaera v5 schema/editor semantics; adding an Evolver entrypoint is preferable to replacing shared structures. Pin package/IR/ABI revisions and test migration.
4. Require real LangVision `execute()` or equivalent for demos labeled `langvision`. A locally created fake is legal only under `fake`, `offline-illustration` or `contract-test` and must not count toward real integration gate.
5. Runtime capability negotiation reports unavailable features and a repair hint. Missing sandbox is *never* a reason to execute generated Python in trusted host. A graph schema is not an authorization token.
6. Where upstream needs multiple Codex turns, land a small `doctor --langvision` diagnostic first, then minimal compile, then single-node run, then trace/revision. Each substep leaves prior offline workbench functional.

## Narrow contract test example

```python
# Consumer-side contract pseudocode (not an assertion about current APIs)
capabilities = adapter.inspect_capabilities()
assert capabilities.canonical_ir_version in supported_versions
if not capabilities.real_runtime:
    raise LangVisionCapabilityUnavailable("V05 requires a real 2-node LV run")
result = adapter.execute_fixture(graph_digest, fixture_id="research-v1")
assert result.engine == "langvision" and result.trace.run_id
```

The actual method names must come from the inspected LangVision code; do not implement duplicate runtime logic to satisfy the pseudo interface.
