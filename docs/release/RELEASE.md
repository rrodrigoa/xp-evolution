# Shipping plan: Python SDK + native desktop, TestPyPI/PyPI, signed installers

**Release configuration requires human authority.** The workflows in this blueprint are starter templates; Codex must update/action-pin, audit and execute them in the actual new repository. No PyPI account, GitHub environment, signing credential or existing app installer is configured by this archive. This document describes *release gates*, not evidence of releases already shipped.

## Repository & workflows

- Branch `main` protected: PR required, CODEOWNERS review, required CI/security checks, no force push, no bypass without documented incident, ideally immutable workflows policy. `merge_group` support for merge queues.
- Tag rule `v*`: protect creation/deletion/move, maintainers/release-manager only; signed annotated tags where team policy allows. Tag exactly matches `[project].version` and desktop app version(s) or an explicit coordinated release manifest.
- Workflow `.github/workflows/ci.yml`: quality, platform tests, build/smoke; `release-python.yml`: tagged release with build-once, TestPyPI verify then PyPI OIDC; `desktop.yml`: on release tags and manually gated OS signing/dist; production release blocked until P6.
- GitHub environments: `testpypi` no secrets and OIDC trusted publisher; `pypi` with **required reviewer** and deployment restrictions; `desktop-release` required reviewer/signing secrets with protected refs. Use `id-token: write` only in publishing/attestation jobs.
- GitHub Actions permissions `contents: read` by default, SHA pinned action refs, `persist-credentials: false`, no `pull_request_target` execution of untrusted PR code, dependabot updates with review.
- Contributor development builds do not require publishing credentials, code signing certs or network model keys.

## Python build and Trusted Publishing sequence

1. P0: Validate `xp-evolutions` PyPI name and legal ownership; reserve/register as authorized (do not assume available). Confirm compatible LangVision dependency version and packaging. CI builds wheel+sdist and installs wheel in a clean venv.
2. Before first release, configure PyPI and TestPyPI trusted publishers bound to EXACT repository owner/name, workflow file `release-python.yml`, and environments `pypi` / `testpypi`. No long-lived PyPI token.
3. After all tests and manual go/no-go, the operator sets the version, verifies the changelog and artifact inventory, creates a protected `vX.Y.Z` tag, and manually dispatches the release workflow on that tag. The workflow checks the version and installed platform gate before building and collecting artifact hashes and the build SBOM.
4. **Build exactly once**; upload artifacts and SHA256SUMS to GitHub Actions artifact, download in TestPyPI job, verify hash, publish using PyPA's maintained action with OIDC, no credentials at build stage.
5. Verify published TestPyPI distribution by downloading **without dependencies** and comparing wheel/sdist file hashes to build artifacts; install downloaded artifact in new virtual environment using dependencies from primary PyPI as necessary; run import + CLI smoke.
6. Human approval `pypi` job, exact artifact reused, check SHA256SUMS again; publish to production PyPI using OIDC. Verify index metadata/digests and installed wheel in clean environment. Create release notes and provenance link (maintainer action, not unreviewed model).
7. Do not mark published version as complete until smoke and integrity verified. Prevent re-upload of existing version, handle partial TestPyPI failure with exact recovery instructions. Production releases immutable; patch forward, never overwrite wheel.

**Reference:** https://docs.pypi.org/trusted-publishers/using-a-publisher/ and https://packaging.python.org/en/latest/guides/publishing-package-distribution-releases-using-github-actions-ci-cd-workflows/

## Desktop build/signing pipeline

- Tauri 2 app separately reproducibly builds from tagged source; package includes verified Python runtime/sidecar and pinned LangVision dependency. Installers must not download arbitrary executables at first run.
- Windows: produce MSI/EXE; Authenticode sign with approved code-signing certificate/service, verify signature, fresh install/uninstall/upgrade tests (test Windows 11 versions). No plain secret/private key in repository.
- macOS: build notarized, signed DMG/App bundles (Intel+Apple Silicon matrix as supported); Apple Developer ID signing, hardened runtime and entitlements as required, notarization/stapling and Gatekeeper verification in clean VM. Do not ask users to disable Gatekeeper.
- Linux: build DEB/RPM/AppImage as distribution policy allows, document distro/libc/WebKit/Wayland deps, checksum/signature strategy and clean install/uninstall. Real sandbox backend compatibility matrix required.
- Desktop update transport: signed update manifest/package with verified public key pinned in trusted shell; no LLM-controlled update URL, no generated-code ability to overwrite executable. Rollback signed release if upgrade fails.
- Artifact attestations using GitHub's maintained `actions/attest` when enabled for repo and permissions; CycloneDX SPDX SBOM for Python, Rust and npm dependencies; malware and CVE scanning.
- Release UI screenshot/CI build is *not* proof native automation works; run E2E in installed apps on all three OS with actual permissions and sandbox.

## Version & compatibility

- Semantic version: initial `0.1.0` blueprint scaffold, then internal P1..P5 pre-release versions; e.g. first shipping MVP `0.6.0` after phase 6, not guaranteed or reserved. Avoid forcing release version to follow phase index if incompatible API changes occur.
- Maintain `compatibility.json` with Python, platform, LangVision IR/runtime/SDK, Rust/Tauri, generated node sandbox API, model endpoint protocol versions.
- Do not treat changing an active workflow's graph as safe; pinned versions and migration scripts with rollback must be executed before accepting new platform binary.
- Enterprise/privacy claim only after security review and validated deployment controls. Public README must describe unsupported platforms/isolation differences.

## Required operator GitHub settings checklist

- [ ] Repository created with appropriate license/name and only authorized maintainers.
- [ ] Branch rules for `main` and required checks, CODEOWNERS / reviews.
- [ ] Protect `v*` tags from movement and unauthorized creation.
- [ ] Create environments `testpypi`, `pypi`, `desktop-release` and restrict deploy branches/tags.
- [ ] Require reviewer for `pypi` and `desktop-release`; review the TestPyPI→PyPI checksum step.
- [ ] Create **both** PyPI and TestPyPI trusted publisher configurations with exact workflow name and environment.
- [ ] Add signing secret integration from approved credential store; do not store developer keys in environment vars for PR jobs.
- [ ] Enable Dependabot/security advisories, code scanning, optional attestations and repository private security reporting.
- [ ] Confirm test runner rights/costs; enforce security jobs and platform matrix required on release branch/tag.
- [ ] Review release checklist, support policy, license, notices, migration and changelog.

## Release readiness report skeleton

`docs/evidence/release-readiness.md` must list: release candidate SHA and tag, diff from previous, reviewer and approval event, all unit/negative/penetration test logs, coverage, SBOM, dependency/CVE status, LangVision contract version, sandbox backend verification per OS, Tauri sidecar IPC security tests, installation tests + screenshots per OS, privacy/telemetry test, notarization/signature verification, TestPyPI package names/SHA, PyPI SHA, desktop artifact SHA and URLs, known limitations, operator go/no-go and rollback procedure.

## Kill switch / incident response

Revoke tools/artifacts with policy registry; affected agents must fail closed. Do not claim ability to remotely uninstall generated code if users are offline. Ship patched signed binary, publish security advisory, notify affected users and revoke compromised signing or publication credentials if necessary. Restore from last good graph/skill revision, never silently undo user actions in third-party services.
