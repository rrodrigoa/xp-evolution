"""Build and verify inert skill bundles with deterministic provenance."""

import hashlib
import re

from xp_libs_evolver.graph import GraphContractError, canonical_digest

_NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
_DIGEST = re.compile(r"sha256:[0-9a-f]{64}")


def create_skill(request: object) -> dict[str, object]:
    if (
        not isinstance(request, dict)
        or set(request) != {"schema_version", "skill_name", "goal", "source_refs"}
        or request["schema_version"] != "evolutions.skill-request.v1"
        or request["goal"] not in ("Summarize research notes", "Extract HTML title")
    ):
        raise GraphContractError("SKILL_REQUEST_INVALID", "Expected a supported skill data request")
    name, sources = request["skill_name"], request["source_refs"]
    if not isinstance(name, str) or len(name) > 64 or _NAME.fullmatch(name) is None:
        raise GraphContractError("SKILL_REQUEST_INVALID", "Use a lowercase hyphenated skill name")
    if (
        not isinstance(sources, list)
        or len(sources) > 16
        or any(not isinstance(ref, str) or _DIGEST.fullmatch(ref) is None for ref in sources)
        or len(set(sources)) != len(sources)
    ):
        raise GraphContractError("SKILL_REQUEST_INVALID", "Supply unique source SHA-256 references")
    if request["goal"] == "Extract HTML title":
        description = "Extract the title from supplied HTML."
        instruction = "Return the first title as text and normalize its whitespace."
        case = {"input": {"html": "<title>Pilot</title>"}, "expected": {"title": "Pilot"}}
    else:
        description = "Summarize supplied research notes."
        instruction = (
            "Return the first two non-empty lines of the provided notes as the extractive summary."
        )
        case = {
            "input": {"notes": "First.\n\nSecond.\nThird."},
            "expected": {"summary": "First.\nSecond."},
        }
    markdown = (
        f"---\nname: {name}\ndescription: {description}\n---\n\n"
        f"# {request['goal']}\n\n{instruction}\n"
    )
    tests = {"schema_version": "evolutions.skill-tests.v1", "cases": [case]}
    return {
        "schema_version": "evolutions.skill-bundle.v1",
        "request": dict(request),
        "skill_md": markdown,
        "test_manifest": tests,
        "manifest": {
            "schema_version": "evolver.skill-manifest.v1",
            "skill_name": name,
            "content_digest": "sha256:" + hashlib.sha256(markdown.encode("utf-8")).hexdigest(),
            "test_manifest_digest": canonical_digest(tests),
            "source_refs": sorted(set(sources) | {canonical_digest(request)}),
            "trust_tier": "generated",
            "capability_requests": [],
        },
    }


def verify_skill(bundle: object) -> dict[str, object]:
    if not isinstance(bundle, dict):
        raise GraphContractError("SKILL_BUNDLE_INVALID", "Expected a skill bundle object")
    expected = create_skill(bundle.get("request"))
    if bundle != expected:
        raise GraphContractError(
            "SKILL_BUNDLE_INVALID", "Skill bundle content or provenance changed"
        )
    return expected
