"""V2 roadmap has one actionable, safe, ordered, evidence-backed target per slice."""

import json
from pathlib import Path

ROOT = Path(__file__).parents[1]


def test_roadmap_covers_all_phases_and_never_spends_by_default():
    data = json.loads((ROOT / "SLICES.json").read_text())
    assert data["schema_version"] == "evolver.slices.v2"
    rows = data["slices"]
    assert len(rows) == 38
    assert [r["id"] for r in rows] == [f"V{i:02}" for i in range(len(rows))]
    assert {r["phase"] for r in rows} == set(range(7))
    assert all(r["codex_budget"]["live_model_calls_default"] == 0 for r in rows)
    assert all(r["demo"] and r["acceptance"] for r in rows)
    verified = set()
    for row in rows:
        if row["status"] == "VERIFIED":
            assert set(row["dependencies"]) <= verified
            verified.add(row["id"])


def test_v2_docs_are_present_and_the_poc_is_labeled():
    for name in [
        "START_IN_60_SECONDS.md",
        "NEXT_TASK.md",
        "docs/delivery/DEMO_LADDER.md",
        "docs/delivery/QUALITY_PER_SLICE.md",
        "docs/delivery/CODEX_SESSION_PROTOCOL.md",
        "docs/delivery/LANGVISION_PROGRESSIVE_INTEGRATION.md",
    ]:
        assert (ROOT / name).exists()
    assert "SYNTHETIC" in (ROOT / "START_IN_60_SECONDS.md").read_text().upper()
