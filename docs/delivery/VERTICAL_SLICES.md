# The vertical-slice delivery roadmap — V2

> **Execution contract:** each slice produces a user-observable capability and a green offline smoke path. Commands for future slices are **TARGET commands**, not commands that work before that slice is built. Never mark a target command green without running it.

## Milestone model

Every `Vxx` is an independently reviewable, deployable-to-local-development increment, not an estimate of how much Codex can do in one invocation. Split any nontrivial slice into `Vxx.a`, `Vxx.b` as needed. A handoff after a substep must preserve a working previous slice. Do not go directly to phase completion if the next slice remains incomplete. The phase files describe destination architecture, while **SLICES.json is the implementation order**.

| Phase | User-visible product at end of phase |
|---|---|
| P0 | Offline mutation/evaluation workbench plus **genuine** 2-node LangVision run |
| P1 | User goal -> planned and executed LangVision graph with trace and local model options |
| P2 | Reusable skill/tool candidate safely validated and executed with explicit permissions |
| P3 | Graph evolution with comparative, independent evaluation, promotion, rollback |
| P4 | Persistent skills, provenance and demonstrated reuse after restart |
| P5 | Bounded planner-architecture evolution, with frozen safety/evaluation boundary |
| P6 | Desktop shell with progressively enabled graph, tools and OS actions, then verified release |

## Ordered increments

### P0 — slice ladder

#### V00 — Run the offline evolution POC
- Depends on: nothing.
- User can try (target command/action): `xp-evolver demo --out .evolver-demo/first`
- Single-objective implementation: Run supplied graph mutation and toy evaluation; inspect artifacts; fix only critical demo failures.
- Green acceptance: Offline deterministic test, saved graph-before/after/proposal/evaluation, explicit synthetic disclaimer.
- LangVision contract: none; capability flag: `demo.offline`.
- Evidence: `docs/evidence/slices/V00.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V01 — Usable graph validation CLI
- Depends on: V00.
- User can try (target command/action): `xp-evolver validate contracts/examples/graph-v1.json`
- Single-objective implementation: Stabilize validate errors and JSON paths; add negative CLI tests.
- Green acceptance: Valid graph gives sha256; invalid graph exits nonzero and cannot run.
- LangVision contract: none; capability flag: `workbench.validate`.
- Evidence: `docs/evidence/slices/V01.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V02 — Candidate proposal CLI and saved diff
- Depends on: V01.
- User can try (target command/action): `xp-evolver propose BASE.json PROPOSAL.json --out candidate.json`
- Single-objective implementation: Add staged candidate generation and human-readable diff as separate subcommand; no execution.
- Green acceptance: Stale digest, permission mutation and overwrite all rejected; output remains valid.
- LangVision contract: none; capability flag: `workbench.propose`.
- Evidence: `docs/evidence/slices/V02.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V03 — Local read-only graph viewer
- Depends on: V02.
- User can try (target command/action): `xp-evolver view --graph .evolver-demo/first/graph-after.json`
- Single-objective implementation: Make local viewer of graph/revision and diff; no network listeners beyond loopback, no untrusted HTML; or first generate static HTML.
- Green acceptance: Openable local UI/read-only HTML; no tool execution; XSS fixture tests.
- LangVision contract: none; capability flag: `workbench.viewer`.
- Evidence: `docs/evidence/slices/V03.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V04 — LangVision smallest working audit
- Depends on: V00.
- User can try (target command/action): `xp-evolver doctor --langvision ../xp-libs-langvision`
- Single-objective implementation: Inspect actual local LangVision and produce 1-page compatibility report; do not require all upstream contracts.
- Green acceptance: Exact SHA/file paths and one runnable upstream command or explicit missing/blocker.
- LangVision contract: LV-01 and LV-03 discovery; capability flag: `langvision.discovery`.
- Evidence: `docs/evidence/slices/V04.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V05 — First real LangVision execution
- Depends on: V04.
- User can try (target command/action): `xp-evolver demo --engine langvision`
- Single-objective implementation: Add minimal real LangVision adapter: 2-node typed graph and deterministic tool; make upstream minimal API if missing.
- Green acceptance: Trace proves actual LangVision run; offline demo still works; no fake marked real.
- LangVision contract: LV-01, LV-03, minimal LV-05/runtime; capability flag: `langvision.real_execution`.
- Evidence: `docs/evidence/slices/V05.md`. Update `STATUS.md` and `NEXT_TASK.md`.

### P1 — slice ladder

#### V06 — Goal to deterministic plan
- Depends on: V05.
- User can try (target command/action): `xp-evolver plan "Summarize research notes" --dry-run`
- Single-objective implementation: Typed goal constraints and rule-based task templates, real LangVision graph IR.
- Green acceptance: Plan preview, validation, deterministic test and refusal for unsupported capabilities.
- LangVision contract: LV-02 scoped goal ports; capability flag: `planning.rules`.
- Evidence: `docs/evidence/slices/V06.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V07 — Selectable local model adapter
- Depends on: V06.
- User can try (target command/action): `xp-evolver models probe --url http://127.0.0.1:11434/v1`
- Single-objective implementation: Typed OpenAI-compatible adapter, fake by default, explicit opt-in local endpoint and timeouts.
- Green acceptance: Offline fake path CI; local probe opt-in; no implicit internet or vendor token.
- LangVision contract: LV tool/model node adapter; capability flag: `models.local`.
- Evidence: `docs/evidence/slices/V07.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V08 — Graph adaptation during planning
- Depends on: V07.
- User can try (target command/action): `xp-evolver plan "Compare sources" --show-mutations`
- Single-objective implementation: Generate structured candidate graph and diff; validate with LV; no running revision mutation.
- Green acceptance: Reproduce before/after, preserve pin/hash, malformed prompt cannot add grant.
- LangVision contract: LV-04, LV-05; capability flag: `planning.mutation`.
- Evidence: `docs/evidence/slices/V08.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V09 — Execution timeline and cancellation
- Depends on: V08.
- User can try (target command/action): `xp-evolver run fixtures/research-goal.json --trace`
- Single-objective implementation: Stream redacted node events, budgets, cancellation with timeout; offline fixtures.
- Green acceptance: Real LV trace, run id, cancel test; no side effect after cancellation.
- LangVision contract: LV-06, LV-07; capability flag: `runs.tracing`.
- Evidence: `docs/evidence/slices/V09.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V10 — Multi-model routing with bounded budgets
- Depends on: V09.
- User can try (target command/action): `xp-evolver run fixtures/research-goal.json --model-profile fixture`
- Single-objective implementation: Add task-aware profile routing local/fake, fallback rule, accounting.
- Green acceptance: Budget denial and no cloud fallback verified; node profile visible.
- LangVision contract: LV trace metadata; capability flag: `models.router`.
- Evidence: `docs/evidence/slices/V10.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V11 — First authentic adaptive-agent showcase
- Depends on: V10.
- User can try (target command/action): `xp-evolver demo adaptive --engine langvision`
- Single-objective implementation: Package a reproducible usable goal->plan->execute->trace journey with actual LV.
- Green acceptance: Pinned real run, no claims of new skills or self-evolution; P1 demo and acceptance.
- LangVision contract: LV-01..07 scoped; LV-17; capability flag: `demo.adaptive`.
- Evidence: `docs/evidence/slices/V11.md`. Update `STATUS.md` and `NEXT_TASK.md`.

### P2 — slice ladder

#### V12 — Create skills as data packages
- Depends on: V11.
- User can try (target command/action): `xp-evolver skills create --from fixtures/goal.json`
- Single-objective implementation: Generate structured skill metadata/references and deterministic tests; no code execution.
- Green acceptance: Manifest hashes, provenance, invalid skill rejected; export reusable skill.
- LangVision contract: LV-09 minimal; capability flag: `skills.data`.
- Evidence: `docs/evidence/slices/V12.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V13 — Research on approved domains
- Depends on: V12.
- User can try (target command/action): `xp-evolver research --fixture fixtures/known-sources.json`
- Single-objective implementation: Add offline source extractor; then allowlisted HTTPS fetching with explicit consent and hardened redirects.
- Green acceptance: Offline path first; SSRF/DNS rebinding/redirect negative tests prior to network enable.
- LangVision contract: LV-10 policy hooks; capability flag: `research.allowed`.
- Evidence: `docs/evidence/slices/V13.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V14 — Sandbox availability and deny demonstration
- Depends on: V13.
- User can try (target command/action): `xp-evolver sandbox doctor`
- Single-objective implementation: Add verified executor capability report; no generated-code exec until isolation independently tested.
- Green acceptance: Unsupported OS reports unavailable, does not fallback; red-team fixtures.
- LangVision contract: LV-08 executor boundary; capability flag: `sandbox.preflight`.
- Evidence: `docs/evidence/slices/V14.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V15 — Safe generated-node candidate in quarantine
- Depends on: V14.
- User can try (target command/action): `xp-evolver nodes build --fixture fixtures/node-request.json`
- Single-objective implementation: Generate restricted adapter source, package digest, unit tests, execute in verified isolated sandbox only.
- Green acceptance: No host import; malicious candidate denied; test outputs and digest visible.
- LangVision contract: LV-08 isolated node executor; capability flag: `nodes.generated`.
- Evidence: `docs/evidence/slices/V15.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V16 — Approvals and revocation
- Depends on: V15.
- User can try (target command/action): `xp-evolver capabilities inspect --workspace sample`
- Single-objective implementation: Implement trusted grant broker, preview exact actions, approve/revoke in console for local sandbox.
- Green acceptance: Permission forged by graph fails; expired/revoked tokens rejected; audit.
- LangVision contract: LV-10, LV-17; capability flag: `policy.broker`.
- Evidence: `docs/evidence/slices/V16.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V17 — Capability acquisition end-to-end
- Depends on: V16.
- User can try (target command/action): `xp-evolver demo acquire --engine langvision`
- Single-objective implementation: Demonstrate missing tool->generated candidate->tests->approved execution->reusable skill.
- Green acceptance: Consent can be denied safely, no untrusted host exec, reproducible trace.
- LangVision contract: LV-08..10; capability flag: `demo.acquire`.
- Evidence: `docs/evidence/slices/V17.md`. Update `STATUS.md` and `NEXT_TASK.md`.

### P3 — slice ladder

#### V18 — Baseline/candidate comparable evals
- Depends on: V17.
- User can try (target command/action): `xp-evolver eval fixtures/eval-suite.json`
- Single-objective implementation: Run same fixture suite and budget across two pinned LV graphs.
- Green acceptance: Report quality/cost/latency; sealed result schema; no optimizer-written score.
- LangVision contract: LV-11; capability flag: `evaluation.paired`.
- Evidence: `docs/evidence/slices/V18.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V19 — Bounded candidate search
- Depends on: V18.
- User can try (target command/action): `xp-evolver evolve --max-candidates 3 --fixtures fixtures/eval-suite.json`
- Single-objective implementation: Implement 2–3 deterministic topology/profile variants; tie-breaker and upper bounds.
- Green acceptance: Search archive and scoring; no budget escape; negative candidate case.
- LangVision contract: LV-11; capability flag: `evolution.search`.
- Evidence: `docs/evidence/slices/V19.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V20 — Held-out selection and rollback
- Depends on: V19.
- User can try (target command/action): `xp-evolver evolve --promote-if-better --dry-run`
- Single-objective implementation: Separate search/validation/holdout; implement CAS pointer and rollback, manual promotion default.
- Green acceptance: Overfit candidate rejected; stale CAS fails; pin preserved.
- LangVision contract: LV-12; capability flag: `evolution.promotion`.
- Evidence: `docs/evidence/slices/V20.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V21 — Real evolution showcase
- Depends on: V20.
- User can try (target command/action): `xp-evolver demo evolve --engine langvision`
- Single-objective implementation: Show comparison/diff/score/archive and optional approved promotion of a graph.
- Green acceptance: End-to-end evaluation on real LV; independent holdout remains sealed.
- LangVision contract: LV-11, LV-12; capability flag: `demo.evolution`.
- Evidence: `docs/evidence/slices/V21.md`. Update `STATUS.md` and `NEXT_TASK.md`.

### P4 — slice ladder

#### V22 — Persistent local experience catalog
- Depends on: V21.
- User can try (target command/action): `xp-evolver library list`
- Single-objective implementation: Add SQLite durable catalog for graphs/skills/runs with migrations and content hashes.
- Green acceptance: Restart persists candidate archive; corrupt DB yields safe error, export; no credentials stored.
- LangVision contract: LV-13 pins; capability flag: `memory.catalog`.
- Evidence: `docs/evidence/slices/V22.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V23 — Reusable graph selection
- Depends on: V22.
- User can try (target command/action): `xp-evolver library recommend --goal "Compare sources"`
- Single-objective implementation: Retrieve stored approved templates with provenance; avoid automatically trusting arbitrary retrieval.
- Green acceptance: Related goal reuses graph; unrelated/poisoned entry rejected with rationale.
- LangVision contract: LV-13 registry; capability flag: `memory.reuse`.
- Evidence: `docs/evidence/slices/V23.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V24 — Invalidate and roll back learned skills
- Depends on: V23.
- User can try (target command/action): `xp-evolver library revoke --id DEMO_ID`
- Single-objective implementation: Add invalidation, deletion and migrations plus recorded replay and trusted pinning.
- Green acceptance: Revocation prevents fresh run; old run artifact remains auditable; deletion works.
- LangVision contract: LV-13; capability flag: `memory.revocation`.
- Evidence: `docs/evidence/slices/V24.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V25 — Cumulative learning showcase
- Depends on: V24.
- User can try (target command/action): `xp-evolver demo remember --engine langvision`
- Single-objective implementation: Two related goals plus process restart demonstrate retrieval and reuse.
- Green acceptance: Measurable reuse; provenance and limitations displayed; P4 gate.
- LangVision contract: LV-13; capability flag: `demo.reuse`.
- Evidence: `docs/evidence/slices/V25.md`. Update `STATUS.md` and `NEXT_TASK.md`.

### P5 — slice ladder

#### V26 — Planner-of-planners as data
- Depends on: V25.
- User can try (target command/action): `xp-evolver meta propose --fixture fixtures/meta-task.json`
- Single-objective implementation: Represent decomposer/router/verifier topology as safe candidate graph; no code/policy changes.
- Green acceptance: Schema and permission-denial; compare 2 strategies; trace explicit.
- LangVision contract: LV-14; capability flag: `meta.proposal`.
- Evidence: `docs/evidence/slices/V26.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V27 — Outer-loop bounded meta-search
- Depends on: V26.
- User can try (target command/action): `xp-evolver meta evaluate --max-iterations 2`
- Single-objective implementation: Candidate metadata search with separate frozen evaluator and strict recursion/cost ceilings.
- Green acceptance: Capped execution, cancel, failure rollback, authority graph invariant.
- LangVision contract: LV-14; capability flag: `meta.search`.
- Evidence: `docs/evidence/slices/V27.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V28 — Meta-evolution usable showcase
- Depends on: V27.
- User can try (target command/action): `xp-evolver demo meta --engine langvision`
- Single-objective implementation: Show self-planner structural change approved on held-out suite.
- Green acceptance: No authority growth; reproducible ablation, selection and rejection.
- LangVision contract: LV-14; capability flag: `demo.meta`.
- Evidence: `docs/evidence/slices/V28.md`. Update `STATUS.md` and `NEXT_TASK.md`.

### P6 — slice ladder

#### V29 — Read-only local desktop shell
- Depends on: V28.
- User can try (target command/action): `cd desktop && npm run tauri dev`
- Single-objective implementation: Add Tauri app shell showing earlier artifacts; responsive UI with mocked local IPC.
- Green acceptance: Linux/macOS/Windows dev shell as supported; no risky permissions.
- LangVision contract: LV-16 read-only API; capability flag: `desktop.shell`.
- Evidence: `docs/evidence/slices/V29.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V30 — Real desktop->Python sidecar handshake
- Depends on: V29.
- User can try (target command/action): `xp-evolver doctor --desktop`
- Single-objective implementation: Implement authenticated process spawn/IPC, protocol version pin and shutdown.
- Green acceptance: Crash/restart/IPC abuse test, local-only no exposed unauthenticated server.
- LangVision contract: LV-15, LV-16; capability flag: `desktop.ipc`.
- Evidence: `docs/evidence/slices/V30.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V31 — Live graph and evolution controls
- Depends on: V30.
- User can try (target command/action): `Desktop: open demo, run, inspect trace, compare candidate`
- Single-objective implementation: Real graph read/write actions via trusted broker, trace timeline, revoke/rollback.
- Green acceptance: Interactive journey A/C/D; no action without approval; UI negative tests.
- LangVision contract: LV-16 stream; capability flag: `desktop.graph`.
- Evidence: `docs/evidence/slices/V31.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V32 — Approved browsing and consent UI
- Depends on: V31.
- User can try (target command/action): `Desktop: approve a specific read-only domain and research`
- Single-objective implementation: Browser adapter isolated profile, domain scoped consent, result provenance.
- Green acceptance: SSRF/prompt injection denied and user-visible; no default network.
- LangVision contract: LV-10 and browser capability; capability flag: `desktop.browser`.
- Evidence: `docs/evidence/slices/V32.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V33 — Scoped native desktop action adapters
- Depends on: V32.
- User can try (target command/action): `Desktop: read then edit a user-approved temporary file`
- Single-objective implementation: Implement OS-specific supported subset, deny unsupported; show action diff and approval.
- Green acceptance: Platform-specific mocked/real tests, no broad keyboard/shell fallback.
- LangVision contract: LV-15, LV-17; capability flag: `desktop.native`.
- Evidence: `docs/evidence/slices/V33.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V34 — Packaged preview release per platform
- Depends on: V33.
- User can try (target command/action): `Install a CI-produced unsigned preview build on each OS`
- Single-objective implementation: Cross-platform build/installed smoke, platform capability matrix, config migration.
- Green acceptance: Preview is clearly not signed production release; installer runs/uninstalls.
- LangVision contract: LV-15, LV-16, LV-18; capability flag: `desktop.preview`.
- Evidence: `docs/evidence/slices/V34.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V35 — Production release evidence and approval
- Depends on: V34.
- User can try (target command/action): `Verify release archives and installed app end-to-end`
- Single-objective implementation: Build-once, SBOM, signed/notarized packages, TestPyPI exact identity, manual promotion.
- Green acceptance: Real 3-OS evidence and security release checklist; signed or explicit blocker; no fake green.
- LangVision contract: full supported LV contracts; capability flag: `desktop.release`.
- Evidence: `docs/evidence/slices/V35.md`. Update `STATUS.md` and `NEXT_TASK.md`.

#### V36 — Adopt the standalone XP Evolution application

- Try now with `npm run launch` and open the local app on port 8780.
- Acceptance covers the build, browser startup and package import, and the
  offline Python demo. See `docs/evidence/slices/V36.md`.

#### V37 — Windows interactive PowerShell

- Depends on V36 and a verified Windows execution provider.
- The first increment must show a Git-aware PowerShell prompt rendered through
  ConPTY in a disposable workspace. See `docs/evidence/slices/V37.md`.

## Independent evolution of deliverables

Each POC must remain runnable with an explicitly labeled mode, even if a later slice is partially implemented. `--engine fake` is never reported as a real LangVision run; `--engine langvision` errors with an actionable capability error if LangVision is missing. Never silently disable a policy check, skip a failing test, or invent demo output to turn a slice green.

For complex slices split into named microsteps: A. safe public read interface -> B. implementation + deterministic fixture test -> C. integration -> D. user demo + evidence. Each substep can take a separate Codex turn and must keep the main branch green.

