# Try XP Evolver now — no LLM key, network, LangVision or desktop required

This archive already includes a **tiny runnable, honest POC**. It validates and mutates an agent graph and compares two graph variants on an explicitly **synthetic** test fixture. It does **not** use models, access websites, run a LangVision graph, write new skills or prove real-world agent improvement. Those arrive in later vertical slices.

## Windows PowerShell

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[dev]'
.\.venv\Scripts\python.exe -m xp_libs_evolver demo --out .evolver-demo/first
.\.venv\Scripts\python.exe -m xp_libs_evolver validate contracts/examples/graph-v1.json
.\.venv\Scripts\python.exe -m pytest -q
```

If already installed and `py` not available, replace `py -3.12` with an installed Python 3.12+ executable. On a rerun of the demo use a new `--out` directory; existing result files are protected from overwrite.

## macOS/Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e '.[dev]'
.venv/bin/python -m xp_libs_evolver demo --out .evolver-demo/first
.venv/bin/python -m xp_libs_evolver validate contracts/examples/graph-v1.json
.venv/bin/python -m pytest -q
```

### Even without installing dependencies

If Python 3.12+ is available and the importable package hasn't been installed:

```bash
PYTHONPATH=src python3 -m xp_libs_evolver demo
```

PowerShell equivalent: `$env:PYTHONPATH='src'; py -3.12 -m xp_libs_evolver demo`.

## Observe and experiment

Read `.evolver-demo/first/graph-before.json`, `graph-after.json`, `proposal.json`, `evaluation.json`, and `run-manifest.json`. You should see a `verify` node inserted between `research` and `finish`, with synthetic fixture scores and artifact hashes. The manifest states `langvision_executed: false` and `model_calls: 0`.

Try a negative scenario: copy `contracts/examples/graph-v1.json`, add `"grants":["host.shell"]` at graph root, run `validate` on it. Validation **must reject** it; this is graph schema checking, *not* a security sandbox.

## Give Codex its first job

Paste: `Read AGENTS.md, NEXT_TASK.md and STATUS.md. Finish just the next incomplete vertical slice and demonstrate it with a real command. Keep xp-evolver demo running, execute focused tests, update evidence and stop.`

There are 36 ordered slices (V00–V35) across original phases 0–6. Each is small enough to be split further, and the first four do not require any LangVision integration. **Do not wait for all six phases before using the product.**
