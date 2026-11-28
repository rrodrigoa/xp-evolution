# Visible UI acceptance control

The local acceptance API drives the connected xp-evolution page. It does not call
the agent, approve host actions, or grant filesystem/terminal access directly.
Keep `http://127.0.0.1:8780` open to watch. The `UI API` banner shows connection,
action and failure status. Commands wait when no visible page is connected.

From the repository root:

```powershell
node standalone/scripts/e2e-run.mjs sessions
node standalone/scripts/e2e-run.mjs service-status
node standalone/scripts/e2e-run.mjs active-agent PROJECT_ID
node standalone/scripts/e2e-run.mjs records PROJECT_ID '{"kind":"ExecutionEvent","limit":10}'
node standalone/scripts/e2e-run.mjs start PROJECT_ID prompt.txt
node standalone/scripts/e2e-run.mjs status ACCEPTANCE_ID
node standalone/scripts/e2e-run.mjs review ACCEPTANCE_ID
node standalone/scripts/e2e-run.mjs diagnostics ACCEPTANCE_ID
node standalone/scripts/e2e-run.mjs diagnostics ACCEPTANCE_ID model
node standalone/scripts/e2e-run.mjs diagnostics ACCEPTANCE_ID model 1
node standalone/scripts/e2e-run.mjs diagnostics ACCEPTANCE_ID decision
node standalone/scripts/e2e-run.mjs evidence ACCEPTANCE_ID
node standalone/scripts/e2e-run.mjs evidence ACCEPTANCE_ID compact
node standalone/scripts/e2e-run.mjs evidence ACCEPTANCE_ID tools
node standalone/scripts/e2e-run.mjs approve ACCEPTANCE_ID CURRENT_REVIEW_ID
node standalone/scripts/e2e-run.mjs deny ACCEPTANCE_ID CURRENT_REVIEW_ID
node standalone/scripts/e2e-run.mjs send ACCEPTANCE_ID follow-up.txt
node standalone/scripts/e2e-run.mjs show ACCEPTANCE_ID
node standalone/scripts/e2e-run.mjs cancel ACCEPTANCE_ID
node standalone/scripts/e2e-run.mjs adopt PROJECT_ID CONVERSATION_ID
node standalone/scripts/e2e-run.mjs watch ACCEPTANCE_ID --approve-tetris
```

`start` creates an empty conversation and queues a UI command. The page opens the
project and conversation through its normal React actions, fills the controlled
composer, checks the exact text, paints, and clicks the existing Send button.
Windows CRLF prompts are normalized to textarea LF. `send` follows the same path
in an existing run. `adopt`/`show` display an existing conversation without sending.
Decision commands click the visible card's ordinary Approve/Deny button only if
its exact review ID still matches. Review the complete manifest and previews first.
There is no automatic blanket approval. Grants remain an operator action in
Project folders. Choose either one hour or until revoked/service restart when
granting access. The latter does not expire during a long run and is never restored
implicitly after restart. A project switch revokes only the project that page is
leaving; a second tab leaving General workspace cannot revoke another project's
grant. Expired grants require a fresh explicit grant and fresh approvals as needed.

UI control routes live under `/api/acceptance`. They are mounted only in local loopback
mode behind the existing Host/Origin and JSON checks. GET `/runs/:id` returns
compact authoritative run state, tool receipt samples and UI acknowledgements;
status includes the exact submitted prompt's SHA-256 and the active planned file
from this execution's persisted snapshot;
it excludes provider thinking and full tool outputs. GET `/runs/:id/approval`
returns the exact pending review. POST `/runs`, `/runs/:id/message`,
`/runs/:id/show`, `/runs/:id/cancel`, `/runs/:id/decision` queue commands.

`diagnostics` reports token counts, available output, context compaction, native
call counts, finish reasons and timing. `evidence` returns actual file-write
hashes, research URL/text-hash provenance, derived Python test counts and the latest
successful task snapshot.
The `tools` view returns the last eight receipts, including read paths/character
counts and Code Mode output types. It helps identify repeated reads or discarded
program output without downloading source, scripts or model reasoning.
Neither exports model thinking or complete tool outputs. Compact status uses
database projections without loading large code-write bodies.
Diagnostics support `?kind=model|tool|preparation|decision|failure&limit=8` (maximum 64)
to inspect a particular stage without downloading every span.
Decision metadata includes missing native finish fields and evidence-reference
counts, without rejected argument bodies or generated result text.
Model metadata also records the active file and completed/pending change counts
actually supplied to that call. Failed Python runs expose test names and exception
types, with assertion values and raw stdout/stderr excluded from this API view.

Cancel discards commands that have not been dispatched. For an active run it
queues a click on the visible Stop button. A dispatched uncertain command is never
silently retried or replaced.

The page connects via EventSource `/ui/events`, posts `/ui/state`, and acknowledges
`/ui/ack` only after acting. One driver receives one command at a time. No endpoint
accepts arbitrary JavaScript, DOM selectors, shell commands or permission grants.
Dispatched commands are never replayed on reconnect: a lost acknowledgement may
mean Send already executed. Inspect the visible conversation before any retry;
an uncertain dispatched command intentionally blocks further API commands to that
conversation. Manual UI recovery remains available. Do not retry blind submissions.
If a Stop acknowledgement was lost across a restart, open that stopped conversation
and run `node standalone/scripts/e2e-run.mjs reconcile-cancel ACCEPTANCE_ID`.
It requires both a terminal stopped service state and a fresh visible idle-page
report. It marks the uncertain Stop failed with an explicit reconciliation record;
it does not claim a UI click succeeded or replay anything. It cannot reconcile
uncertain Send or approval commands.

`watch --approve-tetris` opts into the bounded Tetris test policy documented in
TETRIS_ACCEPTANCE.md. It is not a generic approval command. The controller saves
failures, times out explicitly and requires independent candidate contracts after
the pipeline's own tests pass. On failure/timeout the monitor attempts the visible
Stop while the browser driver is still connected and records whether the service
confirmed cancellation. An unconfirmed Stop remains a failure, never a pass.

The API is a local operator/test interface, not a remote service. An acknowledgement
proves the page dispatched the visible action; successful game delivery still
requires recorded model/tool execution and independent behavior tests.

## Bounded read-only investigation

Set `XP_EVOLUTION_URL` to the particular local service being investigated. The
`service-status` command reads `/api/ready`, `/api/runtime/status` and folder lease
metadata; the runtime count comes from actual server controllers. `active-agent`
returns the saved version/hash and node budgets, without dumping all prompts.
`usage ACCEPTANCE_ID` reads persisted cumulative model counters, including unknown
fields and completeness rather than invented zeros.

`records PROJECT_ID` queries `/api/evolution/evidence`. Optional JSON filters:
`kind`, `runId`, `caseId`, `graphHash`, `nodeId`, `toolName`, `author`, `reviewer`,
`failureSignature`, `from`, `to`, `cursor`, `limit`. Filters address direct record
fields; graph filtering also resolves the recorded execution. Time filtering uses
the host's recorded timestamp, separately from source event timestamps. Pages have
a 1 MiB byte budget, a 1,000-record maximum, and explicit `nextCursor`/`truncated`.
The CLI prints a compact projection; add `full` after the JSON argument for full
metadata. Neither mode exports model thinking or raw tool/log bodies.

Evidence records must reference the same project's recorded run/case/events.
Tool outcomes must match actual native receipts and source spans. Project deletion
removes evidence bodies and candidates, retaining hash tombstones; late callbacks
cannot restore them. Clearing AI history tombstones old records while permitting
fresh execution IDs. These controls do not establish full retention-policy or
independent phase acceptance.

## Protected completion (operator consent)

The registered `tetris-behavior-v1` suite can be pinned before the first user message
through `POST /api/verification/plans` with `workspaceId`, `conversationId`,
`folderId`, `suiteId`, and `operatorConsent:true`. A new acceptance run can include
the same suite/folder/consent in `protectedVerification`; registration happens
before the UI submission is queued. The API accepts no arbitrary verifier or shell.
The exact evaluator, current source snapshot and lease identity bind host-owned
assertion receipts. Missing/failed/stale proof blocks graph completion and final
publication. Revoked leases abort the isolated verifier. Reports are available at
`GET /api/verification/conversations/ID?workspaceId=PROJECT_ID` and in Historia audit.

This suite is a protected game contract, not a universal correctness oracle or a
claim that fresh Inkling acceptance has passed. The live fixture opts in explicitly
and still runs independent candidate and real Windows checks after delivery.
