# XP Evolutions release readiness

**Decision on 2026-11-12 UTC** — the Windows unsigned preview is usable. Production release remains blocked.

## Observed local evidence

- Windows install, bundled sidecar, native LangVision run, trace render and uninstall passed with the preview installer. SHA-256 `a0f4dcb62b7aca1ad5522aa2816a59a52b93cc9269912f51e943229f1b937e8a`.
- Python wheel and source archive passed build, Twine and archive integrity checks. The wheel installed into a fresh Python 3.12 environment and the CLI offline demo passed.
- XP Evolutions passed 270 Python tests with two skips. Aggregate branch-aware coverage was 93.56%. The minimum across seven critical modules was 95.94%. Ruff, mypy, three frontend tests and one Rust test passed.
- The unchanged LangVision checkout passed 45 existing runtime, operation graph and Consilium regression tests. The SDK was loaded from the reviewed local working tree.
- The optional live Ollama smoke passed with `qwen2.5:0.5b` after model load. Its endpoint and model are supplied at invocation. Default tests stay offline.
- Python and npm advisory scans returned zero vulnerabilities. RustSec returned zero vulnerability entries and two informational warnings. The `proc-macro-error` maintenance warning and the `glib` iterator warning need disposition in the native release review. [RustSec maintenance advisory](https://rustsec.org/advisories/RUSTSEC-2024-0370.html) · [RustSec iterator advisory](https://rustsec.org/advisories/RUSTSEC-2024-0429.html)
- A CycloneDX 1.6 build-dependency inventory of 605 components passed schema validation. The separate hash inventory records the exact wheel, source archive and Windows installer used in local checks.

## Gates still open

1. Provide an immutable LangVision source revision containing the locally verified SDK and run the hosted desktop preview workflow for Linux and macOS. Current upstream `main` still points to the initial commit. Windows is the only installed platform verified here.
2. Complete supported-platform and isolation evidence, including the Rust advisory review and the native approval interactions. The Windows research and note workflows have programmatic boundary tests.
3. Configure and verify approved Windows signing, macOS signing/notarization and Linux release signatures. Collect installed evidence against those exact artifacts.
4. Configure and authorize the TestPyPI and PyPI trusted publishing environments. The manual protected-tag workflow builds once and checks both published archive hashes before production promotion. A human go/no-go and publication are pending.

Detailed records are in [V34](slices/V34.md) and [V35](slices/V35.md).
