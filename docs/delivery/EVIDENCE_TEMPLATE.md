# Per-slice evidence template — copy into `docs/evidence/slices/Vxx.md`

```markdown
# Vxx — [name]

Status: NOT_STARTED | IN_PROGRESS [A/B/C] | VERIFIED | BLOCKED
Date (UTC): [actual]
Repository commit / branch: [actual or not in git]
Working tree changes: [paths]
Engine: offline-illustration | fake | **verified LangVision [SHA/version]** | desktop
Enabled capabilities / threat tier: [R0..R5]

## User demo
`[exact copy/paste command or UI steps]`
Input or fixture ID and hash: [real]
Actual output or redacted excerpt: [real]
What is NOT implemented yet: [explicit]

## Verification
- `[exact command]` — PASS/FAIL/NOT RUN with reason
- `[exact command]` — PASS/FAIL/NOT RUN with reason
Coverage: [actual numeric or not run; do not invent]
OS/Python/desktop environment: [actual]

## Security checks
- Allow: [test/reference]
- Deny/negative: [test/reference]
- Adversarial/host isolation: [test or NOT APPLICABLE in R0]
- No unexpected authority/network/LLM usage: [evidence]

## Blockers and rollback
[missing real dependency, constraint, exact follow-on]

## Next smallest step
`Vxx.y` or `Vyy`, limited to [one behavior]
```

Record a failed test in the ledger; don't change its assertion to make the dashboard green. Screenshots can be included for UI, but logs, hashes, and structured trace are primary evidence. Do not put credentials or third-party sensitive content into evidence files.
