---
name: evolver-implementation
summary: Implement the next independently usable XP Evolver increment while preserving LangVision security boundaries.
---

# XP Evolver V2 implementation skill

Use when Codex is tasked with XP Evolver. Read `NEXT_TASK.md`, `STATUS.md`, `AGENTS.md` and only the relevant slice's acceptance criteria from `docs/delivery/VERTICAL_SLICES.md`. Implement **one** slice or one safe substep per turn. Always demonstrate it with the exact command or UI action, test its positive/negative behavior, and update the evidence/next pointer. Stop instead of attempting all phases.

The included initial command `python -m xp_libs_evolver demo` is deliberately an offline synthetic illustration. Never call it LangVision execution or agent learning. Audit local LangVision at V04; add the first actual runtime at V05 with consumer tests and minimal upstream changes. No sandbox or policy bypass; any unsafe capability stays disabled when unsupported. CI is offline by default; live models are explicit opt-in.

After each turn report in this order: SHIPPED, TRY NOW, VERIFIED, LIMITATIONS/BLOCKERS, NEXT. Persist this in `STATUS.md` and `NEXT_TASK.md` for multi-day restarts. Longer architecture is in phase/docs references, not required to be re-read every turn.
