# LangVision Stage 7 — execution timeline and task lifecycle

## Product behavior

Chat is an execution timeline, not a collection of unstructured AI text. The UI has one vertical execution rail with visually differentiated assistant messages, model/tool activity, file changes, approvals, and versioned task revisions. Task plan updates have an explicit clock, progress fraction, typed transitions, explanation of changes and a link into the corresponding Historia attempt. Users can expand revisions and select a task in the current outline to jump to the most recently visible matching revision.

**Hierarchy:** A turn owns at most 20 user outcomes. Each outcome can contain 0–8 subtasks. A plan has at most 80 combined items. Each item has a stable ID, bounded title, status, kind (`general`, `inspection`, `implementation`, `verification`), and optional evidence references. Exactly zero or one parent is active; zero or one child under that active parent may also be active. An outcome cannot complete with unfinished children. More deeply nested trees are deliberately rejected, rather than inviting unbounded orchestration.

**Model API:** `agent.report_progress` publishes an entire snapshot, not a merge operation. The model can add, rename, reorder, reschedule or remove pending work with `planChangeReason`; removed items are retained in immutable events, and completed work and its evidence cannot be changed or discarded. Blocked/canceled items must have an explanation. Completed outcomes require actual successful tool observation request IDs; `verification` items require passing behavior-test evidence, never merely `workspace.edit` or a zero-information progress update. Do not infer completion from assistant prose or a successful tool *transport*.

**State:** `reconcileTaskPlan` is the standalone authoritative transition validator. `taskPlanLedger` stores revisions and events transactionally in `lv_task_plan_snapshots` and `lv_task_plan_events`, while maintaining compatibility projections in upstream `ai_turn_tasks` and `ai_turns`. The original message stream and historical graph definition remain immutable. Idempotent replays are keyed by request identity and exact content hash. Checkpoint mismatch fails closed; version history is not reconstructed by guessing from free text.

**UI:** `TaskTimeline.jsx` exports `TaskOverview` and `TaskTimelineEvent`. The outline is a compact, searchable-by-action current summary with nested steps and progress. Timeline updates render only persisted `messageKind:progress` snapshots, not generated model text. It honors summary/normal/verbose density and reduced-motion settings. Follow the exact Historia attempt reference when supplied. The dedicated `taskTimeline.css` deliberately uses semantic VS Code–dark tones; colored indicators are informational, not the sole accessible status labels. The event rail is keyboard traversable.

## Threats and release gates

- Forged `evidenceReferences` or fake success in model prose must never mark tasks verified; receipts must come from persisted tool execution. Existing `workspace.run` and terminal screens remain subject to platform-specific verification constraints.
- A successful `workspace.edit` **is not proof** of behavioral correctness. A `workspace.run` requires `verified:true`, and a terminal `wait_for` requires an actual matched screen. For more rigorous coding evidence, acceptance tests should also verify the command, expected output and invocation identity, not just a generic matched line.
- Completion must not happen before children; no more than one active parent and one active child. A completed item cannot be deleted, renamed, reparented or re-marked pending. Any structural revision needs an explanation.
- Repeated request IDs with different payloads and stale checkpoint reports fail closed. A crash between history write and task-state update must roll back the whole SQLite transaction.
- Test against a backed-up nonempty historical SQLite database, including migration idempotence and retention. Test approval interruption, cancellation, resume, raw debug disabled, websocket/SSE refresh, and multiple conversations. The model's selected path may need additional synthesis to make this robust.
- Check narrow/wide desktop widths, zoom, long task titles, deep tool activity, keyboard and screen reader, reduced motion. Run `npm run test:timeline` after installing dependencies and `npm test`, `npm run build`, `npm run test:browser` on Node 24+.

## Current verification scope

Pure lifecycle validator, SQLite migration and transactional ledger, idempotent graph-skill enhancement, source-transform smoke anchors, and JSX syntax parsing have been run in the sandbox. Existing upstream integration, Vite SSR test, full Windows build, browser screenshots, real provider-driven task extraction and real command-side effects have **not** been run. These are release-blocking Codex tasks; do not claim shipping readiness solely from unit tests.
