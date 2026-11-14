"""Build a Python sidecar for the current native Tauri target."""

import argparse
import re
import ssl
from pathlib import Path


def main() -> None:
    from PyInstaller.__main__ import run

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", required=True)
    args = parser.parse_args()
    if (
        re.fullmatch(
            r"(?:x86_64|aarch64)-(?:pc-windows-msvc|apple-darwin|unknown-linux-gnu)", args.target
        )
        is None
    ):
        parser.error("Expected a supported native Rust target")
    root = Path(__file__).resolve().parents[1]
    desktop = root / "desktop"
    work = root / ".evolver-demo" / "sidecar-build"
    work.mkdir(parents=True, exist_ok=True)
    # Some build interpreters load an additional trust-policy file beside ssl.py.
    ssl_policy = Path(ssl.__file__).with_name("codex-rejected-cas.pem")
    runtime_data = ["--add-data", f"{ssl_policy}:."] if ssl_policy.is_file() else []
    run(
        [
            "--noconfirm",
            "--onefile",
            "--noupx",
            "--name",
            f"xp-evolutions-sidecar-{args.target}",
            "--distpath",
            str(desktop / "src-tauri" / "binaries"),
            "--workpath",
            str(work),
            "--specpath",
            str(work),
            "--copy-metadata",
            "xp-evolutions",
            "--copy-metadata",
            "xp-libs-langvision",
            "--copy-metadata",
            "mcp",
            "--collect-all",
            "langgraph",
            "--collect-data",
            "xp_libs_langvision",
            *runtime_data,
            str(desktop / "sidecar_entry.py"),
        ]
    )


if __name__ == "__main__":
    main()
