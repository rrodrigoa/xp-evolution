# V2 ZIP authoring baseline — November 11, 2026

**Scope:** offline scaffold inside the ZIP only. This is packaging evidence from the authoring container; it does **not** establish readiness of LangVision, autonomous agent execution, generated-code isolation or Windows/macOS/Linux desktop MVP.

Environment observed: Linux container, Python 3.13.5; no configured LLM endpoint, no LangVision checkout or privileged sandbox provider.

## Actually executed

- `PYTHONPATH=src python -m xp_libs_evolver demo --out .evolver-demo/first` — PASS, before/candidate hashes and **synthetic** fixture scores `3/6 -> 6/6`; model calls = 0, network calls = 0, `langvision_executed=false`.
- `PYTHONPATH=src python -m xp_libs_evolver validate contracts/examples/graph-v1.json` — PASS, graph digest reported.
- `PYTHONPATH=src python -m xp_libs_evolver propose contracts/examples/graph-v1.json contracts/examples/proposal-v1.json --out .evolver-demo/first/candidate-sample.json` — PASS; resulting candidate validation PASS.
- `PYTHONPATH=src python -m pytest --cov=xp_libs_evolver --cov-branch --cov-report=json --cov-report=term-missing --cov-fail-under=90 -q` — **81 PASS**; 100% combined statement/branch coverage for the **small included** `xp_libs_evolver` package. This percentage is *not* the eventual full MVP coverage.
- `python tools/check_critical_coverage.py coverage.json` — PASS; included graph core and other designated critical modules above threshold.
- `python tools/validate_blueprint.py` and `python tools/validate_roadmap.py` — PASS, 7 phases and 36 ordered slices.
- Parsed YAML for `ci.yml`, `desktop.yml`, `release-python.yml`, `preview.yml` — PASS on syntactic YAML parsing (not a GitHub Actions execution).

## Not run / not claimable

- Ruff, mypy, `python -m build`, Twine/dist checks and dependency audits: not run in authoring container because those tools are not installed. Their pipeline checks are specified in `.github/workflows/` and must be actually executed by Codex/CI before asserting package release quality.
- Windows and macOS Python, desktop native builds, genuine LangVision execution, actual LLM inference, threat-model sandbox escape suite, TestPyPI/PyPI publication, signer/notarizer and installed OS E2E: **not run** and remain future phase gates.

## Reproduction after unzipping

Follow `START_IN_60_SECONDS.md`, then give Codex `CODEX_START_HERE.md`. V00 must be verified independently on the user's own environment before marking that slice `VERIFIED` in `SLICES.json` or `STATUS.md`.
