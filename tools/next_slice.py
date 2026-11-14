"""Read-only task selector; only evidence-backed edits may mark tasks verified."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    parser = argparse.ArgumentParser(description="Show the next usable Evolver increment")
    parser.add_argument("--id", help="select specific slice, e.g. V05")
    parser.add_argument("--list", action="store_true", help="list all slices")
    args = parser.parse_args()
    records = json.loads((ROOT / "SLICES.json").read_text(encoding="utf-8"))["slices"]
    if args.list:
        for row in records:
            print(f"{row['id']} P{row['phase']} {row['status']}: {row['title']}")
        return
    row = (
        next(
            (r for r in records if r["id"] == args.id),
            None,
        )
        if args.id
        else next((r for r in records if r["status"] != "VERIFIED"), None)
    )
    if row is None:
        parser.error("Requested slice missing or all slices verified")
    print(f"{row['id']}: {row['title']} [{row['status']}]")
    print(f"User demo target: {row['demo']}")
    print(f"Implementation: {row['implementation_scope']}")
    print(f"Acceptance: {row['acceptance']}")
    print(f"Dependency: {', '.join(row['dependencies']) or 'none'}")
    print(f"LangVision requirement: {row['langvision_contract']}")
    print("Target commands may not exist until Codex implements this slice.")


if __name__ == "__main__":
    main()
