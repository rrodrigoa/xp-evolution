"""Validate the machine-readable incremental delivery contract without model calls."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_ALLOWED = {"NOT_STARTED", "IN_PROGRESS", "BLOCKED", "VERIFIED"}


def validate() -> int:
    data = json.loads((ROOT / "SLICES.json").read_text(encoding="utf-8"))
    if data.get("schema_version") != "evolver.slices.v2":
        raise ValueError("Unsupported slice roadmap version")
    rows = data["slices"]
    if not isinstance(rows, list) or len(rows) < 36:
        raise ValueError("Incomplete roadmap")
    seen: set[str] = set()
    phases: set[int] = set()
    for index, row in enumerate(rows):
        identifier = row["id"]
        if not re.fullmatch(r"V\d{2}", identifier) or identifier != f"V{index:02}":
            raise ValueError(f"Invalid slice identifier/order: {identifier}")
        if identifier in seen or row["order"] != index:
            raise ValueError(f"Duplicate/nonsequential slice: {identifier}")
        if row["phase"] not in range(7) or row["status"] not in _ALLOWED:
            raise ValueError(f"Invalid phase or status for {identifier}")
        if any(dep not in seen for dep in row["dependencies"]):
            raise ValueError(f"Non-resolved/future dependency: {identifier}")
        if not all(row[key].strip() for key in ("demo", "implementation_scope", "acceptance")):
            raise ValueError(f"Slice missing runnable demo/acceptance: {identifier}")
        if row["status"] == "VERIFIED" and not (ROOT / row["evidence_path"]).is_file():
            raise ValueError(f"Verified slice has no evidence: {identifier}")
        if row["codex_budget"]["live_model_calls_default"] != 0:
            raise ValueError("Default workflow must not spend model credits")
        seen.add(identifier)
        phases.add(row["phase"])
    if phases != set(range(7)):
        raise ValueError("Roadmap does not cover all seven phases")
    required = (
        "NEXT_TASK.md",
        "START_IN_60_SECONDS.md",
        "CODEX_START_HERE.md",
        "docs/delivery/VERTICAL_SLICES.md",
        "docs/delivery/CODEX_SESSION_PROTOCOL.md",
        "docs/delivery/LANGVISION_PROGRESSIVE_INTEGRATION.md",
        "docs/delivery/QUALITY_PER_SLICE.md",
        "docs/delivery/EVIDENCE_TEMPLATE.md",
        "docs/delivery/DEMO_LADDER.md",
        "docs/delivery/USER_JOURNEYS.md",
    )
    missing = [name for name in required if not (ROOT / name).is_file()]
    if missing:
        raise ValueError(f"Missing V2 files: {missing}")
    return len(rows)


def main() -> None:
    total = validate()
    print(f"OK: V2 roadmap has {total} ordered, testable increments across P0–P6")


if __name__ == "__main__":
    main()
