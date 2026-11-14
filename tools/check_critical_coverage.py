"""Enforce a *measured* whole-project + critical-module coverage floor.

Use with pytest-cov --cov-branch --cov-report=json. Never invent coverage.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

AGGREGATE_MIN = 90.0
CRITICAL_MIN = 95.0
# Extend as real modules are implemented; do NOT remove modules to evade gate.
CRITICAL_SUFFIXES = (
    "/graph.py",
    "/broker.py",
    "/desktop_ipc.py",
    "/docker_sandbox.py",
    "/model_provider.py",
    "/native_note.py",
    "/research.py",
)


def main() -> None:
    filename = Path(sys.argv[1] if len(sys.argv) > 1 else "coverage.json")
    if not filename.is_file():
        raise SystemExit(f"Missing actual coverage report: {filename}")
    report = json.loads(filename.read_text(encoding="utf-8"))
    totals = report["totals"]
    if totals.get("num_branches", 0) <= 0:
        raise SystemExit("Coverage must include branch measurements (--cov-branch)")
    percent = float(totals["percent_covered"])
    if percent < AGGREGATE_MIN:
        raise SystemExit(f"Aggregate branch-aware coverage {percent:.2f}% < {AGGREGATE_MIN}%")
    files = report["files"]
    below_threshold = []
    for suffix in CRITICAL_SUFFIXES:
        matching = [
            value for key, value in files.items() if key.replace("\\", "/").endswith(suffix)
        ]
        if len(matching) != 1:
            raise SystemExit(f"Critical file missing or ambiguous: {suffix}")
        crit = float(matching[0]["summary"]["percent_covered"])
        if crit < CRITICAL_MIN:
            below_threshold.append(f"{suffix} {crit:.2f}%")
    if below_threshold:
        raise SystemExit(f"Critical coverage below {CRITICAL_MIN}%: {', '.join(below_threshold)}")
    print(f"Coverage gate PASS: total {percent:.2f}%; critical modules >= {CRITICAL_MIN}%")


if __name__ == "__main__":
    main()
