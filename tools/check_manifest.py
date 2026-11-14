"""Generate/verify deterministic checksums for versioned blueprint deliverables."""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED_DIRS = {
    ".git",
    ".venv",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    ".evolver-demo",
    "__pycache__",
    "dist",
    "build",
    "node_modules",
    ".tox",
    ".idea",
    "local-data",
    "workspaces",
    "sandbox-artifacts",
}
EXCLUDED_FILES = {"MANIFEST.sha256", "coverage.json", "coverage.xml", ".coverage", "junit.xml"}


def hashes() -> list[str]:
    entries: list[str] = []
    for path in sorted(ROOT.rglob("*")):
        if (
            not path.is_file()
            or path.name in EXCLUDED_FILES
            or (path.name.startswith(".env") and path.name != ".env.example")
        ):
            continue
        rel = path.relative_to(ROOT)
        if any(part in EXCLUDED_DIRS for part in rel.parts) or path.is_symlink():
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        entries.append(f"{digest}  {rel.as_posix()}")
    return entries


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify the exact XP Evolver blueprint file set")
    parser.add_argument(
        "--write", action="store_true", help="update manifest after reviewed changes"
    )
    args = parser.parse_args()
    path = ROOT / "MANIFEST.sha256"
    expected = "\n".join(hashes()) + "\n"
    if args.write:
        path.write_text(expected, encoding="utf-8")
        print(f"Manifest updated with {len(hashes())} files")
    elif not path.is_file() or path.read_text(encoding="utf-8") != expected:
        raise SystemExit("Manifest differs from actual files; inspect changes before --write")
    else:
        print(f"Manifest verified: {len(hashes())} files")


if __name__ == "__main__":
    main()
