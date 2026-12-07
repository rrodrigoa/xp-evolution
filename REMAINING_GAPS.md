# Remaining gaps — release acceptance incomplete

Recovery acceptance remains incomplete. See
[RECOVERY_ACCEPTANCE_MATRIX.md](docs/RECOVERY_ACCEPTANCE_MATRIX.md) for current native capture,
fork and durable-consent evidence and the remaining ordered recovery matrix.
The current original-prompt recovery branch uses the operator-requested `-1`
execution policy. A captured omitted-source defect was fixed and verified with
the actual llama.cpp tokenizer without generation. The resumed game execution
has not yet earned independent acceptance. A separately assisted game passed
40 cases, 529 host assertions and ten native terminal checks; it remains distinct
from autonomous and clean-first-pass acceptance.

The application builds and runs, and the recorded checks pass. It is **not being
declared production-ready or fully accepted against every V10 release gate**.

V2 adds further requirements. See
[IMPLEMENTATION_STATUS_V2.md](docs/evolution/IMPLEMENTATION_STATUS_V2.md) for the
current issue/milestone record. In particular, fresh M0 acceptance, complete M1
provenance/retention and teacher corpus, protected adversarial evaluation and
completion integration, M3–M5 phase evidence, large-context allocation, full native
and browser matrices and final V2 package verification remain open. The original
32 acceptance IDs are retained; currently 26 are TODO in the full regression run
(the expanded strict gate includes populated migration: seven pass, 25 TODO).
Do not infer completion from
the older V10 results or from new fixture/unit checks.

1. **Real >1,000-skill retrieval evaluation:** nine allowlisted publisher trees total
   637 SKILL.md paths. The measured licensed corpus has 417 imports; 1,200 synthetic
   paths prove capacity only. Ranking needs an independently judged, broader corpus,
   especially PowerShell/Windows UI automation, multilingual descriptions and broad
   API/deployment/observability queries. See SKILL_CATALOG_BENCHMARK.md.
2. **Isolated graph evaluator:** genuine isolated candidate evaluation is still
   unavailable. Graph promotion remains proof-gated and disabled without it. Tests
   exercise rejection and immutable proposals; they do not prove isolated execution.
3. **Native UI accessibility and interactive browser controls:** FlaUI-MCP is not
   installed/configured for a live accessibility end-to-end test. Those capabilities
   remain opt-in and fail closed when unavailable. Real Edge research isolation and
   app browser smoke passed; interactive adapter contracts are tested with fixtures.
4. **Fresh autonomous coding acceptance with Inkling:** a real assisted Tetris
   conversation passed actual multi-file writes, visible approvals, completed tasks,
   an agent-recorded 40-test run and 40 independent contracts. Its real Windows CLI
   passed ten play/cleanup checks. The repair prompts and operator-authored tests
   are disclosed; this is not first-pass original-prompt acceptance. Fresh default
   graph runs remain under verification. One example also cannot establish universal
   coding reliability. Terminal execution/approval recovery was separately verified
   with a deterministic model protocol fixture.
5. **Adversarial matrix:** a copied populated production database now passed native
   SQLite migration, exact preservation of original rows, pending approval/browser
   checks, and rollback through the actual baseline application. See the V2 status
   document and `evidence/harness-v2/migration/verification.json`. Fresh on-disk
   execution reopening and native SQLite revision/isolation tests also passed.
   All GitHub rate-limit/stale/
   removed/relicensed-source cases, Unicode/case-collision cases and exhaustive
   prompt-injection review still need independent release verification. Recognized
   licensing is not a safety assessment.
6. **Optional external integrations:** Docker isolation, the disposable Chronusphaera
   MCP integration, an operator-provided repository prompt check, and the autonomous
   live terminal/model scenario are skipped in the cumulative suite because their
   opt-in fixtures/configuration are absent. These skips are not counted as passes.
7. **ConPTY lifetime matrix:** the earlier AttachConsole/process cleanup defect now
   has a Windows Job Object guardian and a narrowly pinned node-pty 1.1.0 adapter.
   Real tests verify background-child termination on close, natural parent exit and
   guardian crash; a crash never claims verified cleanup. Native terminal/approval/
   revocation tests pass without AttachConsole errors. Full combined junction,
   alias, stale-approval and crash/cancellation coverage remains under FOLDER-03.
8. **Distribution performance:** the production JavaScript bundle is about 4.06 MB
   before gzip. Vite emits a chunk-size warning. Installed-platform distribution and
   sustained-load profiling remain outstanding; this handoff is a source release.

Training, pre-training, post-training, LoRA, QLoRA and alternate-model switching are
**excluded by the operator**, not unfinished promises in this release. The low-level
compatibility router is retained for regression coverage, but the deployed app uses
only the supplied Inkling GGUF through llama.cpp. No training UI or training jobs
are mounted.
