# Codex work queue — dependencies, increments and evidence

> **V2:** This E00–E71 task backlog is a long-range architecture/dependency checklist. It is **NOT** the sequence of tasks to give Codex every day. Execute the incremental `V00`–`V35` product slices in `SLICES.json` instead, consulting E tasks when a specific slice needs deeper work. Do not treat E03 (implement all early LangVision APIs) as blocking V00–V04; add only the minimal upstream contracts required for each real integration.

Keep this backlog synchronized with `STATUS.md`. For each task produce a reviewable commit/PR, tests, documents, and real outcome. IDs are stable. An unchecked task may be legitimately blocked; never bypass release/security gates to check it off. Implement in order of dependency, not necessarily physical order in this file.

## P0 — first task is state discovery, not writing agent code

- [ ] **E00** Inspect local XP Evolver repo status and checkout; report files not owned by this blueprint, owner, conflicts and exact SHA.
- [ ] **E01** Locate/audit real LangVision checkout, build/run/editor/runtime/package/version and current Chronusphaera tests; output `langvision-audit.md`.
- [ ] **E02** Map LV-01..LV-18 to actual LangVision code/tests; output gap matrix with accurate PASS/PARTIAL/MISSING and upstream fixes.
- [ ] **E03** Implement upstream LangVision LV-01..07 + LV-17 missing contracts with Python API, tests and Chronusphaera regression.
- [ ] **E04** Publish/document upstream versioned IR/ABI semantics, migration, graph/skill/impl pinning and status APIs.
- [ ] **E05** Build XP LangVisionAdapter using real installed APIs; fake SDK only for unit tests; fail incompatible versions.
- [ ] **E06** Create typed error registry, schemas, package metadata, CLI and deterministic fixtures; migrate provisional schemas to actual LangVision contract.
- [ ] **E07** Implement fake model, fake tool broker, test clock, SQLite migration runner skeleton and trace/event fixture.
- [ ] **E08** Add branch coverage gating, dependency lock and SBOM, vulnerability scan and 3-OS CI; verify hashes.
- [ ] **E09** Complete security ADRs and no-authority-growth review; record P0 evidence and validate gates.

## P1 — existing capabilities compose into adaptive graphs

- [ ] **E10** Typed Goal/TaskProfile structures, task constraints and budget; validation+negative tests.
- [ ] **E11** Verified registry lookup, typed ports, capability requests (not grants) and unknown feature errors.
- [ ] **E12** Rules-based graph generator and task templates, not dependent on model APIs; golden fixtures.
- [ ] **E13** Model planner with strict structured graph proposal, bounded retries and safe JSON handling.
- [ ] **E14** Graph mutation/compilation and LangVision revision persistence; migration and stale CAS tests.
- [ ] **E15** LangVision pinned executions, cancel/checkpoint/resume and state-aware fault-injection tests.
- [ ] **E16** Local OpenAI-compatible adapter, fake adapter, multi-model routing, time/cost budgets and no silent cloud fallback.
- [ ] **E17** Structured trace/event read API, privacy redaction and multi-node trace correlation tests.
- [ ] **E18** CLI `plan`, `run --dry-run`, `inspect` and original P1 demo with reproducible artifacts.
- [ ] **E19** Execute positive/negative/security test matrix and prove P1 gate.

## P2 — acquire skills and quarantined tools

- [ ] **E20** LangVision upstream LV-08..10: versioned node/skill/MCP registry, external sandbox executor, broker hooks.
- [ ] **E21** Research tool with hardened HTTP/browser endpoint policy and source provenance; SSRF/redirect/DNS tests.
- [ ] **E22** Capability gap detector and typed request spec; user-intent and expected authorization.
- [ ] **E23** Standard Agent Skills factory, independent signed/versioned manifest, reference parsing and tests.
- [ ] **E24** Generated code factory staged by digest, dependency lock/hashes, package lint/type checks and quarantined statuses.
- [ ] **E25** SandboxProvider runtime with real per-OS backend probes, enforcement, quotas, deny-by-default and explicit UNSUPPORTED.
- [ ] **E26** Trusted grant broker with exact action digest/expiry and user approval+revocation; recheck immediately before tool.
- [ ] **E27** Adversarial host-canary/SSRF/exfil/fork/dependency/sidecar tests with independently observed outcomes.
- [ ] **E28** Mock-site generated adapter demo, regression fixtures and source-diff UI/CLI.
- [ ] **E29** Record per-platform sandbox matrix; if absent block capability, never claim successful sandbox execution.

## P3 — search, evaluate, choose

- [ ] **E30** LangVision LV-11/12: fixtures/run hooks, graph diff, CAS promotion and rollback.
- [ ] **E31** Candidate state machine, immutable lineage and archive with transactional data.
- [ ] **E32** Typed mutation operators plus static/capability preflight and candidate resource budget.
- [ ] **E33** Beam/random bounded search with diversity and trace-informed mutation.
- [ ] **E34** Separate evaluator; deterministic gold, paired baseline, safety veto, sealed holdout and evidence hashes.
- [ ] **E35** Metrics and confidence intervals, multiobjective Pareto archive, repeated seeds, power/inconclusive handling.
- [ ] **E36** Compare/promote/rollback APIs, UI/CLI, crash/replay and promotion-race tests.
- [ ] **E37** Run 5-way ablation and publish honest results; prove P3 security and performance gates.

## P4 — durable transferable skills

- [ ] **E40** LangVision LV-13 artifact pinning/invalidation and backward migration.
- [ ] **E41** SQLite metadata schema, immutable blob store, migrations and deterministic backups.
- [ ] **E42** Memory provenance, source TTL/trust, task-family descriptors, no raw secret retention.
- [ ] **E43** Reuse retrieval and ranking with version/policy checks, dedup and explanations.
- [ ] **E44** Skill composition and cross-task/cross-model validation; negative memory-poisoning tests.
- [ ] **E45** Revocation, expiration, deletion, derived-invalidation and import/export enforcement.
- [ ] **E46** Cooking/recipe knowledge reuse plus mock-site reused tool demos; compare fresh vs reuse with accounting.
- [ ] **E47** P4 migration/restart/deletion/metadata attack tests and evidence.

## P5 — bounded meta-planner evolution

- [ ] **E50** LangVision LV-14: planner/meta-graph types with no trust-kernel mutation.
- [ ] **E51** Meta-planner proposal grammar for decomposition, strategy, model allocation and verifier topology.
- [ ] **E52** Outer/inner loop orchestration and budget hierarchy; trace + cancel/stop behavior.
- [ ] **E53** Freeze trusted scorer/holdout at evaluation service boundary; prevent untrusted test edit.
- [ ] **E54** Maintain meta-candidate Pareto frontier/lineage; transfer vs overfit experiments.
- [ ] **E55** Adversarial attacks on policy/evaluator/holdout and recursion; hard reject evidence.
- [ ] **E56** Explainable meta-evolution report, ablation and approved promotion only; P5 gate.

## P6 — desktop shipped only after all gate checks

- [ ] **E60** LangVision LV-15/16/18 cross-platform runtime, UI embed/trace stream and Chronusphaera tests.
- [ ] **E61** Tauri+TypeScript strict/Rust trusted broker and Python sidecar versioned build/IPC.
- [ ] **E62** Renderer/sidecar local-origin security, process supervision, capability and crash tests.
- [ ] **E63** Onboarding, local model setup, workspace and privacy/permission controls.
- [ ] **E64** Graph canvas, candidate diff/archive, live execution timeline, costs and audit UI.
- [ ] **E65** Skills, tool/source review, approvals/denials/revoke, retry/rollback/export UI.
- [ ] **E66** Playwright browser automation with isolated profile and controlled network.
- [ ] **E67** Windows UIA, macOS Accessibility and Linux AT-SPI/X11/Wayland support matrix + scoped native actions.
- [ ] **E68** Three-OS installed E2E journeys A-F, real sandbox red-team matrix, accessibility and zero-default-telemetry tests.
- [ ] **E69** Python wheel/sdist, TestPyPI->PyPI identity; exact SBOM/attestation/build-once pipeline with manual production approval.
- [ ] **E70** Desktop platform installers, code signing/notarization, update signing, support docs, migration/rollback and release receipt.
- [ ] **E71** Verify cross-platform real package install/smoke; maintainers approve production ship and record `release-readiness.md`.

## P0–P6 common failure and review gates

Each task at minimum: deterministic success test, failure test, abuse/fault where applicable, positive/negative fixture manifests, run/trace correlation, code review, documentation of unknowns, no new ability to grant host authority, compatibility migration, coverage updates, actual evidence paths. If the task requires unavailable security privileges or user sign-off, mark BLOCKED with specific prerequisite and continue only unrelated safe tasks.
