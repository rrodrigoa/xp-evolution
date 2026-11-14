# Progressive delivery channels — no wait-until-the-end releases

## 1. Local runnable increments (V00 onward)

Every slice produces a tagged evidence bundle **inside the local repo** (demo command/output, immutable fixture hash, tests and changed files). No public version release required after each Codex turn. You can try the new behavior locally immediately, including before any desktop UI exists. A pass in this lane is explicitly *development quality*, not production safety proof.

## 2. CI preview artifacts (early milestones)

- PR: run fast offline Python lint/type/pytest/contracts/smoke with no secrets. Upload test artifacts/logs; optional unsigned wheel and ZIP preview for personal use. Avoid expensive OS builds in every tiny PR.
- Push main or manual `workflow_dispatch`: fuller Windows/macOS/Linux tests and package build. Fail on any platform the feature claims to support.
- Phases P0/P1 can distribute unsigned local preview wheels with unmistakable prototype labels. Never present as trusted auto-update or signed release.
- At V29, add Tauri development app first. At V34, create OS-specific **unsigned preview installers** with supported-platform table and end-to-end install smoke. Preview is not signed production.

## 3. Python package candidate (when actual SDK is useful)

Follow existing reference workflows: reproducible wheel+sdist, pinned dependencies, lint/type/coverage, unit/negative/adversarial suite, dependency audit, SBOM and provenance, artifact SHA256, test exact built artifact, publish TestPyPI through OIDC using environment approval, verify immutable wheel equality, then **manual promotion** to PyPI environment. Do not publish a synthetic-only POC as an autonomous agent.

## 4. Desktop production (V35)

Must have code-signing identity, notarization where applicable, platform-scoped security matrix, installed E2E and explicit limitations. Release environment approval is human owned. Unsigned artifacts may be distributed as previews but must not be mislabeled as safe production binaries.

## Release readiness signals

- `green-fast`: local/PR deterministic correctness, no privileged tests claimed.
- `green-integrated`: genuine LangVision/runtime tests, sandbox or network provider as needed.
- `green-platform`: installed tested OS-target artifacts and scoped native adapters.
- `green-production`: supply-chain signature, security review, official distribution approvals and actual receipts.

No single metric can replace a release checklist. Positive/negative coverage and real risk-tier testing must increase as the software acquires authority.
