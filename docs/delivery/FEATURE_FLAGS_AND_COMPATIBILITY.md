# Capability gates, feature flags, and honest modes

A feature is available only when (A) its code is implemented, (B) required LangVision contract is negotiated, (C) required security provider has independent passing proof, and (D) user authorization covers the requested operation. A feature flag cannot manufacture one of these prerequisites.

## Manifest contract (target for V05 onwards)

```json
{
  "evolver_version": "0.1.0",
  "graph_ir_version": "evolver.graph.v1",
  "engine": "offline-illustration",
  "langvision": {
    "installed_version": null,
    "commit": null,
    "capabilities": {}
  },
  "features": {
    "workbench.validate": true,
    "workbench.propose": true,
    "demo.offline": true,
    "langvision.real_execution": false,
    "nodes.generated": false,
    "desktop.native": false
  },
  "policy": {
    "broker_version": null,
    "approved_scope": [],
    "sandbox_verified": false
  }
}
```

The sample above represents the **intended shape**, not a claim of actual LangVision installation or a current executable command returning it. The final schema should be additive and versioned; unknown fields fail closed in security-sensitive contexts.

## Mode and naming rules

| Execution mode | Allowed behavior | Label in UI/CLI |
|---|---|---|
| `offline-illustration` | graph mutation, synthetic fixtures and preflight only | **Synthetic, offline** |
| `fake` | deterministic testing of external APIs, no claimed production correctness | **Mocked execution** |
| `langvision` | actual graph compiled and run by verified LangVision SDK with pinned revision | **Real LangVision execution** |
| `isolated` | verified sandbox provider and exact trusted approval | **Sandboxed capability execution** |
| `desktop` | genuine installed desktop with sidecar and broker identity | **Native desktop** |

- Never alias a `fake` executor to `langvision`, even when outputs look identical. The trace must include engine and underlying package version/hash.
- If feature is requested but unavailable, return `LANGVISION_CAPABILITY_UNAVAILABLE`, `SANDBOX_UNAVAILABLE`, `APPROVAL_REQUIRED` or another cataloged error with a next step. Do not silently downgrade to unsandboxed Python or unrestricted tools.
- New features default OFF until both functional and security gates are proven on the target platform. Feature declarations are reported read-only by `doctor` once implemented.
- Revoking a capability must override previously planned graph routes immediately; an in-flight action honors the trusted broker, not stale approval text.
- When user declines network, a demo should use provided local fixtures or report unavailable, never leak a goal to a cloud LLM.

## Compatibility and migration

Record exact `langvision` version/commit, graph schema version, node implementation digest, skill digest, model profile, runtime/store migration version, policy version, sandbox provider and OS details in each real run manifest. Reject unsupported downgrades and migration gaps with actionable errors. Preserve pinned running executions on old immutable revisions until proper safe migration, cancellation or retirement.
