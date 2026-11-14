# Paste-ready per-slice Codex prompts — short, bounded and resumable

Use **one** prompt at a time. Always follow the global `AGENTS.md` security rules. A prompt for an unimplemented future command is a **target**, not evidence it exists. For maximum savings, the generic prompt in `CODEX_START_HERE.md` usually suffices; use the specific one only when Codex drifts.

## Generic continue prompt

> Read `AGENTS.md`, `STATUS.md`, `NEXT_TASK.md`. Run the latest working demo; implement only the next unfinished Vxx slice or one stable substep. Add positive/negative and applicable abuse tests, record exact commands/results, update evidence and NEXT_TASK, stop. Do not call paid APIs or claim full phase completion.

## Exact prompts by slice

### V00 — Run the offline evolution POC

```text
Act as the distinguished-engineer implementer for V00 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V00 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver demo --out .evolver-demo/first. Scope: Run supplied graph mutation and toy evaluation; inspect artifacts; fix only critical demo failures. Acceptance: Offline deterministic test, saved graph-before/after/proposal/evaluation, explicit synthetic disclaimer. LangVision need: none. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V00.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V01 — Usable graph validation CLI

```text
Act as the distinguished-engineer implementer for V01 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V01 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver validate contracts/examples/graph-v1.json. Scope: Stabilize validate errors and JSON paths; add negative CLI tests. Acceptance: Valid graph gives sha256; invalid graph exits nonzero and cannot run. LangVision need: none. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V01.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V02 — Candidate proposal CLI and saved diff

```text
Act as the distinguished-engineer implementer for V02 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V02 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver propose BASE.json PROPOSAL.json --out candidate.json. Scope: Add staged candidate generation and human-readable diff as separate subcommand; no execution. Acceptance: Stale digest, permission mutation and overwrite all rejected; output remains valid. LangVision need: none. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V02.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V03 — Local read-only graph viewer

```text
Act as the distinguished-engineer implementer for V03 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V03 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver view --graph .evolver-demo/first/graph-after.json. Scope: Make local viewer of graph/revision and diff; no network listeners beyond loopback, no untrusted HTML; or first generate static HTML. Acceptance: Openable local UI/read-only HTML; no tool execution; XSS fixture tests. LangVision need: none. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V03.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V04 — LangVision smallest working audit

```text
Act as the distinguished-engineer implementer for V04 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V04 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver doctor --langvision ../xp-libs-langvision. Scope: Inspect actual local LangVision and produce 1-page compatibility report; do not require all upstream contracts. Acceptance: Exact SHA/file paths and one runnable upstream command or explicit missing/blocker. LangVision need: LV-01 and LV-03 discovery. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V04.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V05 — First real LangVision execution

```text
Act as the distinguished-engineer implementer for V05 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V05 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver demo --engine langvision. Scope: Add minimal real LangVision adapter: 2-node typed graph and deterministic tool; make upstream minimal API if missing. Acceptance: Trace proves actual LangVision run; offline demo still works; no fake marked real. LangVision need: LV-01, LV-03, minimal LV-05/runtime. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V05.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V06 — Goal to deterministic plan

```text
Act as the distinguished-engineer implementer for V06 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V06 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver plan "Summarize research notes" --dry-run. Scope: Typed goal constraints and rule-based task templates, real LangVision graph IR. Acceptance: Plan preview, validation, deterministic test and refusal for unsupported capabilities. LangVision need: LV-02 scoped goal ports. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V06.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V07 — Selectable local model adapter

```text
Act as the distinguished-engineer implementer for V07 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V07 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver models probe --url http://127.0.0.1:11434/v1. Scope: Typed OpenAI-compatible adapter, fake by default, explicit opt-in local endpoint and timeouts. Acceptance: Offline fake path CI; local probe opt-in; no implicit internet or vendor token. LangVision need: LV tool/model node adapter. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V07.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V08 — Graph adaptation during planning

```text
Act as the distinguished-engineer implementer for V08 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V08 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver plan "Compare sources" --show-mutations. Scope: Generate structured candidate graph and diff; validate with LV; no running revision mutation. Acceptance: Reproduce before/after, preserve pin/hash, malformed prompt cannot add grant. LangVision need: LV-04, LV-05. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V08.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V09 — Execution timeline and cancellation

```text
Act as the distinguished-engineer implementer for V09 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V09 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver run fixtures/research-goal.json --trace. Scope: Stream redacted node events, budgets, cancellation with timeout; offline fixtures. Acceptance: Real LV trace, run id, cancel test; no side effect after cancellation. LangVision need: LV-06, LV-07. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V09.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V10 — Multi-model routing with bounded budgets

```text
Act as the distinguished-engineer implementer for V10 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V10 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver run fixtures/research-goal.json --model-profile fixture. Scope: Add task-aware profile routing local/fake, fallback rule, accounting. Acceptance: Budget denial and no cloud fallback verified; node profile visible. LangVision need: LV trace metadata. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V10.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V11 — First authentic adaptive-agent showcase

```text
Act as the distinguished-engineer implementer for V11 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V11 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver demo adaptive --engine langvision. Scope: Package a reproducible usable goal->plan->execute->trace journey with actual LV. Acceptance: Pinned real run, no claims of new skills or self-evolution; P1 demo and acceptance. LangVision need: LV-01..07 scoped; LV-17. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V11.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V12 — Create skills as data packages

```text
Act as the distinguished-engineer implementer for V12 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V12 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver skills create --from fixtures/goal.json. Scope: Generate structured skill metadata/references and deterministic tests; no code execution. Acceptance: Manifest hashes, provenance, invalid skill rejected; export reusable skill. LangVision need: LV-09 minimal. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V12.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V13 — Research on approved domains

```text
Act as the distinguished-engineer implementer for V13 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V13 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver research --fixture fixtures/known-sources.json. Scope: Add offline source extractor; then allowlisted HTTPS fetching with explicit consent and hardened redirects. Acceptance: Offline path first; SSRF/DNS rebinding/redirect negative tests prior to network enable. LangVision need: LV-10 policy hooks. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V13.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V14 — Sandbox availability and deny demonstration

```text
Act as the distinguished-engineer implementer for V14 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V14 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver sandbox doctor. Scope: Add verified executor capability report; no generated-code exec until isolation independently tested. Acceptance: Unsupported OS reports unavailable, does not fallback; red-team fixtures. LangVision need: LV-08 executor boundary. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V14.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V15 — Safe generated-node candidate in quarantine

```text
Act as the distinguished-engineer implementer for V15 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V15 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver nodes build --fixture fixtures/node-request.json. Scope: Generate restricted adapter source, package digest, unit tests, execute in verified isolated sandbox only. Acceptance: No host import; malicious candidate denied; test outputs and digest visible. LangVision need: LV-08 isolated node executor. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V15.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V16 — Approvals and revocation

```text
Act as the distinguished-engineer implementer for V16 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V16 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver capabilities inspect --workspace sample. Scope: Implement trusted grant broker, preview exact actions, approve/revoke in console for local sandbox. Acceptance: Permission forged by graph fails; expired/revoked tokens rejected; audit. LangVision need: LV-10, LV-17. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V16.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V17 — Capability acquisition end-to-end

```text
Act as the distinguished-engineer implementer for V17 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V17 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver demo acquire --engine langvision. Scope: Demonstrate missing tool->generated candidate->tests->approved execution->reusable skill. Acceptance: Consent can be denied safely, no untrusted host exec, reproducible trace. LangVision need: LV-08..10. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V17.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V18 — Baseline/candidate comparable evals

```text
Act as the distinguished-engineer implementer for V18 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V18 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver eval fixtures/eval-suite.json. Scope: Run same fixture suite and budget across two pinned LV graphs. Acceptance: Report quality/cost/latency; sealed result schema; no optimizer-written score. LangVision need: LV-11. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V18.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V19 — Bounded candidate search

```text
Act as the distinguished-engineer implementer for V19 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V19 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver evolve --max-candidates 3 --fixtures fixtures/eval-suite.json. Scope: Implement 2–3 deterministic topology/profile variants; tie-breaker and upper bounds. Acceptance: Search archive and scoring; no budget escape; negative candidate case. LangVision need: LV-11. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V19.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V20 — Held-out selection and rollback

```text
Act as the distinguished-engineer implementer for V20 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V20 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver evolve --promote-if-better --dry-run. Scope: Separate search/validation/holdout; implement CAS pointer and rollback, manual promotion default. Acceptance: Overfit candidate rejected; stale CAS fails; pin preserved. LangVision need: LV-12. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V20.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V21 — Real evolution showcase

```text
Act as the distinguished-engineer implementer for V21 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V21 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver demo evolve --engine langvision. Scope: Show comparison/diff/score/archive and optional approved promotion of a graph. Acceptance: End-to-end evaluation on real LV; independent holdout remains sealed. LangVision need: LV-11, LV-12. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V21.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V22 — Persistent local experience catalog

```text
Act as the distinguished-engineer implementer for V22 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V22 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver library list. Scope: Add SQLite durable catalog for graphs/skills/runs with migrations and content hashes. Acceptance: Restart persists candidate archive; corrupt DB yields safe error, export; no credentials stored. LangVision need: LV-13 pins. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V22.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V23 — Reusable graph selection

```text
Act as the distinguished-engineer implementer for V23 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V23 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver library recommend --goal "Compare sources". Scope: Retrieve stored approved templates with provenance; avoid automatically trusting arbitrary retrieval. Acceptance: Related goal reuses graph; unrelated/poisoned entry rejected with rationale. LangVision need: LV-13 registry. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V23.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V24 — Invalidate and roll back learned skills

```text
Act as the distinguished-engineer implementer for V24 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V24 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver library revoke --id DEMO_ID. Scope: Add invalidation, deletion and migrations plus recorded replay and trusted pinning. Acceptance: Revocation prevents fresh run; old run artifact remains auditable; deletion works. LangVision need: LV-13. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V24.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V25 — Cumulative learning showcase

```text
Act as the distinguished-engineer implementer for V25 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V25 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver demo remember --engine langvision. Scope: Two related goals plus process restart demonstrate retrieval and reuse. Acceptance: Measurable reuse; provenance and limitations displayed; P4 gate. LangVision need: LV-13. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V25.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V26 — Planner-of-planners as data

```text
Act as the distinguished-engineer implementer for V26 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V26 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver meta propose --fixture fixtures/meta-task.json. Scope: Represent decomposer/router/verifier topology as safe candidate graph; no code/policy changes. Acceptance: Schema and permission-denial; compare 2 strategies; trace explicit. LangVision need: LV-14. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V26.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V27 — Outer-loop bounded meta-search

```text
Act as the distinguished-engineer implementer for V27 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V27 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver meta evaluate --max-iterations 2. Scope: Candidate metadata search with separate frozen evaluator and strict recursion/cost ceilings. Acceptance: Capped execution, cancel, failure rollback, authority graph invariant. LangVision need: LV-14. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V27.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V28 — Meta-evolution usable showcase

```text
Act as the distinguished-engineer implementer for V28 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V28 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver demo meta --engine langvision. Scope: Show self-planner structural change approved on held-out suite. Acceptance: No authority growth; reproducible ablation, selection and rejection. LangVision need: LV-14. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V28.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V29 — Read-only local desktop shell

```text
Act as the distinguished-engineer implementer for V29 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V29 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: cd desktop && npm run tauri dev. Scope: Add Tauri app shell showing earlier artifacts; responsive UI with mocked local IPC. Acceptance: Linux/macOS/Windows dev shell as supported; no risky permissions. LangVision need: LV-16 read-only API. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V29.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V30 — Real desktop->Python sidecar handshake

```text
Act as the distinguished-engineer implementer for V30 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V30 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: xp-evolver doctor --desktop. Scope: Implement authenticated process spawn/IPC, protocol version pin and shutdown. Acceptance: Crash/restart/IPC abuse test, local-only no exposed unauthenticated server. LangVision need: LV-15, LV-16. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V30.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V31 — Live graph and evolution controls

```text
Act as the distinguished-engineer implementer for V31 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V31 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: Desktop: open demo, run, inspect trace, compare candidate. Scope: Real graph read/write actions via trusted broker, trace timeline, revoke/rollback. Acceptance: Interactive journey A/C/D; no action without approval; UI negative tests. LangVision need: LV-16 stream. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V31.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V32 — Approved browsing and consent UI

```text
Act as the distinguished-engineer implementer for V32 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V32 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: Desktop: approve a specific read-only domain and research. Scope: Browser adapter isolated profile, domain scoped consent, result provenance. Acceptance: SSRF/prompt injection denied and user-visible; no default network. LangVision need: LV-10 and browser capability. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V32.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V33 — Scoped native desktop action adapters

```text
Act as the distinguished-engineer implementer for V33 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V33 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: Desktop: read then edit a user-approved temporary file. Scope: Implement OS-specific supported subset, deny unsupported; show action diff and approval. Acceptance: Platform-specific mocked/real tests, no broad keyboard/shell fallback. LangVision need: LV-15, LV-17. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V33.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V34 — Packaged preview release per platform

```text
Act as the distinguished-engineer implementer for V34 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V34 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: Install a CI-produced unsigned preview build on each OS. Scope: Cross-platform build/installed smoke, platform capability matrix, config migration. Acceptance: Preview is clearly not signed production release; installer runs/uninstalls. LangVision need: LV-15, LV-16, LV-18. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V34.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

### V35 — Production release evidence and approval

```text
Act as the distinguished-engineer implementer for V35 only. Read AGENTS.md, NEXT_TASK.md, STATUS.md and the V35 section of docs/delivery/VERTICAL_SLICES.md. Preserve all previous working demos. Target user-visible action: Verify release archives and installed app end-to-end. Scope: Build-once, SBOM, signed/notarized packages, TestPyPI exact identity, manual promotion. Acceptance: Real 3-OS evidence and security release checklist; signed or explicit blocker; no fake green. LangVision need: full supported LV contracts. Implement the smallest coherent end-to-end increment, split safely into a named substep if necessary. Include positive/negative and relevant security tests. Run the new demo and baseline smoke, record results and environment in docs/evidence/slices/V35.md, update STATUS.md and NEXT_TASK.md, then stop. Default no paid model, unapproved network or privileged actions.
```

