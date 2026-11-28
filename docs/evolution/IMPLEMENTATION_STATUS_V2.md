# V2 integration status

Baseline: `c34759cc4357632c75810ccca021b717264ee10d`.
Input: `C:\Users\rrodr\Downloads\evolution\xp-evolution-main-cumulative.patch`.
The destination was clean at the pinned baseline. The cumulative patch passed
`git apply --check --unidiff-zero` and was applied once, without resetting history.
The downloaded ZIP is an overlay, not a complete repository. Downloaded inputs
remain unchanged. No commits, pushes or autonomous promotions were performed.

## Verified integration (26 November 2026, ongoing)

- Patched Node 24 production build passes. Vite bundle-size warning remains.
- Initial cumulative suite: 339 tests, 299 passes, zero failures, eight skips,
  32 TODOs. This is not a completed acceptance gate.
- Browser smoke reproduced the obsolete Plan/Code selector failure. Assertions
  now check automatic intent, absence of the selector and the approval notice.
  The revised disposable-service browser smoke passes.
- Compact graph draft transformation now provides a read-only answer exit, gated
  on a host-generated read-only entry binding. Code-mode cannot select that exit.
  Both focused compact graph tests pass. Existing pinned revisions are unchanged;
  migration/activation of existing graphs still requires verification.
- New production `better-sqlite3` on-disk test passes: additive migration preserves
  existing data, saved versus active skill revision, immutable execution pins,
  stale CAS rejection, backup, reopen and integrity check. This does not establish
  populated production database migration acceptance.

Additional integration and measured checks after the initial patch:

- Native workspace tools now use per-folder leases, explicit selection when
  ambiguous, exact revision approvals and independent write rights. Real Windows
  browser removal/re-addition preserves files and grants nothing implicitly.
  Real ConPTY tests pass for root revocation, project replacement and expiry.
  The complete NTFS/alias/stale-approval acceptance matrix remains open.
- Default and compact graph factories have host-selected read-only intent paths.
  Actual Inkling reproduced a complementary-task classification error; revised
  classification instructions and structured output classify the original Tetris
  request as implementation. A cold/contended request also reproduced the 30s
  classifier timeout. The bounded timeout is now 120s and unavailable classification
  is reported separately from an ambiguous user request. Existing pinned graphs
  are not silently rewritten.
- Real HTTP/SSE dispatch reproduced selection of an unrelated visible tab, which
  could revoke the test folder on project switch. Dispatch now waits for a matching
  visible project. The same protected integration check fails against Git baseline
  c34759c and passes against this candidate. See
  `evidence/harness-v2/ui-dispatch-negative-control.json` (M2-05).
- Persisted model usage totals include failed/canceled requests and pre-graph intent
  inference, independent of history pages. Unknown counters stay unknown; cached
  input is not added twice. Configured seeds now reach the OpenAI-compatible wire.
- Observed llama.cpp per-slot allocation constrains memory and Code Mode result
  budgets. A requested 1M context alone cannot expand them. The operator GGUF was
  independently hashed: e64276656f072e9b2197a61723667cbdb71da66a716ffd966e572c21088f3cd3.
  Its metadata declares context_length 1048576; this is not allocation/performance
  proof. Actual 32768 allocation is recorded in
  `evidence/harness-v2/runtime-1795752282719.json`.
- Multiple disposable services exposed duplicate model startup/resource contention.
  The model manager now checks its actual loopback port before spawning, latches
  concurrent startup and honors cancellation during that check. Only test-owned
  duplicate processes were stopped. Unrelated model services were preserved.
- Built-in skill snapshots now freeze even an empty run and validate stored body
  hashes. Host source attribution cannot be forged by a graph resource's kind.
- Tool-outcome events are captured during actual dispatch and all receipts are
  backfilled in bounded pages, independent of the 39-observation diagnosis window.
  A native SQLite test retains all 120 outcomes. Evidence records have typed JSON
  schemas, immutable conflict checks and credential/raw-payload rejection.
- A 530-message real browser fixture checks responsive chat at 1024, 1440, 1920
  and 2560px, scrollable long code, two-way cursor paging, deduplication and bounded
  rendered history. It reproduced Jump Latest intercepting the newer-history
  control; CSS placement was repaired. Project switches and jump-latest now abort
  stale history fetches. Full SSE/anchor/cancellation acceptance remains open.
- Actual TLC first rejected the supplied Boolean state assignments. Corrected
  specification passes (25 distinct states, depth 12); an intentionally unsafe
  promotion variant fails invariant checking with a retained counterexample.
  This proves the bounded specification, not runtime phase correspondence.
  See `evidence/harness-v2/formal/run-aig4iC/verification.json`.
- Last complete Windows-enabled regression run before subsequent additions:
  363 tests, 330 passed, zero failed, four skipped, 29 TODO. Newer focused tests and
  browser checks also pass. Latest strict gate: four passed, zero failed, 28 TODO;
  its nonzero exit is intentional. Do not count TODOs as successful acceptance.

## Latest follow-up evidence (ongoing)

- Latest complete Windows regression: **389 cases, 360 passed, zero failed,
  three skipped, 26 TODOs**. Flags: `LANGVISION_TEST_CONPTY=1`,
  `LANGVISION_DOCKER_TEST=1`, `LANGVISION_TEST_WEB_BROWSER=1`,
  `LANGVISION_TEST_PROTECTED_PYTHON=1`; command `npm test` from `standalone/`.
  Phase browser controls also pass. Expanded strict gate: **seven passed, zero
  failed, 25 TODO, no skips**, intentional exit 1; 79.87 seconds. It reruns actual
  browser/native checks and populated migration rather than trusting cached receipts.
- `CODE-01` and `CODE-02` now have real browser assertions backed by the actual
  native tool host: twelve declared reads, eleven dispatched, ten completed,
  one missing-file failure, and the final action unused. Formatting preserves
  literal/comment/template contents; the stored request and clipboard API input
  remain original. Windows converts clipboard LF to CRLF, so exact bytes are
  provided and independently verified through Download original source.
  Receipt: `evidence/harness-v2/browser-FBLyjO/code-01-02.json` (18 assertions).
- History browser checks now also retain the visible plain-message anchor,
  cancel a delayed real history response on reload/switch, and display actual
  saved-v5-graph publication through service SSE. This is a deterministic transport
  fixture, not model execution. Full grouped-tool/late-stream/byte-limit coverage
  remains open under `CHAT-02`.
- `MIGRATION-01` passed on actual copied populated data: original 2,061 messages,
  ten graph versions and 67 resolved reviews, plus one deliberately paused
  LangGraph approval fixture. Migration and baseline rollback preserve 2,062
  messages, ten graph versions, 68 reviews, 1,061 primitive calls and 4,766 audit
  rows. No folder grant survives restart and no pending action executes.
  Both Node 24 builds and real browser pending cards passed. Original files were
  read-only and rechecked. Receipt: `evidence/harness-v2/migration/verification.json`.
- Protected completion is now configured in `server/index.js`. An operator pins
  `tetris-behavior-v1` to a new conversation and an explicitly granted folder;
  arbitrary runners, retroactive requirements and self-certified receipts are
  rejected. Host assertions run outside network-isolated Python candidates. The
  exact evaluator hash, workspace digest and lease identity bind each report.
  Reports/artifact metadata persist in native SQLite and feed Historia; revoked
  leases cancel containers. Historical positive control passes 40 cases / 529
  assertions, and edited fake-success source fails. This is **not fresh M0 proof**
  or complete isolated Graph Lab/adversarial acceptance.
- A missing protected suite now prevents publication through the existing native
  LangGraph repair backedge, bounded by its existing model budget. No second
  production workflow engine or model capability was added. A host-only bounded
  source snapshot also populates run manifests; unknown/ungranted snapshots stay
  explicitly unavailable rather than invented.
- Actual Stop now cancels pending review rows and prepared operations; late
  approval cannot revive them. Conversation APIs expose actual runtime busy state
  and SSE clears it after controller cleanup. Initialization failures preserve
  the single submitted user message and mark its existing turn failed.
- Task progress now supports narrow, revision-CAS status updates. The host retains
  unchanged titles and completed evidence, validates the complete resulting plan,
  and persists immutable revisions. Native SQLite tests reject stale updates and
  forged verification evidence. Existing full-snapshot requests remain supported.
- Evolution phase controls now persist teacher default, audited operator kill/reset
  and CAS. Kill aborts in-flight learner work and disables shadow evolution;
  a late inference response cannot stage a candidate. Learner inference now has
  persisted model trace attribution. No independent phase-gate adapter is installed,
  so supervised/autonomous advancement remains denied. Browser stop/reset, denied
  re-enable/advancement, stale CAS, persisted audit and default teacher checks pass
  (`evidence/harness-v2/browser-b8gbjl/phase-controls.json`). M3/M4 autonomy gates
  remain open.
- Fresh attempts 09 and 10 failed: repeated schema discovery, then repeated task
  updates without implementation. Neither produced a game candidate. Attempt 08
  timed out with a placeholder renderer. All remain failed evidence. Attempt 11
  uses the default saved graph, unchanged original prompt, visible Edge, one fixed
  Inkling runtime, no operator implementation repairs, and protected completion.
  Its declared acceptance deadline is 45 minutes. It is not yet a pass.

## Required continuation

Latest operator steering and follow-up:

- Audit evidence tied the reported grant loss to the one-hour expiry. Earlier
  cross-tab project switches also revoked unrelated live grants. New explicit
  service-session grants last until revocation or restart; the one-hour option
  remains supported and still aborts expired leases. No existing grant is silently
  renewed. UI shows duration/expiry and refreshes actual access. Project switches
  revoke only the previous project of that page, rather than every tab's grant.
  Real browser tests exercise a second tab, both durations and revocation.
- The operator's active `agent-4081179a-6546-4280-b93d-bdd0a8e7f31c@2` retained its
  50-call no-progress limit through the idle service update. New compact drafts
  also use 50. The separate identical-action guard remains bounded. The service
  update was performed only after confirming zero active executions/reviews/grants.
- Latest complete suite before further lifecycle/guardian additions: **393 cases,
  364 passed, zero failed, three skipped, 26 TODO**. Subsequent focused tests pass;
  another complete run remains necessary after those additions.
- The new guardian owns a native Windows job with no breakaway flags and verifies
  zero active processes. Three actual Windows tests cover background children,
  natural parent exit and guardian crash. Twelve of fourteen terminal integration
  cases pass, with two declared live/operator skips, and no AttachConsole errors.
  A pinned per-instance node-pty adapter releases ConPTY handles without its racy
  process-enumeration helper; no dependency files are edited. Native source is
  captured/hashed, temporary compiler files remain in repository test/data paths,
  and the original tool/grant/approval path remains authoritative.
- Evidence reference checks now reject missing/cross-project/cross-run records and
  tool outcomes inconsistent with actual native receipts/spans. Project purge and
  AI-history clear remove bodies/candidates and retain hash tombstones. Deleted
  projects and purged IDs cannot be restored by late callbacks. Bounded cursor
  queries support run/case/graph/node/tool/time/reviewer filters; CLI defaults to a
  compact projection. Initial failure and actual approval-resume correlation have
  native runtime tests; unknown reconstructed metadata is explicitly marked.
- Fresh attempt 11 failed on missing finish fields; attempt 12 kept its session
  grant and wrote pieces/board modules, then emitted five identical `return null;`
  programs with zero tool operations. It failed independently of the 50-call
  window. Code Mode now rejects null no-ops/entirely unused manifests immediately
  with an actionable CODE_NO_ACTION receipt; legitimate schema reads remain valid.
  Neither attempt passed M0. No operator-authored implementation repair was made.

The source handoff remains authoritative for scope, subject to operator and
repository constraints. All 32 named cases remain present in
`harnessAcceptance.todo.test.js`; 26 remain TODO in the latest full regression run.
Do not delete TODOs or substitute reference-unit results for native
or live acceptance. Complete issues 1–12 and milestones M0–M5 with independent
evidence, keeping teacher mode and promotion fail-closed until reviewed phase
gates pass. In particular, multi-root leases, observed allocation budgets,
protected completion integration, real isolated evaluation, complete lifecycle
telemetry and promotion/rollback remain unfinished integration work.

Fresh original-prompt Tetris attempts are saved under `.integration/tetris-acceptance`
and `.integration/v2-live-tetris-*.log`. They include classification failure,
revocation, inference reset and an explicitly interrupted partial-offload baseline.
None of those attempts passed M0. A new full-GPU, single-runtime original-prompt run
is ongoing; do not describe it as passed until the external behavior and Windows
ConPTY checks finish. No implementation files have been operator-repaired in these
fresh attempts.

M1 is partial: source/tool/model/workspace manifest identity and outcome coverage
improved, but reference/retention/purge policy, complete lifecycle coverage and the
predeclared 20-success/20-failure teacher corpus remain unfinished. M2's complete
protected completion integration, adversarial external oracle and consolidated
isolated Graph Lab evaluator remain open. M3–M5 must remain gated until independently
measured preceding gates pass. Formal runtime correspondence, final source
ZIP/direct diff/hash manifest and second clean
patch-application verification also remain required. No push or publish.
Use copied/disposable databases and grant roots only inside this repository.
Retain all original invariants and exclusions, including no training or alternate
models, no implicit grants, and no autonomous active graph modification.

Final source ZIP, cumulative baseline patch, SHA manifest, complete evidence index
and final handoff have not yet been regenerated for V2. Release is not accepted.
