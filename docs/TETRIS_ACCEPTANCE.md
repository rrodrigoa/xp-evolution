# Tetris coding-agent acceptance

Input is the operator's exact Tetris prompt, stored literally in
`standalone/tests/tetris-scenario.mjs`. No fixture model or prewritten game is
substituted for the real Inkling coding run.

Run xp-evolution, open its page, create/select a test project, and grant a disposable
folder inside this checkout for editing. Host terminal access is unnecessary:
`workspace.run` tests a snapshot in the existing network-disabled Docker runner.
The local `python:3.12-slim` image must already be installed.

For the smaller local model, a compact coding graph is available as an explicit
copy of the current project agent. It retains the same allowed capabilities,
Code Mode dispatcher, exact approvals, task evidence and post-edit behavior-test
gate. It replaces repeated planning handoffs with one coding loop and keeps the
previous agent, drafts and historical executions intact:

```powershell
node standalone/scripts/compact-coding-agent.mjs PROJECT_ID
# Review the dry-run result, then create and select a separate agent:
node standalone/scripts/compact-coding-agent.mjs PROJECT_ID --apply
```

This does not change the default agent for other projects or upgrade their pinned
revisions. Folder grants still expire normally and must be active before a test
starts; the controller validates the grant before submitting a new prompt.

For a fresh creation test, select this project in the visible page and wait until
its executions are idle. The operator setup helper creates a new folder under
`.integration/e2e-tetris/`, seeds only the reviewed Python contracts, and records
their hashes outside the agent's grant. There is no game implementation in the
baseline. Explicit `--apply` registers and grants that exact folder through the
existing project API, with host terminal access disabled. `--run` sends the exact
prompt through the visible UI; approval consent remains a separate flag:

```powershell
node standalone/scripts/prepare-tetris-fixture.mjs PROJECT_ID
node standalone/scripts/prepare-tetris-fixture.mjs PROJECT_ID --apply --run --approve-tetris
```

The setup helper refuses a busy/hidden project and retains each fixture and input
manifest for investigation. It does not overwrite an existing candidate. Test the
reviewed fresh result on Windows with
`npm --prefix standalone run test:tetris:terminal -- ABSOLUTE_CANDIDATE_PATH`.
Fresh setup also enforces the exact prompt hash throughout the run and requires
an actual successful research fetch. A repair follow-up cannot be mislabeled as
the original-prompt test. Separate Windows runs retain separate terminal evidence.

```powershell
$env:XP_E2E_PROJECT='project-...'
# Optional explicit consent for bounded scenario approvals through visible cards:
$env:XP_E2E_APPROVE_TETRIS='1'
npm --prefix standalone run test:tetris:e2e
```

Without test approval consent, the controller stops and saves the exact review for
the operator. With consent it accepts only safe relative candidate writes/mkdir,
isolated Python/Bash runner calls, and known public Tetris research destinations.
It never grants folders, runs host terminal commands, accepts delete/rename,
enables new tools, or replaces the host's exact revision/approval guards.
Set `XP_E2E_RUN` to monitor/resume a run after manual review. Commands and state
changes are visible in the connected browser; the controller polls compact JSON.

## Gates

1. UI acknowledges the actual composer submission and exact approval-card clicks.
2. Real pipeline advances, persists file writes and reaches a final response without
   failed/interrupted workflow, stranded approval or unfinished task. A model's
   success statement alone is insufficient.
3. At least one host-recorded isolated test execution has exit code zero and
   `verified:true`; actual generated test assertions must cover behavior.
4. Independently inspect and run candidate tests: all seven tetrominoes, rotation,
   wall/floor/stack collision, random bag, line clears, scoring, spawn/game over,
   hard/soft drop, progressive gravity, pause/restart and terminal cleanup.
5. Exercise the real Windows interactive CLI: movement and rotation change the
   board, gravity advances without Enter, hard drop locks, pause freezes, quit
   restores the terminal. Verify instructions, controls, speed policy and research
   provenance in README. Inspect the rendered text UI for legibility.

Run the independent contracts and actual Windows CLI separately when reviewing
an existing candidate:

```powershell
npm --prefix standalone run test:tetris:candidate
npm --prefix standalone run test:tetris:terminal
```

The candidate contracts independently compute rotation geometry, simultaneous
line clears, collision, scoring and rectangular/plain rendering. Their source is
outside the agent's granted game folder. The Windows test drives the real Python
program through ConPTY: arrows, both rotations, soft/hard drop, timed gravity,
pause/resume, game over, restart and clean quit. It saves actual terminal buffers
and assertions. Review generated Python before running this host-side CLI test.

The controller writes change-only JSONL and failure diagnostics under
`.integration/tetris-acceptance/`, without provider thinking or full tool output.
API `/runs/:id/evidence` returns actual request IDs, file operation paths/hashes, test exit
status and latest successful task snapshot. `/diagnostics` provides model usage,
finish reasons and call counts without exporting reasoning text. A pass of the
pipeline gate is separately labeled from independent game-quality acceptance.
The end-to-end command checks actual file bytes against the write receipts,
requires at least eight passing Python tests, checks every nested task, and then
runs the independent candidate contracts. Zero tests or an `echo` command cannot
satisfy the Python test gate.

One successful example does not prove the coding agent always works. Keep this
scenario as a regression and add other language, approval-denial, recovery,
missing-tool and context-pressure scenarios using the same API.
