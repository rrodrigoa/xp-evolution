"""A deterministic, offline graph-evolution *illustration*, not an autonomous agent.

The toy scorer operates on a published synthetic fixture. It does not execute
LangVision, access networks, call models, or establish real-world improvement.
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from xp_libs_evolver.graph import apply_proposal, canonical_digest, validate_graph

# Deliberately synthetic. The verifier uses a majority vote on three pre-labeled
# candidate sources. Useful for demonstrating mutation and selection ONLY.
_DEMO_CASES: tuple[tuple[bool, bool, bool, bool], ...] = (
    (True, True, True, True),
    (False, True, True, True),
    (True, False, False, False),
    (False, False, False, False),
    (True, True, False, True),
    (False, True, True, True),
)

_BASE_GRAPH: dict[str, Any] = {
    "schema_version": "evolver.graph.v1",
    "id": "demo_research",
    "entry": "start",
    "nodes": [
        {"id": "start", "kind": "goal", "inputs": [], "outputs": ["task"]},
        {
            "id": "research",
            "kind": "agent",
            "inputs": ["task"],
            "outputs": ["result"],
            "model_profile": "fixture_only",
        },
        {"id": "finish", "kind": "terminal", "inputs": ["answer"], "outputs": []},
    ],
    "edges": [
        {"from": "start", "out": "task", "to": "research", "in": "task"},
        {"from": "research", "out": "result", "to": "finish", "in": "answer"},
    ],
}


def demo_proposal(base: Mapping[str, Any]) -> dict[str, Any]:
    """Propose an explicit additional verification node and two new edges."""
    return {
        "base_digest": canonical_digest(base),
        "operations": [
            {
                "op": "add_node",
                "value": {
                    "id": "verify",
                    "kind": "agent",
                    "inputs": ["candidate"],
                    "outputs": ["verified"],
                    "skill_ref": "fixture_majority_v1",
                },
            },
            {
                "op": "remove_edge",
                "value": {"from": "research", "out": "result", "to": "finish", "in": "answer"},
            },
            {
                "op": "add_edge",
                "value": {"from": "research", "out": "result", "to": "verify", "in": "candidate"},
            },
            {
                "op": "add_edge",
                "value": {"from": "verify", "out": "verified", "to": "finish", "in": "answer"},
            },
        ],
    }


def fixture_score(graph: Mapping[str, Any]) -> dict[str, Any]:
    """Evaluate toy first-answer vs majority behavior; not a benchmark of models."""
    checked = validate_graph(dict(graph))
    uses_verification = any(n["id"] == "verify" for n in checked["nodes"])
    correct = 0
    for a, b, c, truth in _DEMO_CASES:
        prediction = (int(a) + int(b) + int(c) >= 2) if uses_verification else a
        correct += int(prediction == truth)
    return {
        "correct": correct,
        "total": len(_DEMO_CASES),
        "score": round(correct / len(_DEMO_CASES), 6),
        "scorer": "toy-majority-fixture-v1",
        "synthetic": True,
        "not_real_agent_evidence": True,
    }


def run_demo() -> dict[str, Any]:
    """Pure, deterministic end-to-end contract demonstration."""
    before = validate_graph(_BASE_GRAPH)
    proposal = demo_proposal(before)
    after = apply_proposal(before, proposal)
    old_score, new_score = fixture_score(before), fixture_score(after)
    return {
        "graph_before": before,
        "proposal": proposal,
        "graph_after": after,
        "evaluation": {
            "baseline": old_score,
            "candidate": new_score,
            "candidate_selected": new_score["score"] > old_score["score"],
            "explanation": (
                "Demonstration of structural mutation and a synthetic fixture scorer; "
                "NOT LangVision execution, model reasoning, autonomous learning, or "
                "evidence of real-world improvement."
            ),
        },
        "manifest": {
            "mode": "offline-illustration",
            "langvision_executed": False,
            "model_calls": 0,
            "network_calls": 0,
            "untrusted_code_executed": False,
            "baseline_digest": canonical_digest(before),
            "candidate_digest": canonical_digest(after),
        },
    }


def save_demo(out_dir: Path, result: Mapping[str, Any]) -> tuple[Path, ...]:
    """Write explicit artifacts. Refuse to overwrite existing files or use a symlink dir."""
    if out_dir.is_symlink():
        raise FileExistsError("Output location cannot be a symbolic link")
    out_dir.mkdir(parents=True, exist_ok=True)
    names = {
        "graph_before": "graph-before.json",
        "graph_after": "graph-after.json",
        "proposal": "proposal.json",
        "evaluation": "evaluation.json",
        "manifest": "run-manifest.json",
    }
    targets = tuple(out_dir / filename for filename in names.values())
    if any(path.exists() or path.is_symlink() for path in targets):
        raise FileExistsError("Demo refuses to overwrite an existing artifact")
    created: list[Path] = []
    try:
        for key, filename in names.items():
            target = out_dir / filename
            with target.open("x", encoding="utf-8") as stream:
                json.dump(result[key], stream, indent=2, sort_keys=True)
                stream.write("\n")
            created.append(target)
    except OSError:
        for target in created:
            target.unlink(missing_ok=True)
        raise
    return targets
