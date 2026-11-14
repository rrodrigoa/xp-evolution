# Complete test taxonomy and release-grade gates

## Hierarchy / expected suites

| Category | Test implementation target | What must be proven |
|---|---|---|
| Unit / positive | Python pytest, Rust cargo, TS vitest | graph validator, patches, budget, model routing, state transitions, content hashes |
| Unit / negative | pytest parameterized/Hypothesis | bad schemas, ports, cycles, stale refs, missing models, tool absence, denied grants |
| Contract | test fakes + actual LangVision SDK | correct API adapters, semver mismatch, compile/run/pause/diff/pin/cancel, no hidden fork |
| Integration | SQLite/temp workspace, isolated fake HTTP/MCP/Playwright | planner→LangVision→events→graded candidate, generated tool staging |
| Adversarial security | hermetic attack fixtures + real sandbox provider | prompt injection, SSRF, exfil, symlink escape, fork/resource abuse, test poisoning |
| Fault/recovery | kill process, disconnect, disk/full, corrupted DB | safe checkpoints, idempotent side effects, no duplicate actions, journal recovery |
| Fuzz/property | Hypothesis | canonical serialization stable; mutation atomic; no orphan edges; no forbidden mutation |
| Evaluation / benchmark | independent grader with fixed manifest | paired baseline, sealed heldout, result stats, rollback, no metric tampering |
| Desktop component | TS/vitest/react testing lib | approval dialogs, diff, capability status, no false action claims |
| Desktop E2E | Playwright + packaged app smoke/manual automation harness | user journeys A–F on Win/macOS/Linux with exact OS versions |
| Supply chain | pip-audit, npm audit, cargo audit, SBOM and attest | package/installer integrity, dependency CVE/license and release signing |

## Quality thresholds

- **Python owned source**: overall ≥90% **branch** coverage; graph validation, evolution promotion, capability broker and authorization ≥95% branch per critical module. `tools/check_critical_coverage.py` must enforce file-specific minimum; intentional untested lines require written reason/review, not arbitrary exclusions.
- **Rust**: unit/integration tests for all broker commands, dangerous error conditions and Tauri capabilities. Establish coverage target at P6 with `cargo-llvm-cov` or verified equivalent; do not invent until tooling available; enforce critical broker allow/deny branch tests.
- **TypeScript**: ≥85% line/branch for app state, IPC client, approvals and graph diff; UI visual snapshots add coverage but do not substitute for logic tests.
- 100% enumerated security *decisions/denial types* have exercised tests. It is not realistic to claim 100% arbitrary code execution behavior; establish proven threat-model coverage and actual platform containment evidence.
- All default CI tests deterministic, offline, without network or paid model credentials. Online smoke runs as explicit manual tests with artifact.
- Zero unreviewed high/critical vulnerabilities in release dependencies and no failed mandatory secret/permission/sandbox tests. Ongoing SCA scanning configured.

## Negative/security test inventory (minimum)

- Invalid YAML tags/aliases/billion laughs; duplicate keys; unrecognized graph version; huge/syntactically hostile graph; null/non-UTF8 payload; duplicate IDs; missing port; type mismatch; unbounded loop; unreachable node; dangling subgraph.
- Mutation tries `grant_permission`, `replace_evaluator`, `update_kernel`, add unknown operation, stale `base_digest`, partial transaction, concurrent promotion.
- Fake LLM outputs prompt injection, malformed JSON, invalid tool schema, hallucinated tool, repeated same action, budget exhaustion, no response, slow partial stream, large context.
- HTTP browser tools SSRF to `127.0.0.1`, IPv6 loopback, cloud metadata, open redirect, DNS rebinding, private IP, credentialed URL, file scheme; network policy and Browser data leaks blocked.
- Generated worker reads fake SSH/private files, reaches host socket, arbitrary subprocess, repeated fork, reverse shell to local fake listener, disk fill, memory growth, output flood, Python import escape.
- Memory: malicious source text recorded as user instructions, forged verified result, revocation/replay, injected cross-workspace source, unsafe derived memory, corrupted SQLite schema.
- Desktop: local IPC without token/session, bad origin, expired grant, forged Rust command, UI approval replay, changed args, accidental global screen capture, clipboard read, autosend email.
- Release: malicious fork PR cannot publish; mismatched tag/version, wrong TestPyPI artifact, missing reviewer, untrusted build artifact, signing failure, update signature tampered.

## CI matrix recommendation

- Python: Ubuntu, Windows, macOS on supported CPython 3.12 and 3.13; optional 3.14 after dependency compatibility; at least one primary full matrix each PR.
- Tauri: Windows x64, macOS arm64 and x64 where runner capacity available, Linux x86_64; distinguish *build succeeds* from installed GUI real E2E proof. Packaging smoke tests on clean VMs.
- `lint/type` independent job; `unit/contract/integration` job; `security` job; `build-verification` job; release tag job reruns mandatory gates and uses exact built artifact.
- Mark OS-specific sandbox tests **required to enable that feature**, not skipped with green due to platform missing. A disabled feature must be surfaced as `UNSUPPORTED` in capabilities and support matrix.

## Test fixtures control

Sealed holdouts are not included inside the optimizer source or user-facing build. User-visible sample fixtures are not legitimate evaluation holdout. Security fixtures with fake canary secrets must never contain real secrets, and tests should assert no canary bytes in network observer, logs or output.

## Required evidence artifacts for each P1–P6

`junit.xml`, `coverage.xml/json`, `ruff/mypy` log, cargo/TS reports once introduced, deterministic fixture manifest/hash, security test results, graph diff/revision snapshot, trace JSON sanitized, optional hardware/platform metadata, and phase decision. Record commands/versions and actual pass/failure; never manufacture scores.
