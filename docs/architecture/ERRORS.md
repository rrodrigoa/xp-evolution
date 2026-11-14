# Stable error catalog (implement centrally, no scattered string tests)

| Code | Meaning | Retry? | HTTP-like semantics |
|---|---|---|---|
| `GRAPH_SCHEMA_INVALID` | Invalid/unknown graph schema | No | 422 |
| `GRAPH_UNBOUNDED_CYCLE` | Unsafe or unbounded recursion | No | 422 |
| `GRAPH_REFERENCE_MISSING` | Node, skill or edge missing | No | 422 |
| `GRAPH_PORT_INCOMPATIBLE` | Typed port mismatch | No | 422 |
| `MUTATION_STALE_BASE` | Optimistic concurrency mismatch | Rebase candidate | 409 |
| `MUTATION_FORBIDDEN` | Attempt to change trusted policy/unknown operation | No | 403 |
| `LANGVISION_CAPABILITY_UNAVAILABLE` | Version/API cannot satisfy contract | After upgrade | 412 |
| `CAPABILITY_DENIED` | Scoped grant not authorized | With new approval | 403 |
| `CAPABILITY_REVOKED` | Grant expired/revoked | With new approval | 403 |
| `APPROVAL_REQUIRED` | Explicit human consent required | After consent | 428 |
| `TOOL_SCHEMA_CHANGED` | MCP/tool metadata differs from pinned version | Reapprove | 409 |
| `SANDBOX_UNAVAILABLE` | No verified isolation backend | No safe fallback | 503 |
| `SANDBOX_POLICY_VIOLATION` | Attempted forbidden filesystem/network/process action | No | 403 |
| `RESOURCE_BUDGET_EXCEEDED` | Token/time/cost/disk/CPU quota triggered | May continue with explicit budget | 429 |
| `MODEL_ENDPOINT_UNAVAILABLE` | Model could not be called | Bounded | 503 |
| `EVALUATION_NOT_TRUSTED` | Missing gold/pinned grader/isolation | No promotion | 412 |
| `PROMOTION_REJECTED` | Failed safety, fitness or policy gate | No | 409 |
| `RUN_PIN_INVALIDATED` | Revoked dependency or missing hash | No | 410 |
| `SIDE_EFFECT_OUTCOME_UNKNOWN` | External action timed out without clear outcome | Manual reconciliation | 409 |

Every error includes `{code, message, incident_id, retryable, details_safe}`. `details_safe` must never contain secrets, raw third-party content, host paths, auth tokens or model prompts unless explicitly opted in by user.
