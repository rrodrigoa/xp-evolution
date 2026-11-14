"""Inspect a local LangVision checkout without importing its Python files."""

import hashlib
import re
import shutil
import subprocess  # noqa: S404 -- fixed, read-only Git invocation
import tomllib
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path

from xp_libs_evolver.graph import GraphContractError

_DISTRIBUTION = "xp-libs-langvision"
_SOURCE_FILES = (
    "src/xp_libs_langvision/core/models.py",
    "src/xp_libs_langvision/runtime/engine.py",
    "src/xp_libs_langvision/runtime/registry.py",
)
_SMOKE = "python -m xp_libs_langvision validate examples/hello-router/workflow.yaml --json"


def _head(root: Path) -> str:
    git = shutil.which("git")
    if git is None or not (root / ".git").exists():
        return "unavailable (Git or checkout metadata missing)"
    try:
        result = subprocess.run(  # noqa: S603 -- executable is Git, arguments are fixed
            [git, "--no-pager", "-C", str(root), "rev-parse", "--verify", "HEAD"],
            capture_output=True,
            timeout=5,
            check=True,
        )
    except (OSError, subprocess.SubprocessError):
        return "unavailable (Git could not resolve HEAD)"
    value = result.stdout.strip()
    if not re.fullmatch(rb"(?:[a-f0-9]{40}|[a-f0-9]{64})", value):
        return "unavailable (unexpected Git revision format)"
    return value.decode("ascii")


def checkout_report(root: Path) -> str:
    root = root.resolve()
    try:
        with (root / "pyproject.toml").open("rb") as metadata:
            project = tomllib.load(metadata).get("project", {})
        if not isinstance(project, dict) or project.get("name") != _DISTRIBUTION:
            raise GraphContractError("LANGVISION_SOURCE_INVALID", "Expected xp-libs-langvision")
        source_version = project.get("version")
        if not isinstance(source_version, str):
            raise GraphContractError("LANGVISION_SOURCE_INVALID", "Missing source version")
        files = []
        for relative in _SOURCE_FILES:
            digest = hashlib.sha256((root / relative).read_bytes()).hexdigest()
            files.append(f"  {relative} sha256:{digest}")
    except (OSError, ValueError) as exc:
        if isinstance(exc, GraphContractError):
            raise
        raise GraphContractError(
            "LANGVISION_SOURCE_INVALID", f"Check the LangVision path {ascii(str(root))}"
        ) from exc
    try:
        installed = ascii(version(_DISTRIBUTION))
    except PackageNotFoundError:
        installed = "unavailable (install the trusted LangVision SDK for execution)"
    return "\n".join(
        (
            f"LangVision checkout {ascii(str(root))}",
            f"Git HEAD {_head(root)}",
            f"Source version {ascii(source_version)}",
            f"Installed distribution {installed}",
            "Source API files",
            *files,
            f"Upstream smoke (from the LangVision checkout with its SDK installed): {_SMOKE}",
        )
    )
