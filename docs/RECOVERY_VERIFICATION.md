# Recovery implementation and verification — 30 November 2026

**Historical progress note.** Current commands, results, screenshots and ordered
gate status are maintained in [RECOVERY_ACCEPTANCE_MATRIX.md](RECOVERY_ACCEPTANCE_MATRIX.md).
The earlier partial results and remaining-work list below are retained for audit;
they do not override the current matrix.

Status: implementation in progress; mandatory recovery acceptance is incomplete.
Baseline: `9a995d3111e60bfd55a328b6c911412938d98212`. The checkout was clean.
Downloaded `evolution2` inputs remain read-only. The supplied patch was checked;
its compatible sections applied with `--unidiff-zero`, and two conflicting
multi-root sections were integrated semantically. No reset, commit, push, model
change, training, or operator-service restart was performed.

## Actual evidence

Commands run from `standalone`, with fixture files under `.integration/test-tmp`:

| Check | Actual result | Evidence |
|---|---|---|
| Node | v24.14.1 | command output |
| Supplied journal/canvas/diagnostic tests | 16 passed | `.integration/recovery-foundation-tests.log` |
| Persistent consent HTTP/NTFS tests | 2 passed | `.integration/recovery-permanent-grants.log` |
| Native capture plus supplied tests | 17 passed | `.integration/recovery-capture-tests.log` |
| Native cursor/fork tests | 2 passed | `.integration/recovery-fork-tests.log` |
| TypeScript and production build | passed; bundle warning | `.integration/recovery-build.log` |
| Full Windows regression, preliminary | 427 cases; 395 pass, 5 fail, 3 skip, 24 TODO | `.integration/recovery-regression.log` |

The preliminary full run's failures were one obsolete single-root test assertion
and four named browser cases sharing a browser run which loaded a stale bundle.
The assertion was corrected and browser checks are being rerun after the build.
These results are not a green release gate.

Native fork proof uses a declared model-wire fixture and the actual runtime,
Code Mode dispatcher, exact approvals, SQLite checkpointer and real file writes.
The source performs two approved mutations, fails on its third model request,
and remains failed. Recovery uses one further fixture request, preserves both
file bytes, leaves source receipt rows unchanged, and links a new branch to its
source checkpoint. Repeating the same approved idempotency key returns the same
branch. Two prefix model calls are avoided. This is not live Inkling/Tetris proof.
Actual live inference calls for this recovery work: **zero**; live inference token
usage: **zero**. Synthetic usage values in declared fixtures are not real model
usage or cost. No new full Tetris attempt has been started.

## Implemented boundaries

- Existing project metadata persists explicit read/write/terminal consent; bare
  registrations do not acquire consent. Canonical path, project/folder identity,
  volume and inode are revalidated on restart; controller IDs are recreated.
- Grants have no wall-clock expiry. Navigation cannot revoke another project.
  Explicit per-folder revocation persists; legacy default operations are scoped.
- Native LangGraph `put` captures initial input and durable boundaries. SQLite
  indexes immutable journal references; raw logical state remains in its existing
  native checkpointer. Failed captures are recorded as unavailable.
- Authorized binary/text snapshots include untracked files and modes; bounded
  double scans reject changes, unsupported links and oversized workspaces.
- Inspect/list/file/diff/plan use host-owned references, explicit project scope,
  bounded results and no inference. Continue/Fork consume reviewed plan digests
  and idempotency keys; current grants and exact approvals remain authoritative.
- Fork clones the selected native cursor into a new execution/conversation.
  Verification and live sessions are invalidated; immutable history is preserved.
  Uncertain effects, changed state, pending-action reconstruction and unsupported
  compatibility remain blockers. The simple native fork path is tested; the full
  migration/concurrency/restart matrix is not yet accepted.
- The supplied canvas uses existing CompositionFlow. It now loads persisted
  summaries and inspection data. Full immutable-card/diff/branch interaction,
  visual/accessibility gates and screenshots are still required.

## Shared API / CLI

Existing local service policies apply. All endpoints are under `/api/assistant`.
`workspaceId` query scope is mandatory:

- `GET /conversations/:id/checkpoints` (cursor/limit)
- `GET /checkpoints/:id`, `GET /checkpoints/:id/diff?against=...`
- `GET /checkpoints/:id/file?folderId=...&path=...&offset=...&limit=...`
- `POST /checkpoints/:id/plan` with `{mode:"fork"|"continue"}`
- `POST /checkpoints/:id/fork` or `/continue`, with reviewed `planDigest`, stable
  `idempotencyKey`, explicit `approved:true`, and current clarification response
  for Continue.

From checkout root:

```powershell
node standalone/scripts/recovery.mjs list --url http://127.0.0.1:8917 --workspace PROJECT --conversation CONVERSATION --json
node standalone/scripts/recovery.mjs inspect --url http://127.0.0.1:8917 --workspace PROJECT --id CHECKPOINT --json
node standalone/scripts/recovery.mjs plan --url http://127.0.0.1:8917 --workspace PROJECT --id CHECKPOINT --mode fork --json
```

Examples require a service running the new source; they do not update/restart the
operator's existing service. Recovery action commands require an inspected,
non-blocked plan and explicit approval. Historical unsaved runs have no invented
restorable checkpoints.

## Remaining acceptance work

Complete all six ordered sections of the supplied recovery handoff. In particular:
real process restart and reviewed-runtime migration; task-ledger branch migration;
isolated/in-place restore with exact file plans and rollback; native child/pending
action reconstruction; corruption/quota/retention/GC and failure injection;
strict route/concurrency/reconciliation matrix; stable failure reproducers; unified
diagnostics; incremental protected slices/dependency caches; immutable historical
chat cards and diffs, branch canvas/viewport/search/keyboard/visual tests; native
Windows matrix; one capped live Tetris run followed by targeted recovery; and final
verified source ZIP/direct patch. Keep old first-pass failures separate, including
the historical 14/40 failed checks. No acceptance gate is closed by prose alone.
