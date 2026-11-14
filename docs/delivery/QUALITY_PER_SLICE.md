# Quality, security, and release progression by vertical increment

The product must remain **usable** at every slice and **honest** about its maturity. Gate checks increase with the risk of the feature; early sandbox isolation/desktop signing isn't required to use a graph-only offline POC, but cannot be skipped once those capabilities are enabled.

## Gates on every slice

1. Prior demo smoke passes; new user-facing demo runs and is documented, including exact mode and limitations.
2. Positive and negative tests for changed behavior; regression for fixed bugs. Abuse and threat-model tests for any change crossing trust boundary.
3. No unauthorized file/system/network/model side effects. No fake result labeled real; no silent cloud fallback.
4. Ruff/mypy/pytest relevant modules green (or documented blocked). Code coverage of changed code tracked; **at phase gates** ≥90% overall branch and ≥95% critical modules, not a fake local 100% used to claim full MVP.
5. Artifacts, hashes, commands and failures written to evidence; `NEXT_TASK.md` updated. A disabled feature stays disabled rather than bypassing trusted broker.

## Risk-tier table

| Tier | Examples | Before enabling feature | CI scope |
|---|---|---|---|
| R0 pure | graph schema, planner preview, diff, synthetic fixtures | Structural and input validation | fast unit/contract on every PR |
| R1 read-only offline | local graph view, own metadata catalog | file boundary, privacy, invalidation, XSS tests | fast + DB/file tests |
| R2 model/network | local endpoint, allowlisted read-only HTTPS | explicit opt-in, timeouts, SSRF/rebinding/redirect, prompt injection, budgets | fast fake + opt-in integration |
| R3 generated code | sandboxed Python node, installed browser | independently verified isolation and policy enforcement; fail closed when absent | isolated real-provider red-team on dedicated CI/runner |
| R4 host action | filesystem write, OS automation, sending data | exact-argument consent, revocation, audit, rollback/compensating action | targeted OS installed integration |
| R5 release | public artifacts and auto-updates | SBOM, source provenance, signing, TestPyPI/verified PyPI, human review | full OS matrix + install E2E |

## CI lanes to conserve effort

- `fast` (each PR): format/lint/mypy, offline deterministic tests, contract/schema validation, package import, smoke of latest implemented demos. **No live models, downloads, desktop runners, or public publishing.**
- `integration` (PR or scheduled/manual): local LangVision installed contract tests, real sandbox provider where configured, SQLite restart/invalidation, mocked browser.
- `platform` (phase gate/PR for OS-dependent change): Windows/macOS/Linux Python + native app build and installed smoke when relevant.
- `adversarial` (security changes, pre-release): injected website/tool contents, privilege escalation, symlink/path escapes, resource exhaustion, evaluator tampering, sandbox escape, revocation race. Do not mock the kernel for final isolation proof.
- `release` (human approved): pinned wheels and signed installer verification, vulnerability/SBOM/provenance, versioned immutable release artifacts; release signing credentials never in PR jobs.

## Semantic version progression (illustrative; verify package-name registry)

- `0.0.x` local offline POC/prototype only; private/dev builds and optional PR artifacts. Existing `pyproject.toml` starts at `0.1.0`, so **do not automatically downgrade or overwrite released versions**.
- `0.x` preview increments; feature flags and supported API versions documented, no implied desktop production safety.
- MVP user distribution after V35 gates, when tested. Real PyPI and OS release decisions remain operator-approved.

Use feature-flag/capability declarations checked by implementation and UX, not strings that enable a function with no verified safety mechanism. Never promote an untested model-generated artifact just to meet a milestone.
