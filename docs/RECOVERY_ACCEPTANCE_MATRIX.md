# Recovery acceptance evidence — 1 December 2026

This is the current recovery work record. Acceptance remains incomplete while the
fresh live run and the remaining checks below are in progress. Earlier V10/V2
results and the historical 14/40 failure remain historical evidence.

The agreed base is `9a995d3111e60bfd55a328b6c911412938d98212`. The checkout was
clean before the supplied patch was checked. Compatible sections were applied;
the conflicting multi-root sections were integrated semantically. Inputs under
`C:\Users\rrodr\Downloads\evolution2` were read-only. No root Git reset, commit,
push, graph replacement, training, or alternate provider was introduced.

## Executed checks

Commands run from `standalone/`, using Node **24.14.1**. Temporary test files stay
under `.integration/test-tmp`. Native checks need loopback, ConPTY and NTFS access.

| Check | Observed result | Evidence |
|---|---|---|
| Locked dependency installation, isolated directory | `npm ci`: 401 packages installed | `evidence/recovery/node24-install.log` |
| `npm run build` | TypeScript and production bundle passed; chunk-size warning remains | `evidence/recovery/unlimited-build.log` |
| Full regression, ConPTY + Edge + protected Python + Docker enabled | 475 cases: **448 passed, 0 failed, 3 skipped, 24 TODO** | `evidence/recovery/unlimited-regression.log` |
| `npm run test:browser` | Existing chat, designer, Historia, folder and Code Mode browser cases passed | `evidence/recovery/browser-regression.log` |
| `npm run test:code-mode` | **27 passed** | `evidence/recovery/code-mode.log` |
| `npm run test:skills` | **34 passed**, including real NTFS junction test | `evidence/recovery/skills.log` |
| Protected completion and slice tests, real isolated Python | **3 passed**; historical control accepted, changed source rejected; cache invalidation verified | `evidence/recovery/protected-slices.log` |
| Historical Tetris control, candidate suite | **40 independent unittest cases passed**, plus protected host behavior checks | `.integration/recovery-candidate.log` |
| Historical Tetris control, real Windows ConPTY | **10 play/cleanup checks passed** | `.integration/recovery-tetris-terminal.log` |
| Separate-process service restart, actual native graph and approved files | Passed; one recovery branch, immutable source, two prefix calls avoided | `evidence/recovery/process-restart.json` |

The three skipped cumulative tests require an external Chronusphaera integration,
an operator-supplied Git-prompt repository, or a separately opted-in live terminal
model scenario. The 24 TODOs are existing broader V2 acceptance entries; they are
not counted as passes and are not closed by this recovery work.

The recovery browser scenario also exercised persisted cards, shared file hunks,
read-only history, keyboard controls, 1024/1440-pixel page bounds, non-overlapping
cards, API-controlled checkpoint navigation, reload and real process restart.
Its data and model transport are explicitly declared fixtures.

## Implemented and verified recovery behavior

- The actual LangGraph SQLite checkpointer remains the logical-state authority.
  The initial prompt is durable before budget/artifact observation, optional
  compaction and intent inference. Native durable boundaries, human interrupts,
  and final host responses link to immutable historical cards and native cursors.
- Production journal bodies and the recovery index use the existing native
  `better-sqlite3` database. Content hashes are verified on reads. Binary/untracked
  files, additions, deletions and mode changes are captured. Coherent double scans,
  root identity checks and path policy reject links, hardlinks and unsupported
  snapshots instead of advertising them as restorable.
- Quotas bound snapshot bytes/files, per-project object bytes/count, global object
  bytes and isolated restoration bytes. Explicit orphan collection preserves all
  indexed ancestry, cards, reproducer references and restoration rollback data;
  indexed history has no TTL. Project/history purge prevents late callback revival.
- Continue preserves the paused execution identity and revalidates its exact
  prepared action. Fork clones the selected cursor into a new logical thread,
  records `origin=recovery`, retains counters and completed receipts, and requires
  current grants. Initial-route reconstruction uses the existing classifier.
- Unstarted pending mutations are re-prepared with current revisions and require
  a new exact approval. Uncertain or post-checkpoint mutations block recovery.
  An explicit operator review can preserve them without replay; their receipt
  remains uncertain and cannot establish a successful verification.
- A runtime-only migration review pins both runtime identities, graph/tool hashes
  and explicit invalidations. Changed graph/tool contracts or profile semantics
  remain blocked unless a corresponding migration is implemented.
- An exact-workspace fork is the default. Retaining operator-reviewed current
  changes is explicit, bound to the current diff and lease fingerprint, and
  invalidates historical reads and tests. Task IDs and immutable source plan
  revisions survive; invalidated verification and parent completion are reset.
- Restore defaults to an isolated, unauthorized directory. Explicit in-place
  restore checks the reviewed manifest and current write grant, uses atomic file
  writes, verifies bytes, rolls back owned changes on failure, and preserves
  concurrent external edits. Incomplete/crashed restoration records block further
  mutations until the operator reviews the current bytes. Reconciliation never
  claims that the interrupted restoration passed.
- Folder consent is permanent until explicit revocation. It is persisted with
  separate read/write/terminal flags and root identity, revalidated on host restart,
  and rehydrated with new process-local controllers. Project switching and the
  retired navigation revoke endpoint do not revoke another project's roots.
- Fixed pure reproducer adapters validate tool arguments, finish fields and Code
  Mode syntax, summarize protected assertions, and reproduce stop-budget decisions.
  They execute no captured program, shell command or external action.
- Protected Tetris slices use the existing independent host assertions. Cache
  fingerprints include every eligible file, current lease, evaluator/plan hashes
  and actual Docker image digest. Changed/uncertain dependencies invalidate reuse.
  Slices cannot authorize completion; the full forty-case contract remains required.

Named targeted regressions include `RECOVERY-RESTORE-01` through `04`,
`RECOVERY-PENDING-01`, `RECOVERY-INITIAL-01`, `RECOVERY-TASK-01/02`,
`RECOVERY-EFFECT-01`, and `REPRO-CODE-EMPTY`, `REPRO-TOOL-ARGUMENTS`,
`REPRO-FINISH-FIELDS`, `REPRO-ZERO-EXIT-ASSERTIONS`, `REPRO-CONTEXT-OVERFLOW`.
The unknown-effect case is a **declared crash-window fixture**, not a claim that a
real machine crash occurred during a live game execution.

## Mandatory matrix status

| Ordered stage | Current status |
|---|---|
| 1. Patch inventory, Node 24 install/build/regression, foundation/native tests | Executed; cumulative optional skips and TODOs disclosed above |
| 2. Deterministic failure cases | Targeted protocol, grants, routing, protected assertions, restore, context and terminal regressions pass; complete evidence inventory still being consolidated |
| 3. Native checkpoint/restart/fork matrix | Root cursor, actual process restart, binary restore, task plan, approvals, uncertain effects, quotas/corruption and idempotency tested; nested native durability and production child/parent cursor fork pass; nested pending-action reconstruction still requires explicit coverage |
| 4. Browser/canvas | Existing baseline and new recovery scenario pass; deep pagination (>200 persisted boundaries), selected history retention, real restart and a 55-prefix-call fixture fork pass; final visual evidence inventory remains in progress |
| 5. Windows, skills, Code Mode, candidate/terminal controls | Executed as recorded above; historical control results are separate from fresh game acceptance |
| 6. Fresh live original prompt and targeted recovery | Running; no clean or recovered acceptance score claimed yet |

## Live acceptance identity and inference accounting

Fresh run: `acceptance-0988db1f-8788-4f77-83ad-8f65583dd095`.
Execution: `message-391925af-16de-497f-a156-8961022fe31b`.
Conversation: `conversation-d23ed840-62cb-4c9b-b44a-726be2dc1e46`.
Project: `project-ed147eb8-e060-41f9-97f4-668762f1e6be`.
Exact original prompt SHA-256:
`0582865085c003cde080d7169dbcc6105355a1078dda5870ec43393eed3f561b`.

This uses the production service on its own disposable loopback port and a visible
Edge page, normal folder grant, visible composer/Send and exact approval controls.
It uses only the operator's Inkling GGUF through llama.cpp. The original services
were not replaced. The operator explicitly identified the occupied model slot as
a stale XP Evolution run and authorized stopping it; its owning service stopped
PID 57400 and reloaded the same fixed model as PID 43056 before this fresh run.
No generation probe was used to test readiness.

Live counters are available through the acceptance usage API. Final counters,
time, source and recovery checkpoint IDs and separate scores will be recorded
after the run; incomplete provider counters are not filled with estimates.
The deterministic restart fixture uses three synthetic source model calls and
one synthetic recovery call, avoiding two prefix calls. Its synthetic token
figures are **not actual Inkling usage or cost**. Cost has not been measured.

## Screenshots

- `evidence/recovery/source-chat.png`
- `evidence/recovery/checkpoint-canvas.png`
- `evidence/recovery/checkpoint-file-diff.png`
- `evidence/recovery/api-controlled-checkpoint.png`
- `evidence/recovery/checkpoint-after-restart.png`
- `evidence/recovery/recovery-branch.png`
- Existing chat/designer/Historia baseline: `evidence/harness-v2/browser-ro64KS/`

These screenshots were captured from actual Edge rendering. Fixture screenshots
are identified by their fixture project/profile labels and are not live-model
acceptance proof. Final source ZIP/direct-patch validation remains pending.

## Live recovery episodes and current state

The fresh run failed before creating a game. Completed source actions were
retained, and subsequent attempts forked real native cursors. The finite-budget
episodes below preserved their saved budgets. The operator subsequently explicitly
requested disabling execution caps with `-1`; that baseline is recorded separately.
Every branch below
retains its source history. Counts are actual model-request spans; incomplete
provider token counters are lower bounds, not inferred totals.

| Acceptance run suffix | Boundary/result | Requests | Measured input/output tokens | Independent game result |
|---|---|---:|---:|---|
| `0988db1f-8788-4f77-83ad-8f65583dd095` (clean) | Planning protocol failure; stopped | 7, including one canceled | 33,405 / 17,758, incomplete | N/A: no game files |
| `2e6f2be1-2f97-4226-92f6-77986e24531d` (recovered) | Progressed; adopted-run prompt correlation bug stopped harness before pending dispatch | 8 | 37,801 / 2,987, complete | N/A: no game files |
| `06d0984f-b2ef-4884-b077-fc283a4532b8` (recovered) | 20-call approach budget stopped an invalidated-read/projection loop | 17 | 145,039 / 17,808, complete | N/A: no game files |
| `86e5cb5b-7574-45c2-a70a-24b9e282f5f3` (recovered) | Created four files; 30-minute harness deadline stopped during test implementation | 66, one failed request | 691,770 / 70,174, incomplete | **0/40** on the partial candidate; missing required modules/classes |
| `87e9f818-bb8a-4c7c-9d7f-180147b4a363` (recovered) | Exact-prompt guard rejected a derived prompt after original message left the loaded history window; no new write | 2, one canceled | 8,759 / 108, incomplete | Rejected identity; not an acceptance score |
| `a7186962-6e43-423a-a66f-e42e8fcfb658` (recovered) | Exact immutable prompt preserved; inherited 48-call cap stopped execution | 2 | 17,849 / 269, complete | Incomplete candidate |
| `7fd1008f-8646-44ed-a4c1-1a4b39f11968` (recovered) | Retained reviewed file bytes; repaired three files, stopped at 48 calls | 48 | 699,682 / 47,570, complete | Incomplete package; no autonomous acceptance |
| `3bde8c1d-fc5f-469d-a58c-983293effee5` (recovered, unlimited) | Repeated reads diagnosed: source omitted by byte projection; visible operator Stop, saved at 109 native prefix calls | 33, one failed/canceled in-flight request | 585,310 / 23,931, incomplete | No new writes; no acceptance |
| `8f740710-4194-4c17-a741-4af688dde830` (recovered, unlimited) | Verified projection fix; exact source prompt; visible Show acknowledged; skips 109 native prefix calls | Running | Pending final counters | Pending |

Current execution: `message-93a642f1-4e7d-4e4c-bd1d-19aba6712859`.
Current conversation: `conversation-8a25cb9c-01ec-43fb-ae4a-daf331d8d175`.
Source checkpoint:
`66cca2df58bc62091557e53f350a59946ada868ee96d3403d40edaf7007d80fb`.
Its fork reports **109 native prefix calls avoided**. Earlier fork counters of
2, 10 and 10 overlap ancestry and must not be summed as distinct avoided work.
Cost is not measured. The historical 14/40 failure and historical 40/40 control
remain separate from all these live outcomes.

Actual failure data produced fixed reproducer records for planning feedback,
adopted prompt identity and stale read projections. The latter exposed an actual
dead end: the receipt was invalidated but its saved variable hid the existing
re-inspection exit. Migration now invalidates both. The long-history regression
also verifies that fork creation reads the immutable original user row rather
than substituting a derived request. Preflight binds that prompt's SHA-256 before
starting inference.

The unchanged protected suite expects a public integration API. Its signatures
are now disclosed only for explicitly registered plans, scoped to the exact
project/conversation. This does not disclose evaluator code, inputs or assertions,
grant capabilities, alter the prompt or change the evaluator/plan hash. The
partial candidate report is
`.integration/tetris-acceptance/candidate-oracle-1796119940542.json`.

New deterministic regressions include `RECOVERY-READ-PROJECTION-01/02`,
`RECOVERY-PARENT-PATH-01`, `RECOVERY-DIAGNOSTICS-01`, and `RECOVERY-NESTED-01/02`.
Native nested tests cover actual SQLite child durability and the production
recovery service cloning parent/child cursors without repeating the completed
child step. Saver metadata `source` is preserved: changing it to `update` changes
LangGraph child-resume semantics and was proven to replay the child prefix.
Pending native mutations inside a child require further acceptance coverage.

## Operator-requested unlimited baseline, December 1

Production defaults to `LANGVISION_AGENT_EXECUTION_LIMITS=-1`. Setting it to
`saved` explicitly restores the activated graph's finite policy. Activated v5
revisions are not edited. The operator policy is pinned independently in execution
identity and recovery preflight. `-1` disables model-call, repeated-action,
no-progress, graph-transition, active-time, research-call and model-request time
caps. Output uses the measured remaining model context rather than a synthetic
generation cap. User Stop, permissions, approvals, sandbox protections and physical
model capacity still apply. The acceptance watcher also uses an unlimited deadline.

Progress supervision observes recent writes, tests, distinct/repeated reads,
empty searches, active model requests and waiting approvals. It recommends review
without automatically stopping execution and cannot authorize completion. A real
span regression verifies that `started` model spans count as in-flight requests.
Alternating read cycles compare against the preceding metadata window so moving
between files cannot hide repeated unchanged reads.

The first unlimited branch exposed a real context projection defect: a successful
12,841-byte source receipt exceeded a 12,288-byte heuristic and became a 376-byte
receipt with no source body. Four identical oversized reads were recorded. Unlimited
mode now retains full observations and relies on actual llama.cpp tokenization and
whole tool-pair context fitting. `REPRO-SOURCE-PROJECTION-01` replays the actual
receipt: **5,316 prompt tokens**, 27,324 available output tokens, 32,768 allocated
context; **zero model generations or tool dispatches**. The original receipt hash
and immutable-byte check are in
`evidence/recovery/actual-source-projection-reproducer.json`. The same fixed pure
adapter is available through the shared recovery capture/reproduce API. No source
code from the receipt is executed. The operator Stop and subsequent checkpoint
fork are disclosed rather than presented as clean first-pass acceptance.

Verification after the projection repair: full native-enabled regression **475 cases: 448 passed, 0 failed,
3 skipped, 24 TODO**, recorded in `evidence/recovery/unlimited-regression.log`.
Subsequent targeted tests cover research preparation beyond its old 12-call cap,
600 identical native calls with counters retained, 1,100 actual graph transitions,
three simulated days without a timer, explicit cancellation and correct active
span reporting. Build and a separate-process deep browser/recovery test passed;
the latter is a declared model fixture with **zero actual model calls**, not a
Tetris acceptance result. See `evidence/recovery/unlimited-restart-browser.log`.

A separate **operator-assisted** copy of the finite run's game passed the unchanged
40-case independent suite, 529 host assertions and ten real Windows terminal
checks. See `evidence/recovery/assisted-terminal.log`. The terminal score parser
was corrected to recognize a stacked label/value, with negative tests for absent
and nonzero scores. This candidate is preserved separately; its edits were
removed from the active workspace using verified production restoration before
starting the unlimited agent branch. It is **not autonomous or clean-first-pass
acceptance**. No such success is claimed for the ongoing unlimited run.

Deep browser evidence is under `evidence/recovery/deep/`, with process/call proof
in `evidence/recovery/deep-process-restart.json`. The fixture executes 56 synthetic
source calls and one synthetic recovered call, skipping 55; actual model usage is
zero. Source prompt preservation, bounded 200-boundary UI paging, fixed card
dimensions, file hunks, reload, real process restart and immutable source cards
were asserted. These are recovery-mechanics tests, not game/model acceptance.
