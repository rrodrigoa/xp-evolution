# Phase 4 — persistent capabilities, cumulative learning and safe reuse

> **V2 delivery ordering:** This file describes the **end-state requirements** for Phase 4, not the work to attempt in one Codex turn. Implement incrementally using [`docs/delivery/VERTICAL_SLICES.md`](../delivery/VERTICAL_SLICES.md), [`SLICES.json`](../../SLICES.json) and [`NEXT_TASK.md`](../../NEXT_TASK.md). Preserve the previous working demo after every substep.


**Outcome:** Candidate graphs, skills, verified implementations, domain knowledge and execution lessons are indexed by task semantics and provenance. Future tasks can select validated reusable architecture **without relearning from scratch**.

## Work breakdown

1. **Data architecture:** SQLite metadata with transactional migrations, content-addressed local artifact store, ownership/TTL and quota. Recommended tables: `tasks`, `task_families`, `graph_revision_refs`, `candidates`, `candidate_lineage`, `experiments`, `evaluation_results`, `skills`, `node_artifacts`, `approved_capabilities`, `audit_events`, `memory_items`, `memory_links`, `model_profiles`. LangVision remains authoritative for graph/checkpoint content; avoid redundant graph state DB.
2. **Provenance model:** memory items contain origin URL/document, user consent, task run, timestamps, content hash, trust tier, sensitive-data classification, derived-parent IDs, verdict and expiration. Prevent generated text from being promoted to trusted instructions by retrieval.
3. **Retrieval:** hybrid tags + typed feature/task descriptors + optional embeddings; local model optional. Retrieve at most k scoped items with deterministic ranking and ability to explain why each was selected; relevance must not override permission boundaries.
4. **Skill deduplication/composition:** recognized task-family graph patterns, skill versioning, input/output contracts and tests; merge only after independently validating composed skill. Version/capability scope immutable; semantic changes are new revisions.
5. **Experience summarization:** convert traces/failures into structured lessons with source links, severity and evaluator evidence. LLM-generated memory marked untrusted until validation; prevent poisoning from adversarial pages and failed runs.
6. **Retrieval-to-plan:** compare retrieved graph/skill to a fresh task, check pins/schemas/permissions/revocations, choose reuse vs build anew; require lightweight task-specific revalidation before execution.
7. **Invalidation and deletion:** explicit user delete (including derived data provenance), stale sources, changed MCP metadata, revoked code, privacy retention controls, source expiration, migrations and space quotas. Audit log excludes secrets.
8. **Cross-model transfer:** test trained/retrieved skills with different providers and local models; label model-specific instructions when transfer fails; do not assume universal capability.
9. **UI:** searchable capability library with revision history, trust/approval state, source provenance, measured success/cost and one-click revoke/export/delete.
10. **Demonstrations:** acquire a cooking-domain skill (read-only research, no real-world effects), reuse for a new recipe, and separately reuse generated mock-site extraction adapter; record reduced tool calls/cost versus fresh construction without changing evaluation split.

## Test cases

Positive: save/reload/restart; dedup; transfer across task family; invalidation propagation; safe deletion; versioned import/export with integrity; offline retrieval; deterministic replay; privacy export.

Negative/penetration: poisoned retrieved page instructs use of hidden tool; model writes a fake `approved` memory item; deleted or expired skill resurrected from cache; source hash changed; revoked node referenced by pinned run; cross-workspace data leaks; migration interrupted halfway; symlink/path traversal in content store; zip-bomb skill import; oversized database.

## Gate P4 → P5

- [ ] Skill created in an earlier run is retrieved on a later fresh process and used with the same pinned implementation digests; no granting authority.
- [ ] Demonstrated on multiple disjoint tasks that reuse avoids re-generation and preserves or improves quality; show full per-task cost and latency, not just averages.
- [ ] Provenance, TTL, deletion, permission scoping, export, revocation and tamper checks all pass, including user-visible explanations.
- [ ] Schema migrations roll forward/back in tests; recovery from power loss/partial migration; resource caps enforced.
- [ ] LV-13 integrated, coverage gates pass and no policy/secret data poisoning in security suite.
