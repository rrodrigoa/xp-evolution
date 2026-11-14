# XP Evolver V2 â€” implementation ledger (observed state only)

## Current product

- V36 verified the XP Evolution standalone import and rename. Run `npm run launch`
  with Node.js 24 and open the app on port 8780.
- The Python `xp-evolver demo` still runs offline. See
  [V36 evidence](docs/evidence/slices/V36.md) for the test and browser results.
- V37 Windows terminal is blocked on independent Windows PowerShell containment.
  See [ADR-009](docs/architecture/ADR-009-windows-terminal.md).

## Previous workbench ledger

**Archive state:** The code bundle includes a runnable **offline synthetic graph-evolution demonstration** (`V00`), draft graph validation and candidate staging CLI (`V01/V02` groundwork), plus tests and a detailed 36-slice roadmap. It does **not** contain a real LangVision executor, autonomous AI/LLM, sandboxed generated code, desktop application or signed releases.

## Coding-first MVP
Current milestone: C01
Latest working demo: python -m xp_libs_evolver models --ollama (Ollama integration)
Execution modes verified: [offline fake only, Ollama]
Last user-verified demonstration: Ollama probe returns 15 models
Blocked upstream LangVision contracts: [none]
Next deliverable: C02 - First genuinely useful local coding POC (file patch approval)
\n## Current pointer

- **Latest packaged runnable demo:** `python -m xp_libs_evolver demo --out .evolver-demo/first` (offline toy mutation + score).
- **Verified slices:** V00â€“V33, including scoped native note editing on Windows. See `docs/evidence/slices/`.
- **Windows workbench:** The portable executable passed native programmatic checks for project chats, agent editing, and two live Qwen 3.6 tasks. See `docs/evidence/windows-workbench.md` and `desktop/README.md`.
- **Open release slices:** V34 Windows installed preview verified, Linux/macOS pending. V35 local evidence complete and production release blocked. See `NEXT_TASK.md` and `docs/evidence/release-readiness.md`.
- **Last human-verified user demo:** NOT RECORDED. Codex must run and record on the actual target development machine.
- **Model/API costs by default:** zero calls. `SLICES.json` is the ordered target roadmap.
- **LangVision integration:** V04 audited the local checkout. V05 recorded a native run ID and node trace from that checkout.

## Phase status and product value

| Phase | Status | Functional user demo target |
|---|---|---|
| P0 â€” immediate POC, adapter baseline | V00â€“V05 verified locally; phase gate open | `xp-evolver demo --engine langvision` |
| P1 â€” adaptive goals/execution | V06â€“V11 verified locally; phase gate open | `xp-evolver demo adaptive --engine langvision` |
| P2 â€” generated skills/capabilities | V12â€“V17 verified locally; Windows Docker Desktop isolation; phase gate open | `xp-evolver demo acquire --engine langvision` |
| P3 â€” evaluation/evolution | V18â€“V21 verified locally; phase gate open | `xp-evolver demo evolve --engine langvision` |
| P4 â€” persistence/reuse | V22â€“V25 verified locally; phase gate open | `xp-evolver demo remember --engine langvision` |
| P5 â€” meta-planner optimization | V26â€“V28 verified locally; phase gate open | `xp-evolver demo meta --engine langvision` |
| P6 â€” cross-platform desktop release | Windows preview installed and verified; Linux/macOS and signing gates open | Windows NSIS preview and installed smoke |

## Evidence requirements

Each `docs/evidence/slices/Vxx.md`: UTC timestamp, git commit/dirty state, command run/output, test result and actual coverage (or NOT RUN), demo mode, artifact hashes, changed user capability, negative/security checks, blockers and next micro-step. Copy `docs/delivery/EVIDENCE_TEMPLATE.md`. Do not mark a future slice verified without the code and demo actually running.

## Session history

- 2026-11-11 â€” V2 archive assembled from original blueprint. Synthetic offline POC source and tests included; **initial packaging validation is separate from user-machine validation**. Actual baseline results, if any, are in `docs/evidence/package-baseline.md`. No LangVision/desktop phase declared complete.
- 2026-11-12 UTC â€” V00â€“V33 verified in recorded local scope. Windows unsigned preview installed, ran and uninstalled. Local release tests passed with 93.56% aggregate branch-aware coverage. Linux/macOS installed evidence, signing, TestPyPI identity and publication approval remain pending.
- 2026-11-12 UTC â€” The Windows-only portable workbench passed its direct-executable smoke with two projects, three chats, a saved agent revision, two mock MCP tools and a second agent using persisted chat history. The offline Python suite passed 278 tests with 91.26% aggregate branch-aware coverage.
