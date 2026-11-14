# Decision log: initial proposals, to formalize as ADRs during P0

| ID | Decision | Reason | Alternative / trigger to revisit |
|---|---|---|---|
| D-001 | LangVision canonical graph IR + runtime | Avoid duplicate execution engine and protect Chronusphaera interoperability | Revisit only with upstream API evidence and migration plan |
| D-002 | Python 3.12+ reusable core | Matches existing XP Libs ecosystem, effective testing and agent/model libraries | Revisit if deployment/runtime constraints prove incompatible |
| D-003 | Tauri 2 desktop + Rust trusted broker | Native packaging and fine-grained frontend permissions | Electron if audited native capabilities or packaging force change |
| D-004 | Local-first SQLite and immutable artifact store | Simple offline state, transactions and portable backup | Server DB after genuine multi-user need |
| D-005 | Typed mutation + beam search initial optimizer | Lower complexity and auditable baseline | Add MCTS/GEPA once repeatable empirical need exists |
| D-006 | Independent deterministic evaluator with sealed test | Reduces reward hacking and overfit | Human grading where deterministic oracle infeasible |
| D-007 | Generated code remains sandboxed even when approved | Limits impact of compromised skill/generated package | Never relax for MVP |
| D-008 | Capability broker outside evolvable runtime | Self-modification must not escalate authority | Never relax for MVP |
| D-009 | OpenAI-compatible local endpoint first | Vendor independence/affordable repeat tests | Optional cloud models only with explicit consent |
| D-010 | Browser-first, OS-native scoped second | Cross-platform broad control has high security/compatibility cost | Expand support matrix only after per-platform tests |
| D-011 | Agent Skills SKILL.md + XP artifact manifest | Portable knowledge + security provenance | Reconcile with actual standard revision as needed |
| D-012 | Separate release trains for Python SDK and desktop | Desktop signing/OS binaries carry distinct gate | Coordinate version manifest in future |
