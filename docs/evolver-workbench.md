# XP Evolver V2 — Ship something usable at every Codex turn

**Project:** `xp-evolutions` — self-evolving, local-first agents powered by LangVision.
**This archive:** V2 research + full Phase 0–6 distinguished-engineer blueprint **plus a tiny executable offline POC**, designed for short Codex turns over multiple days.
**Research baseline:** November 11, 2026. **Current product maturity:** a working CLI through the meta-evolution showcase, plus a Windows desktop preview verified with its bundled sidecar. See [STATUS.md](../STATUS.md) for the release gates.

## Try the very first deliverable today

```bash
# Python >=3.12. No model or internet required after Python is present.
PYTHONPATH=src python -m xp_libs_evolver demo --out .evolver-demo/first
PYTHONPATH=src python -m xp_libs_evolver validate contracts/examples/graph-v1.json
PYTHONPATH=src python -m xp_libs_evolver propose \
    contracts/examples/graph-v1.json contracts/examples/proposal-v1.json \
    --out .evolver-demo/candidate.json
```

On Windows PowerShell, use `$env:PYTHONPATH='src'` then `py -3.12 -m xp_libs_evolver ...`, or install the project in a virtual environment. See [START_IN_60_SECONDS.md](../START_IN_60_SECONDS.md) for full Windows/macOS/Linux commands, tests, and how to try a negative security-contract case. `propose` requires the parent output directory to exist and never overwrites an existing file. The offline demo uses a synthetic fixture score.

With the trusted sibling checkout available, install the optional runtime in the active virtual environment and run the two-node fixture:

```console
python -m pip install -e ".[langvision]" -e "../xp-libs-langvision[runtime]"
xp-evolver doctor --langvision ../xp-libs-langvision
xp-evolver demo --engine langvision
```

The local model smoke is opt-in. Supply the OpenAI-compatible loopback URL and
model at invocation:

```console
python -m pytest tests/test_live_model.py --model-url YOUR_LOOPBACK_URL --model-id YOUR_MODEL_ID
```

## Desktop and roadmap

The [desktop guide](../desktop/README.md) covers the portable Windows executable, project chats, agent graph editing, and the local model and mock MCP setup. The 36 ordered slices V00–V35 each have a command, acceptance criteria and an evidence file. See [NEXT_TASK.md](../NEXT_TASK.md) for the current scope.

## Read in this order

1. [START_IN_60_SECONDS.md](../START_IN_60_SECONDS.md): run the offline POC right now.
2. [NEXT_TASK.md](../NEXT_TASK.md): exactly one Codex task at a time.
3. [CODEX_START_HERE.md](../CODEX_START_HERE.md) + [AGENTS.md](../AGENTS.md): authoritative behavior and security.
4. [docs/delivery/VERTICAL_SLICES.md](delivery/VERTICAL_SLICES.md) and [SLICES.json](../SLICES.json): precise increment ordering, demonstrations and gates.
5. [docs/delivery/CODEX_SESSION_PROTOCOL.md](delivery/CODEX_SESSION_PROTOCOL.md) and [docs/delivery/QUALITY_PER_SLICE.md](delivery/QUALITY_PER_SLICE.md): low-credit, multi-day work and test evidence.
6. [docs/delivery/LANGVISION_PROGRESSIVE_INTEGRATION.md](delivery/LANGVISION_PROGRESSIVE_INTEGRATION.md): incrementally unlock real LangVision runs without reimplementing LangVision.
7. [docs/delivery/DEMO_LADDER.md](delivery/DEMO_LADDER.md) and [docs/delivery/USER_JOURNEYS.md](delivery/USER_JOURNEYS.md): progressive user-visible value.
8. [docs/phases/PHASE_0.md](phases/PHASE_0.md) through [docs/phases/PHASE_6.md](phases/PHASE_6.md): complete end-state feature/gating detail.
9. [docs/research/LANDSCAPE.md](research/LANDSCAPE.md), [docs/architecture/SYSTEM.md](architecture/SYSTEM.md), [docs/langvision/REQUIREMENTS.md](langvision/REQUIREMENTS.md), [docs/security/THREAT_MODEL.md](security/THREAT_MODEL.md), [docs/evaluation/EVALUATION.md](evaluation/EVALUATION.md), [docs/release/RELEASE.md](release/RELEASE.md): deep engineering references preserved from V1.
10. [STATUS.md](../STATUS.md) and `docs/evidence/slices/`: recover exact state of implemented, verified and blocked increments.

## The delivery ladder

| Stage | Incremental user-visible value |
|---|---|
| Offline POC (included) | Validate, propose and inspect a candidate graph; compare synthetic evaluation and manifest |
| Real LangVision (V05) | First actual 2-node graph execution, trace and stable version proof |
| Adaptive agent (P1) | Goal → plan → graph → execution → model selection → trace |
| Capability acquisition (P2) | Research and generate reusable skill / sandboxed node with permission review |
| Graph evolution (P3) | Compare candidates, held-out evaluation, promotion and rollback |
| Persistent experience (P4) | Save, restart, retrieve and reuse verified skill / topology |
| Meta-evolution (P5) | Bounded self-optimization of planner topology, not policy kernel |
| Desktop (P6) | Tauri app grows from read-only viewer to interactive approved tools, cross-OS installers |

Every stage must preserve the previous stable demo; full Phase 6 security and release requirements remain non-negotiable.

## Architecture rules

- LangVision is the runtime/IR/compiler/observability engine; XP Evolver is the orchestrator/evaluator/memory/desktop/policy consumer. The included offline graph module is a pure proposal/validation tool, **not** a LangVision substitute.
- Models do not grant themselves permissions. Generated skills/codes/graphs and internet content are untrusted. Execute generated code only in independent verified sandbox. No sandbox means deny.
- Never claim unverified metrics or real runs from fixtures. Keep default tests offline; cloud models, outbound browsing and host automation explicitly opt-in.
- Full release requires Python branch coverage ≥90%, critical code ≥95%, adversarial tests, real cross-platform installed checks and signed/verifiable packages with human release approval.

## Distribution and repository layout

Unzip **contents** into the root of a *new* XP Evolver Git checkout. Review before overwriting any existing files. Keep LangVision as a separate sibling checkout or versioned wheel (do not extract this archive over LangVision).

- `src/xp_libs_evolver/`: immediately usable offline POC, future real Evolver SDK/CLI.
- `SLICES.json`, `NEXT_TASK.md`, `STATUS.md`: multi-session Codex progress tracking.
- `docs/delivery/`: vertical slices and micro-turn process; `docs/phases/`: comprehensive Phase 0–6 destinations.
- `contracts/`: schema/mutation examples; `tests/`: positive/negative tests; `tools/`: validators and packaging checks.
- `.github/workflows/`: fast CI + progressive matrix, TestPyPI/PyPI and desktop gates.

**Check package name availability and actual LangVision APIs before publishing.** The blueprint is ready to start, not a claim that all production gates already pass.
