# Release verification — xp-evolution — 24 November 2026

Status: runnable V10 integration candidate. **Release acceptance is incomplete.**
Recovery work against `9a995d3` is in progress on 1 December 2026. Current results
and remaining mandatory gates are in [RECOVERY_ACCEPTANCE_MATRIX.md](docs/RECOVERY_ACCEPTANCE_MATRIX.md).
Latest native-enabled recovery regression: **475 cases, 448 passed, 0 failed,
3 skipped, 24 TODO**. The operator-requested unlimited execution policy (`-1`)
and a real captured source-projection repair are verified; autonomous Tetris
acceptance is still running and is not claimed as passed.
Read REMAINING_GAPS.md before deployment or any production-ready claim.

V2 work is in progress on 26 November 2026. The V10 results below are historical;
current V2 integration, measured checks and open gates are recorded in
[IMPLEMENTATION_STATUS_V2.md](docs/evolution/IMPLEMENTATION_STATUS_V2.md).
The latest complete Windows-enabled V2 regression run has 393 cases: 364 passed,
zero failed, three skipped and 26 TODOs. These include six passing named acceptance
cases. The expanded strict gate, including populated migration/rollback, reports
seven passes, zero failures and 25 TODOs (intentional exit 1). No V2 release-readiness claim or phase
promotion is authorized by these partial results.

## Inputs and integration

- Clean local clone of upstream `rrodrigoa/xp-libs-langvision` at
  `697ed282745b34f02ff02f82dd585f08b35a59a9`.
- Cumulative input: `C:\Users\rrodr\Downloads\langvision\xp-libs-langvision-ten-stage-upgrade.zip`.
- Existing source checkout and downloaded inputs were read-only. The destination
  already contained deleted tracked files; its Git history and .agents were retained.
  No dirty source checkout was overwritten or moved destructively.
- Reviewed installer modules before executing the text transforms. Corrected broken
  pinned-source anchors, a memory/Code Mode rename conflict and a nonexistent syntax
  test. Rewired V10 around the deliberately excluded V9 training stage. Applied 21
  original-file transforms and 81 non-training overlay files; later repairs are in
  the final direct diff. Original overlays and intermediate builder outputs remain
  under ignored .integration/ for audit.
- Reviewed generated changes, imports and permission paths; production bundling,
  TypeScript checks and runtime tests cover transformed originals. This does not
  replace the independent exhaustive security review listed in REMAINING_GAPS.md.

Builder invocation used the reviewed copy under .integration and confined its
temporary clone to the destination:

```powershell
$env:TMP='D:\Source\Git\xp-evolution\.integration\tmp'
$env:TEMP=$env:TMP
python .integration/xp-libs-langvision-ten-stage/scripts/build_modified_repo.py --repo .integration/pinned --out .integration/output
```

## Executed checks

| Command/check | Result |
|---|---|
| `npm ci --cache D:\Source\Git\xp-evolution\.integration\npm-cache` | Final lockfile installed: 401 packages; 402 audited; zero reported vulnerabilities |
| `npm run build` | TypeScript noEmit check and actual Vite production build passed |
| `LANGVISION_TEST_CONPTY=1`, `LANGVISION_TEST_WEB_BROWSER=1`, `npm test` | 231 tests: 227 passed, zero failed, four skipped |
| `npm run test:skills` | 33 passed, zero failed/skipped |
| `npm run test:code-mode` | 16 passed, zero failed/skipped |
| `npm run test:browser` | Disposable local server and actual hidden Edge smoke passed |
| `tests/live-inkling.mjs` | Real native tool probe passed for Thinking and Coding |
| `tests/live-skill-flow.mjs` | Real Inkling → Code Mode → skills.search/read → completed graph; saved to disk |
| `tests/reopen-skill-proof.mjs` | Saved execution reopened; exact skill hash visible in Historia |
| `tests/model-residency.mjs` | Actual Inkling unload observed; GPU memory released |
| `scripts/discover-sources.mjs` | All nine sources resolved to full pinned SHAs; 637 paths, zero body loads/enrollments |
| `scripts/benchmark-skills.mjs` | 417 recognized-license imports measured; sparse-label quality gate remains open |
| `git diff --check` | Passed after whitespace repair |

Run from standalone/. All npm test entry points preload tests/test-environment.mjs,
which confines temporary files and browser profiles to .integration/test-tmp.
Loopback networking, NTFS junction and ConPTY tests needed execution outside the
restricted tool sandbox; failures caused solely by that restriction were retried
with approved execution. Four optional tests remain skipped, as listed in the gaps.

Type checking covers the existing TS/TSX sources and their imports. Plain JavaScript
is bundled and tested; checkJs is not enabled. Build has a Vite chunk-size warning.
Native terminal cleanup emits node-pty AttachConsole helper errors despite passing
session assertions. Natural-exit and DLL-mode attempts caused lifecycle problems
and were reverted. This remains an explicit release issue; see REMAINING_GAPS.md.
Final native behavior and cleanup diagnostics are recorded in evidence/tests.log.

## Model deployment

- llama.cpp build 12651, commit `f5e6915c2`, Clang 22.1.8, Windows x86_64.
- Executable SHA256: `afacc8866e5a0dd10de8be7515ddef8eade001712574c13b3ad6054cf68dc888`.
- Original model: `C:\Users\rrodr\Downloads\Canvas2\Inkling-2-Mini-UD-Q4_K_XL.gguf`.
- GGUF SHA256: `e64276656f072e9b2197a61723667cbdb71da66a716ffd966e572c21088f3cd3`.
- Both profiles: provider `llamacpp`, alias `inkling-2-mini`, loopback endpoint
  `http://127.0.0.1:18781/v1`, one inference process. The original GGUF was not edited.
- An older local CUDA build rejected `inkling2_loop`; the compatible mainline build
  was copied into .runtime/llama-mainline. No alternate model was substituted.
- Real GPU: RTX 5090 Laptop, 24,463 MiB. Before/after controlled unload:
  `NVIDIA GeForce RTX 5090 Laptop GPU, 17732, 6406` → `NVIDIA GeForce RTX 5090 Laptop GPU, 261, 23877`.
  Full native telemetry and health are in evidence/model-residency.json.
- The low-level model router remains tested but alternate-model residency switching
  was not executed, in accordance with the single-model instruction.

## Migration and security evidence

Graph format v5, immutable activated revisions, saved approval resumption, revocation,
project grants, Code Mode mutation manifests, partial evidence, context isolation,
task-plan revisions and project knowledge CAS remain covered by regressions. Legacy
nodes that attempt direct built-in calls fail closed until migrated to native Code
Mode. External MCP uses the existing connection flow. Catalog skills cannot enable
tools or execute upstream scripts. Preview does not enable a skill.

Native better-sqlite3 tests verify license scope, project isolation, pinned upstream
versions, execution-pinned notes, immediate revocation, notes rollback as a new
revision, index updates, bounded references and retrieval budgets. Budgets now use
a conservative UTF-8 byte bound with overhead, including local/pinned reads; no
claim of exact tokenizer accounting is made. The original experimental SQLite
suite also passes. On-disk reopening confirms fresh database persistence; populated
production upgrade/restore remains an open gate.

Back up the workspace SQLite database, its credential key if present, and projects
data together before migration. Test against a copy; stop the server before bulk
corpus import or dependency reinstall. A source patch is not a database rollback.
Use reviewed project-note revisions for addendum rollback, and restore an approved
database backup for a complete data rollback. Never export raw secrets for review.

## Evidence and artifacts

Full command logs and measured JSON live in evidence/. Screenshots include:

- evidence/screenshots/agent-chat.png
- evidence/screenshots/agent-graph.png
- evidence/screenshots/historia.png
- evidence/screenshots/Agent-skills.png
- evidence/screenshots/Project-memory.png
- evidence/screenshots/Local-models.png
- evidence/screenshots/live-skill-atlas.png
- evidence/screenshots/live-skill-historia.png

The live proof uses public OpenAI gh-fix-ci content at
`49f948faa9258a0c61caceaf225e179651397431`, with retrieved document SHA256
`2e45c71cdf8690b54639c1b7aa6e4401f5db557c45b283e213d4f793cc570661`.
No live tool-receipt success was inferred from skill text or model claims.

Final artifacts are generated by standalone/scripts/package-release.py:

- release/xp-libs-langvision-main-direct.patch — complete direct Git diff against pinned upstream.
- release/xp-libs-langvision-main-modified.zip — complete modified application source.
- release/release-manifest.json — artifact hashes, file inventory and patch-application checks.

Packaging excludes .git, node_modules, databases, credential keys, runtime DLLs,
executables, model weights, downloaded corpora and .env files. The packaging script
applies the direct patch to a second clean pinned clone and compares every resulting
source hash with the ZIP inventory. It does not publish, deploy or upload anything.

## Visible UI acceptance API and Tetris follow-up — 25 November 2026

The local `/api/acceptance` service queues visible composer/Send, exact approval,
Stop and conversation-navigation actions. It never invokes `agent.submit` or grants
folders. The connected page acknowledges actions after using its existing React
controls. Commands wait for a visible page, retain execution correlation, reject
stale reviews and are not replayed after uncertain delivery. UI waits cover async
composer/model initialization and approval-card rendering.

Compact status, filtered numeric model diagnostics and file/test/task receipts
avoid exporting source bodies or provider reasoning. A measured status response
was 1,656 bytes against a 371,839-byte conversation snapshot (224.5× smaller).
This measures payload size, not exact Codex token consumption. CLI and protocol:
`docs/UI_ACCEPTANCE_API.md`; scenario: `docs/TETRIS_ACCEPTANCE.md`.

Implemented runtime repairs include accurate managed-slot context budgeting,
whole-pair transcript compaction, removal of duplicate raw history, explicit
receipt IDs, file-owned change completion, bounded JSON-array composition and
clear schema correction details. Deliberate bounded Code Mode console logs now
reach the next model turn; previously they were retained only in audit output,
leaving logged-only reads invisible to the model. Full leaf bodies remain excluded
unless explicitly selected by the program. Repeated schema discovery and unchanged reads
cannot indefinitely reset progress budgets. A first valid phase plan resets a
budget once; changing its wording cannot extend it. Source writes still require
the existing exact manifest, revision, grant and approval checks.

The supplied Inkling GGUF remains unchanged and serves both roles. Factory
sampling now follows the publisher/quantizer settings: temperature 1, top-p 1,
top-k 0, min-p 0. A one-time migration targets only factory Inkling profiles;
custom profiles and subsequent explicit overrides remain intact. Source:
https://unsloth.ai/docs/models/inkling-2-mini#recommended-settings and the model's
official `generation_config.json`. Numeric wire sampling is available in model
diagnostics. Temporary model-loading HTTP 503 responses wait only on side-effect-
free template/tokenizer operations, remain cancelable, and do not replay tools.

Latest executed application checks:

| Check | Result |
|---|---|
| `npm test` | 272 cases: 264 passed, zero failed, eight optional skips |
| `npm run test:code-mode` | 20 passed, zero failures/skips |
| `npm run build` | TypeScript and production bundle passed; chunk-size warning remains |
| `npm run test:browser` | Chat, Plan/Code, graph Fit and Historia smoke passed |
| Independent generated-game suite | Assisted candidate: 40 passed; fresh original-prompt acceptance tracked separately |
| Real Windows ConPTY game | Assisted candidate: ten play/cleanup checks passed |

Real exact-prompt attempts and follow-up repairs run against local Inkling, not a
fixture model. Earlier failures/timeouts/interruption are retained in
`.integration/tetris-acceptance/`. An approval-card render race was reproduced,
fixed and resumed through the same visible card. Successful writes were preserved.
One native inference timeout followed a long gap in prompt processing; preceding
completed requests measured about 52 generated tokens/sec. This is not evidence
that a whole uninterrupted run met its latency gate.

The generated candidate initially failed independent rotation, multi-line clearing,
plain-rendering and Windows Space tests. The agent repaired geometry and board
clearing through actual approved writes. Forty operator-authored regression cases
are supplied in the candidate, with independent copies outside its grant. The
external contracts also check bag fairness, collisions, scoring, hard/soft drop,
pause, spawn/game over, restart, clock behavior and 80×30 layout. Real ConPTY play
confirmed movement, soft drop, gravity and pause before exposing the Space defect.
The terminal oracle's initial coordinate-parser bug was corrected and tested;
that earlier rotation failure is not attributed to the game.

The assisted delivery subsequently passed the pipeline gate: actual write hashes,
completed tasks, an agent-recorded 40-test successful run, and 40 separate external
contracts. Windows ConPTY passed ten actual play/cleanup checks. This was a repair
conversation, not a first-pass success of the original prompt. Documentation was
then editorially corrected to replace an unsupported historical claim with checked
official source links and to clarify the title-screen behavior; the gameplay was
not changed. A later repeated Windows run exposed redraw flicker/blank capture and
stale title text. The operator's final CLI renderer patch writes and flushes one
frame, erases each shortened line, and avoids a trailing newline. This is a disclosed
post-pipeline source change, not attributed to an earlier model receipt. Forty
independent isolated tests passed again; ten real play/cleanup checks passed at
80×30. Evidence: `.integration/tetris-acceptance/candidate-oracle-1795627996875.json`
and `terminal-tetris-1795627942946/terminal-verification.json` in that directory.
The fresh original-prompt/default-agent gate remains under test.
