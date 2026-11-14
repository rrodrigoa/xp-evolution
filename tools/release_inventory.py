"""Write a local artifact hash inventory and a CycloneDX build dependency SBOM."""

import argparse
import hashlib
import json
import tomllib
from datetime import UTC, datetime
from importlib.metadata import distributions
from pathlib import Path
from urllib.parse import quote
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]


def dependency_inventory() -> list[dict[str, str]]:
    rows = {
        ("pypi", str(item.metadata["Name"]), item.version)
        for item in distributions()
        if item.metadata["Name"]
    }
    npm = json.loads((ROOT / "desktop/package-lock.json").read_text(encoding="utf-8"))["packages"]
    rows.update(
        ("npm", name.rsplit("node_modules/", 1)[-1], item["version"])
        for name, item in npm.items()
        if name and "version" in item
    )
    cargo = tomllib.loads((ROOT / "desktop/src-tauri/Cargo.lock").read_text(encoding="utf-8"))[
        "package"
    ]
    rows.update(("cargo", item["name"], item["version"]) for item in cargo if "source" in item)
    return [
        {
            "type": "library",
            "name": name,
            "version": version,
            "purl": f"pkg:{ecosystem}/{quote(name, safe='/')}@{quote(version, safe='')}",
        }
        for ecosystem, name, version in sorted(rows)
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("artifact", nargs="+", type=Path)
    args = parser.parse_args()
    artifacts = []
    names: set[str] = set()
    for path in args.artifact:
        if path.name in names:
            parser.error("Artifact names must be unique")
        names.add(path.name)
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        artifacts.append({"filename": path.name, "sha256": digest, "size": path.stat().st_size})
    dependencies = dependency_inventory()
    version = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"][
        "version"
    ]
    bom = {
        "bomFormat": "CycloneDX",
        "specVersion": "1.6",
        "version": 1,
        "serialNumber": f"urn:uuid:{uuid4()}",
        "metadata": {
            "timestamp": datetime.now(UTC).isoformat(),
            "component": {"type": "application", "name": "xp-evolutions", "version": version},
            "properties": [
                {"name": "xp-evolutions:scope", "value": "local build environment and lockfiles"}
            ],
        },
        "components": dependencies,
    }
    args.out.mkdir(parents=True, exist_ok=False)
    for name, content in (
        ("artifact-hashes.json", {"artifacts": artifacts}),
        ("build-sbom.cdx.json", bom),
    ):
        with (args.out / name).open("x", encoding="utf-8") as stream:
            json.dump(content, stream, indent=2, sort_keys=True)
            stream.write("\n")
    print(f"Recorded {len(artifacts)} artifacts and {len(dependencies)} build dependencies")


if __name__ == "__main__":
    main()
