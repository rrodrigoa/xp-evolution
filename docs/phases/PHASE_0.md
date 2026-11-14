# Phase 0 — evidence, architectural baseline, contracts, secure platform foundation

> **V2 delivery ordering:** This file describes the **end-state requirements** for Phase 0, not the work to attempt in one Codex turn. Implement incrementally using [`docs/delivery/VERTICAL_SLICES.md`](../delivery/VERTICAL_SLICES.md), [`SLICES.json`](../../SLICES.json) and [`NEXT_TASK.md`](../../NEXT_TASK.md). Preserve the previous working demo after every substep.


**Outcome:** verified actual state of LangVision/XP libraries, working safe development environment, documented cross-repo compatibility, green minimal deterministic graph-contract vertical slice. **No autonomous code execution.**

## Deliverables / work breakdown

1. **Repository inventory**: audit actual XP Evolver working tree, sibling LangVision source and remote baseline. Record commit SHA, branch, semver, build backends, test suites, licenses, security, reusable components, missing implementations. Treat public remote README as a starting locator only. Generate `docs/evidence/langvision-audit.md` and `gap-matrix.md` with LV-01...LV-18 pass/partial/missing and code references.
2. **Architecture and ADRs:** verify Python 3.12+, package layout, dependency/lock resolution, graph IR, split between Rust trusted OS broker, Tauri, Python service, LangVision, generated-code worker, model endpoint. Write ADRs listed in SYSTEM; document crash behavior and deployment modes.
3. **Contract negotiation:** reconcile `contracts/schemas/*` proposals with actual LangVision graph format, versioning and stable SDK APIs. Move canonical LangVision schemas upstream; use adapters in XP Evolver with explicit capabilities handshake and mismatched-schema failure.
4. **Dependency / license inventory:** review software composition, transitive dependencies, malware risks, all runtime binaries, SBOM generator and license compliance. Research target name availability PyPI and GitHub, do not assume availability from no search result.
5. **Test infrastructure:** offline fixed fixtures, fake model/clock/broker, temporary workspace, coverage reports and critical coverage gate; no required cloud bill. Baseline positive graph and negative validation/security tests. Add CI Linux, macOS, Windows, with the same deterministic tests and packaging smoke.
6. **Security foundations:** formal threat model, trust boundaries and static capability grant policy; default deny even if Tauri/desktop absent. Define sandbox provider interface but don't fake enforcement with subprocess. Define risk-ranked approvals, tool manifest digest and redaction.
7. **Model adapter POC:** typed OpenAI-compatible endpoint interface; fake replies, optional Ollama smoke with feature flag, timeouts and token budgets. Do not put `OPENAI_API_KEY` in tests and never call live endpoint in default CI.
8. **LangVision first integration:** compile and run 2-node graph using real installed LangVision, produce structured trace/checkpoint. Where missing, implement upstream LV-01..07 first. Preserve Chronusphaera compatibility.
9. **Operational hygiene:** SECURITY.md, CONTRIBUTING.md, CODEOWNERS ownership policy, Dependabot/Renovate decision, GitHub branch rules, tag rules, environment approvals, license decision, runbook and diagnostic export redaction.

## Required files/tests

- `tests/unit/test_graph_contract.py`, `tests/contract/test_langvision_api.py`, `tests/negative/test_graph_invalid.py`, `tests/security/test_policy_defaults.py`, `tests/integration/test_trace_fake.py`.
- `docs/evidence/{langvision-audit.md,gap-matrix.md,phase-0-baseline.md,environment-matrix.md}`.
- CI per platform, package build verifier, schema canonicalization tests, deterministic sample graph.

## Gate P0 → P1

- [ ] Exactly identified LangVision checkout + build version, and signed-off LV-01..07/17 plan with contract tests and concrete upstream owners.
- [ ] Failing gap tests exist for missing capabilities; all implemented API tests pass against actual local LangVision before dependent feature work.
- [ ] `python -m pytest`, `ruff check`, `ruff format --check`, `mypy`, `build`, `twine check`, `verify_dist` pass on supported Python/OS CI matrix.
- [ ] ≥90% aggregate branch coverage for initial Python code; critical module suite reaches ≥95%; no known unmitigated high/critical vulnerability in shipped dependencies.
- [ ] Offline graph→compiled artifact→fake/real LangVision run→trace→grading vertical slice with task ID and run ID is repeatable. No untrusted code or network runs on host.
- [ ] Security review explicitly signs off invariant: evolution cannot mint permissions.
- [ ] `STATUS.md` and P0 evidence contain commands/hashes/logs, not 'done' assertions.
