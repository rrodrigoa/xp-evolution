"""Check sdist and wheel for basic expected content; not a security attestation."""

from __future__ import annotations

import tarfile
import zipfile
from pathlib import Path


def main() -> None:
    folder = Path("dist")
    wheels = list(folder.glob("xp_evolutions-*.whl"))
    sdists = list(folder.glob("xp_evolutions-*.tar.gz"))
    if len(wheels) != 1 or len(sdists) != 1:
        raise SystemExit("Expected exactly one XP Evolver wheel and one sdist")
    with zipfile.ZipFile(wheels[0]) as package:
        names = package.namelist()
        if not any(name == "xp_libs_evolver/graph.py" for name in names):
            raise SystemExit("Wheel does not contain contract module")
        if any(name.startswith("tests/") or name.startswith(".github/") for name in names):
            raise SystemExit("Wheel must not ship source tests or release configuration")
    with tarfile.open(sdists[0], "r:gz") as package:
        names = package.getnames()
        if not any(name.endswith("/CODEX_START_HERE.md") for name in names):
            raise SystemExit("Sdist missing Codex handoff")
        if not any(name.endswith("/LICENSE") for name in names):
            raise SystemExit("Sdist missing license")
        for required in ("/SLICES.json", "/NEXT_TASK.md", "/START_IN_60_SECONDS.md"):
            if not any(name.endswith(required) for name in names):
                raise SystemExit(f"Sdist missing V2 handoff: {required}")
    print("Basic wheel/sdist integrity checks passed")


if __name__ == "__main__":
    main()
