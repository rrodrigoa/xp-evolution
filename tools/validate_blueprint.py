"""Offline lint for source-independent XP Evolver blueprint files."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = (
    "CODEX_START_HERE.md",
    "NEXT_TASK.md",
    "START_IN_60_SECONDS.md",
    "SLICES.json",
    "docs/delivery/VERTICAL_SLICES.md",
    "docs/delivery/CODEX_SESSION_PROTOCOL.md",
    "docs/delivery/SESSION_PROMPTS.md",
    "docs/delivery/RELEASE_TRAINS.md",
    "docs/delivery/ROLLBACK_AND_MIGRATION.md",
    "docs/delivery/FEATURE_FLAGS_AND_COMPATIBILITY.md",
    "docs/delivery/FEATURE_PRIORITIZATION.md",
    "AGENTS.md",
    "STATUS.md",
    "docs/research/LANDSCAPE.md",
    "docs/research/SOURCES.md",
    "docs/langvision/REQUIREMENTS.md",
    "docs/architecture/SYSTEM.md",
    "docs/architecture/CONTRACTS.md",
    "docs/security/THREAT_MODEL.md",
    "docs/evaluation/EVALUATION.md",
    "docs/evaluation/TEST_MATRIX.md",
    "docs/release/RELEASE.md",
    "docs/operations/RUNBOOK.md",
    "contracts/schemas/graph.schema.json",
    "contracts/schemas/proposal.schema.json",
    "contracts/schemas/skill-manifest.schema.json",
    "contracts/schemas/capability-request.schema.json",
    ".github/workflows/ci.yml",
    ".github/workflows/release-python.yml",
    ".github/workflows/desktop.yml",
)


def main() -> None:
    missing = [name for name in REQUIRED if not (ROOT / name).is_file()]
    if missing:
        raise SystemExit(f"Missing blueprint files: {missing}")
    for stage in range(7):
        phase = ROOT / f"docs/phases/PHASE_{stage}.md"
        if not phase.is_file() or "Gate" not in phase.read_text(encoding="utf-8"):
            raise SystemExit(f"Phase file missing gate: {phase}")
    for path in sorted((ROOT / "contracts").rglob("*.json")):
        json.loads(path.read_text(encoding="utf-8"))
    # Schemas must reject forged permission/grant fields. Stronger tests in pytest.
    graph_schema = json.loads((ROOT / "contracts/schemas/graph.schema.json").read_text())
    if graph_schema.get("additionalProperties") is not False:
        raise SystemExit("Graph schema must reject unknown root fields")
    proposal_schema = json.loads((ROOT / "contracts/schemas/proposal.schema.json").read_text())
    ops = proposal_schema["properties"]["operations"]["items"]["properties"]["op"]["enum"]
    if any("grant" in value or "policy" in value or "evaluator" in value for value in ops):
        raise SystemExit("Proposals must not mint authority or mutate evaluator")
    from validate_roadmap import validate as check_roadmap

    check_roadmap()
    print(f"Blueprint checked: {len(REQUIRED)} required files, 7 phases, JSON examples & schemas")


if __name__ == "__main__":
    main()
