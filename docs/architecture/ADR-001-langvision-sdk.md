# ADR-001 — LangVision SDK integration

Accepted 2026-11-11 for the initial LangVision integration.

- LV-01 uses LangVision's `WorkflowSpec` in `core/models.py`. Its authoring schema identifier is `langvision/v1`. LangVision validates named exits and resource declarations. The XP Evolutions draft graph format is used by the offline workbench.
- LV-03 uses the `LangVision` constructor in `runtime/engine.py`, its `ainvoke` method and host bindings from `runtime/registry.py`. The engine compiles a LangGraph `StateGraph` and returns `run_id`, `workflow_digest`, node events and call counts.
- Start with SDK `0.1.0` from the sibling checkout. Record working-tree digests when the checkout is dirty. Pair SDK version checks with a real integration smoke test because multiple checkouts can share a version.
- V05 can bind an authored two-node action workflow to a reviewed fixture function. There are no permissions, model calls or MCP calls in that workflow. Other workflows and Chronusphaera entry points keep using the existing SDK.
- Future requirements for persistent checkpoints, authored typed ports, sandbox connectors and revocation need their own contract tests. The V04 audit verified only the source boundary and upstream validation command.
