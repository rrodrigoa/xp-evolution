# Skill catalog benchmark — 24 November 2026

This is a measured development benchmark, **not a completed release-quality ranking assessment**.

## Counts and provenance

- Allowlisted publisher sources: 9. Live discovery succeeded for all nine at exact commit SHAs.
- Discovered SKILL.md paths across those sources: 637.
- Downloaded corpus benchmark: 3 repositories, 440 inspected SKILL.md paths,
  417 license-recognized imports and 23 skipped paths. Zero project enrollments enabled.
- “Imported/active text” is a storage status, not a security review. These imports
  have not received independent human instruction-content review.

| Repository corpus | Exact Git commit | Imported | Skipped |
|---|---|---:|---:|
| microsoft | `47eb3888eb42aef074fcb617931bf6e5934e45d9` | 214 | 1 |
| community | `4c2ea06aa2aba5465a0f088228283f34fc9dae5b` | 167 | 14 |
| openai | `49f948faa9258a0c61caceaf225e179651397431` | 36 | 8 |

Full per-file hashes, nearest license-file proofs and skip reasons are in
`evidence/*-import.json` and `evidence/skill-benchmark.json`. GitHub publisher tree
SHAs/counts are in `evidence/source-discovery.json`. Corpus bodies were downloaded
without executing their scripts and are excluded from the source release.

## Measurements

Native better-sqlite3, Node 24.14.1, Windows, in-memory database; scan plus complete
index build measured together. Search samples: 15 labeled queries × 20 repeats.

| Metric | Result |
|---|---:|
| Recall@10, sparse identity labels | 0.667 |
| Precision@5, sparse identity labels | 0.133 |
| Search p50 | 8.07 ms |
| Search p95 | 13.12 ms |
| Corpus scan + indexing | 2.81 s |
| Process maximum RSS | 182.7 MiB |

Labels identify one known relevant skill for each topic; they are sparse and not
exhaustive independent human judgments. Precision is therefore conservative and
cannot be used as a final quality score. Query-level ranks and exact top-ten scored
results are preserved. Topics include Playwright and misspelling, C#, Python, Rust,
TS, React, Git, API testing, deployment, observability, security, PowerShell,
Windows UI automation and a Spanish query.

FTS5 prefix/body retrieval and trigram fallback are deterministic. Exact-name
candidates and C#/TS/JS/PowerShell aliases prevent common acronym misses. Weak
PowerShell/Windows coverage and broad-query relevance remain visible in the results.

## Scaling and update correctness

The automated **1,200-path synthetic fixture** verifies scan determinism, stable
hash manifests, transactional rollback, index population, zero automatic activation
and exact-name lookup. It is not 1,200 authentic skills and is not included in the
real-corpus quality metrics. NTFS junction rejection was tested on this Windows host.
Native SQLite tests cover reindexing immutable upstream revisions, project pins,
notes CAS, execution-pinned re-reads, revocation and rollback.

The requested >1,000 distinct licensed-skill quality gate remains open: the current
nine allowlisted trees total only 637 paths before license filtering. Additional
licensed corpus and independent relevance judgments are required. Do not substitute
duplicates or synthetic instructions for that release gate.
