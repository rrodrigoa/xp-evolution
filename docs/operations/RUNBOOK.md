# Operations & local development runbook

## Bootstrap / run deterministic scaffold

```bash
python -m venv .venv
# Activate venv for your shell; PowerShell: .\.venv\Scripts\Activate.ps1
python -m pip install -e '.[dev]'
python -m pytest -q
python -m ruff check .
python -m ruff format --check .
python -m mypy src/xp_libs_evolver
python -m pytest --cov=xp_libs_evolver --cov-branch --cov-report=json --cov-report=term-missing
python tools/check_critical_coverage.py coverage.json
python tools/validate_blueprint.py
python -m build && python -m twine check dist/*
python tools/verify_dist.py
```

The current scaffold only validates graph structures and patch preflight. `python -m xp_libs_evolver` exposes a help statement; model execution/desktop not yet built.

## Live local model smoke (P1+; optional)

- Run Ollama or other OpenAI-compatible endpoint locally. Set `EVOLVER_MODEL_BASE_URL`, `EVOLVER_MODEL_NAME`, `EVOLVER_LIVE_EVAL=1`; never store credential in repo. Confirm endpoint privacy/network behavior, model context window and bounded budgets. Record exact model digest and model server version if possible.
- Do not make CI depend on local GPU, paid API, remote browser login or raw user files. Test with synthetic data; capture aggregate tokens/latency, not private prompt content unless opt-in.

## Investigations / evidence

1. `evolver diagnostics export` (implemented P6) must produce redacted bundle: source code/version hashes, relevant graph IDs, sanitized timeline, last error, sandbox backend, observed costs, user approvals without raw secrets.
2. Reproduce using sealed evaluation manifest, fake endpoint and pinned tool/skill/node versions.
3. If risky behavior, invoke stop/revoke all affected grants and quarantine generated artifacts before restart.
4. For promotion regressions, rollback graph pointer via CAS and leave existing executions pinned; do not rewrite traces.

## Upgrades and recovery

- Backup user DB and manifests before migration, test restore and backwards compatibility; never silently drop unsupported state.
- On loss of authorized sandbox, disable generated-code execution and explain missing host prerequisite.
- On failure of desktop sidecar auth or Tauri IPC handshake, reject operations rather than open unauthenticated listening socket.
- No automatic publication or privilege-elevated installer update from model-generated code.
