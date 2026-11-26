# Remaining gaps — release acceptance incomplete

The application builds and runs, and the recorded checks pass. It is **not being
declared production-ready or fully accepted against every V10 release gate**.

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
5. **Existing production-state migration and adversarial matrix:** fresh on-disk
   execution reopening and native SQLite revision/isolation tests passed. Full backup,
   restore and upgrade of a populated operator database, all GitHub rate-limit/stale/
   removed/relicensed-source cases, Unicode/case-collision cases and exhaustive
   prompt-injection review still need independent release verification. Recognized
   licensing is not a safety assessment.
6. **Optional external integrations:** Docker isolation, the disposable Chronusphaera
   MCP integration, an operator-provided repository prompt check, and the autonomous
   live terminal/model scenario are skipped in the cumulative suite because their
   opt-in fixtures/configuration are absent. These skips are not counted as passes.
7. **ConPTY cleanup diagnostics:** node-pty 1.1.0 can emit AttachConsole helper errors
   during forced closure even though session behavior tests pass. Attempts to wait
   for natural exit or use its DLL mode caused worker lifecycle problems and were
   reverted. Resolve and independently verify child-process cleanup before release.
8. **Distribution performance:** the production JavaScript bundle is about 4.06 MB
   before gzip. Vite emits a chunk-size warning. Installed-platform distribution and
   sustained-load profiling remain outstanding; this handoff is a source release.

Training, pre-training, post-training, LoRA, QLoRA and alternate-model switching are
**excluded by the operator**, not unfinished promises in this release. The low-level
compatibility router is retained for regression coverage, but the deployed app uses
only the supplied Inkling GGUF through llama.cpp. No training UI or training jobs
are mounted.
