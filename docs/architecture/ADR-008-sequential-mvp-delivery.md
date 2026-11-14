# ADR-008 — Sequential MVP delivery

Accepted for this work on 2026-11-11.

The project owner requested continuous delivery through V35. This supersedes
the original one-slice-per-invocation stop rule for this work. The slice order,
independent verification, offline smoke test and evidence ledger still apply.
Security, external approval and release gates govern their respective slices.

The project and distribution use `xp-evolutions`. The runnable `xp-evolver`
command and existing `python -m xp_libs_evolver` entry point remain supported.
