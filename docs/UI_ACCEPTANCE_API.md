# Visible UI acceptance control

The local acceptance API drives the connected xp-evolution page. It does not call
the agent, approve host actions, or grant filesystem/terminal access directly.
Keep `http://127.0.0.1:8780` open to watch. The `UI API` banner shows connection,
action and failure status. Commands wait when no visible page is connected.

From the repository root:

```powershell
node standalone/scripts/e2e-run.mjs sessions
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
Project folders; switching project revokes the previous lease as usual.

All routes live under `/api/acceptance`. They are mounted only in local loopback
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
the pipeline's own tests pass. A monitor timeout does not silently cancel or pass
an in-progress run; inspect the saved state before continuing it.

The API is a local operator/test interface, not a remote service. An acknowledgement
proves the page dispatched the visible action; successful game delivery still
requires recorded model/tool execution and independent behavior tests.
