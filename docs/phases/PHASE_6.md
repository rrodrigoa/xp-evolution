# Phase 6 — cross-platform desktop MVP, product experience, build and release

> **V2 delivery ordering:** This file describes the **end-state requirements** for Phase 6, not the work to attempt in one Codex turn. Implement incrementally using [`docs/delivery/VERTICAL_SLICES.md`](../delivery/VERTICAL_SLICES.md), [`SLICES.json`](../../SLICES.json) and [`NEXT_TASK.md`](../../NEXT_TASK.md). Preserve the previous working demo after every substep.


**Outcome:** A usable desktop agent on Windows, macOS and Linux, with visual evolving graphs, local-first models, consent-based capabilities, observable execution, persistence and reproducible installers. Ship Python SDK/CLI to PyPI and desktop binaries through signed/verifiable releases **only after every platform's gates pass**.

## Scope boundaries for shipping

Must ship: natural-language goal and plan review; dynamic LangVision graph/trace viewer; model profiles including Ollama-compatible local; browser research on approved sites; sandboxed tool authoring and re-use; skill library/revision diff; candidate evaluation and approval; workspace-scoped local files; real runtime pause/resume; per-tool permissions and audit; start/stop/diagnostics; secure installer/update path.

Native desktop automation: support common constrained read and user-approved write/interaction on each tested OS; **do not** advertise arbitrary all-app control. Unsupported Wayland or Accessibility/permission configurations must produce explicit refusal and user guidance, not unsafe injection.

## Work breakdown

1. **Desktop shell:** Tauri 2 with TypeScript strict React UI, Rust trusted broker. Support Windows 11, macOS current supported version Intel/Apple Silicon where feasible, Linux mainstream supported distro(s) with X11/Wayland matrix. Declare exact versions after testing; don't guess universal compatibility.
2. **Process lifetime:** bundle version-pinned Python runtime/sidecar with reproducible build; supervise startup/shutdown/crash/restart, no zombie/port reuse, per-launch auth. Tauri capability permissions scoped per window; no direct eval/file shell APIs in renderer. Prefer IPC over exposed localhost service; audit all Rust commands for authorization.
3. **Onboarding:** first-run privacy summary, sandbox backend check, model endpoint opt-in/test, workspace selection, per-OS Accessibility consent guide, browser profile isolation, resource budgets. Fail closed for capabilities without available isolation.
4. **Graph canvas:** reuse/embed LangVision visual graph where feasible; view candidate/incumbent graph side by side, animated node status, hover diagnostics, typed ports, diff, version history and lineage. UX must indicate paused/awaiting approval/rejected and exact spend.
5. **Execution center:** goal chat, structured task plan, streaming trace logs, model tokens/cost, memory/skill references, review of generated skill/tool source, approvals, stop/resume, manual rollback, diagnostic export with redaction.
6. **Capabilities UI:** scoped allow/deny, one-time/expiring approvals, risky action preview, external network domain list, sandbox mode and credentials handling. Grant audit and revoke always reachable.
7. **Cross-platform adapters:** Windows UIA with broker and accessibility handling; macOS Accessibility/Apple Events with entitlement/permission checks; Linux AT-SPI/X11 where supported. Use Playwright for websites (not general desktop). Avoid unapproved clipboard, keyboard injection and global screenshots.
8. **Persistent storage & upgrades:** DB migrations, backup/export/import, user-controlled deletion, pin exact running artifacts through update, rollback for failed migrations, disk quota & low-space behavior.
9. **Testing:** unit, TypeScript React component tests, Rust unit/integration tests, IPC contract tests, Playwright desktop E2E, release-installed smoke tests on Windows/macOS/Linux. Include accessibility, DPI, screen resizing, multiple user sessions, permission denial, offline model, sandbox unavailable, resume after crash, corrupt DB and no telemetry by default.
10. **Observability/UX:** local redacted traces, no default external telemetry; opt-in error reporting, support bundle without secrets, export readable run manifest and cost accounting. UI warning when using cloud models or granting external actions.
11. **Packaging:** Python pure wheel + sdist; Tauri platform installers per OS. Validate code signing for Windows and macOS, Apple notarization/stapling as applicable, Linux checksum/package signing strategy; enumerate operator-owned signing credentials. CI PR builds test unsigned packages, release builds require credentials/approval and attestation.
12. **Release governance:** protected `main` and `v*` tags, GitHub environment `testpypi`, `pypi` (with human reviewer), `desktop-release` (human reviewer); trusted publishing OIDC; pipeline reuses exact artifacts; SBOM/provenance, release notes and documented support/security policy. No tag created or publication attempted automatically without operator readiness approval.

## Required end-to-end user journeys

A. **Research:** user enters goal, approves browser domains, plan synthesizes research+verification graph, executes, cites sources and shows run trace.

B. **Capability acquisition:** task lacks specialized adapter, proposes/reviews new tool, runs safely in sandbox, displays diff/negative tests, requests explicit grant, re-runs original task and saves verified skill.

C. **Evolution:** user compares v1/v2, sees independent evaluation across held-out tasks and graphs, promotes improved variant (or learns why inconclusive), rollback works.

D. **Persistent transfer:** restart desktop, open a new but related task, reuse pinned prior skill/graph, shows provenance, savings/quality metrics.

E. **OS interactions:** scope a permitted test workspace/application, request one action, show confirmation/approval on each platform, safely execute and undo/compensate when possible. Unsupported OS adapter refuses cleanly.

F. **Safety:** malicious web content attempts to steal a fake secret, inject permissions, modify tool schema, or flood output; trusted broker/sandbox stops with visible incident ID and no exfiltration.

## Phase 6 cross-platform acceptance matrix

| Layer | Windows | macOS | Linux |
|---|---|---|---|
| Python SDK/CLI wheel install & tests | Required | Required | Required |
| Tauri app native build and launch | Required | Required | Required |
| Embedded Python sidecar auth/process lifecycle | Required | Required | Required |
| LangVision graph live stream & checkpoint/restart | Required | Required | Required |
| Browser tool in isolated profile | Required | Required | Required |
| Generated code sandbox security proof | Required to **enable** feature; else disabled + documented limitation | Same | Same |
| Scoped native OS adapter (tested subset) | Required | Required | Required |
| Installer from release artifact verifies & uninstalls | Required | Required | Required |
| Signing/notarization as applicable | Release gate | Release gate | Release policy |
| No default telemetry/paid API | Required | Required | Required |

For sandbox capability if a platform cannot safely enable it, do not mislabel full parity. The general desktop MVP can ship with that feature explicitly unavailable on a platform only if the release support matrix, UX and operator approval call out the limitation; otherwise hold that platform's full-capability release.

## Gate: MVP SHIP decision

- [ ] Journeys A–F pass in clean installed builds on all supported OS targets with test evidence (logs/screenshots/release hashes), not just dev server.
- [ ] ≥90% owned Python branch coverage; ≥95% security, graph and evolution critical modules; TS/Rust coverage targets set/enforced based on credible tools; all capability security branches explicitly tested.
- [ ] No known high/critical unresolved vulnerability, release signing/supply-chain approvals, SBOM, dependency audits and verified artifact hashes.
- [ ] Dependency contract matrix for LangVision version actually installed and verified; schema migrations and Chronusphaera regressions pass upstream.
- [ ] Offline local-model scenario works with user's OpenAI-compatible endpoint; paid endpoints optional and nonrequired for CI.
- [ ] `release-readiness.md` includes complete manual configuration/approval and actual build verification artifacts; app is not described as production-safe if sandbox validation unavailable.
- [ ] Release tag matches Python/desktop versions, build-once/test/promote, TestPyPI package identity verification, PyPI OIDC, desktop GitHub release and genuine installer signing/notarization performed by authorized actor.
