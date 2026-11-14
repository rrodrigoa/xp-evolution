"""Tests for scaffold only: no LangVision integration yet."""

import copy
import json
import random
import string
from pathlib import Path

import pytest

from xp_libs_evolver import GraphContractError, apply_proposal, canonical_digest, validate_graph

EXAMPLE = Path(__file__).parents[1] / "contracts/examples/graph-v1.json"


def base():  # type: ignore[no-untyped-def]
    return json.loads(EXAMPLE.read_text(encoding="utf-8"))


def failed(document, code):  # type: ignore[no-untyped-def]
    with pytest.raises(GraphContractError) as caught:
        validate_graph(document)
    assert caught.value.code == code


def test_example_valid_and_pure():
    graph = base()
    original = copy.deepcopy(graph)
    assert validate_graph(graph) == graph
    assert graph == original
    assert canonical_digest(graph) == canonical_digest(dict(reversed(list(graph.items()))))
    assert canonical_digest(graph).startswith("sha256:")


@pytest.mark.parametrize(
    ("mutate", "code"),
    [
        (lambda g: g.update(schema_version="unknown"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g.update(id="BAD"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g.update(id=22), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g.update(entry="ghost"), "GRAPH_REFERENCE_MISSING"),
        (lambda g: g.update(nodes=[]), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g.update(nodes="oops"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g.update(nodes=g["nodes"] * 101), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g.update(edges="bad"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g.update(edges=g["edges"] * 251), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"].append(g["nodes"][0].copy()), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"].append(None), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"][1].update(foo="bar"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"][1].update(kind="wildcard"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"][1].update(inputs="input"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"][1].update(outputs=["x", "x"]), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"][1].update(inputs=[123]), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["nodes"][1].update(skill_ref=123), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["edges"].append(g["edges"][0].copy()), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["edges"][0].update(out="lost"), "GRAPH_PORT_INCOMPATIBLE"),
        (lambda g: g["edges"][0].update(to="lost"), "GRAPH_REFERENCE_MISSING"),
        (lambda g: g["edges"][0].update(foo="oops"), "GRAPH_SCHEMA_INVALID"),
        (lambda g: g["edges"][0].update(out=123), "GRAPH_SCHEMA_INVALID"),
        (
            lambda g: g["edges"].append(
                {"from": "research", "out": "result", "to": "research", "in": "task"}
            ),
            "GRAPH_UNBOUNDED_CYCLE",
        ),
        (lambda g: g["edges"].pop(), "GRAPH_REFERENCE_MISSING"),
        (lambda g: g.update(grants=["host.shell"]), "GRAPH_SCHEMA_INVALID"),
    ],
)
def test_reject_graph_mutations(mutate, code):  # type: ignore[no-untyped-def]
    graph = base()
    mutate(graph)
    failed(graph, code)


def test_non_dict_graph_rejected():
    failed(["bad"], "GRAPH_SCHEMA_INVALID")


def test_non_string_node_id():
    graph = base()
    graph["nodes"][0]["id"] = 100
    failed(graph, "GRAPH_SCHEMA_INVALID")


def test_non_str_entry_rejected():
    graph = base()
    graph["entry"] = 123
    failed(graph, "GRAPH_REFERENCE_MISSING")


def test_bad_node_ref_too_long():
    graph = base()
    graph["nodes"][1]["model_profile"] = "a" * 300
    failed(graph, "GRAPH_SCHEMA_INVALID")


def test_missing_node_field():
    graph = base()
    del graph["nodes"][1]["kind"]
    failed(graph, "GRAPH_SCHEMA_INVALID")


def test_cycle_and_extra_disconnected_node():
    graph = base()
    graph["nodes"].append({"id": "alone", "kind": "terminal", "inputs": [], "outputs": []})
    failed(graph, "GRAPH_REFERENCE_MISSING")


def test_json_canonicalization_rejects_nan_and_object():
    with pytest.raises(GraphContractError, match="canonical JSON"):
        canonical_digest({"x": float("nan")})
    with pytest.raises(GraphContractError, match="canonical JSON"):
        canonical_digest({"x": object()})


def mutate(base_digest, ops):  # type: ignore[no-untyped-def]
    return {"base_digest": base_digest, "operations": ops}


def test_apply_safe_model_and_skill_mutations():
    graph = base()
    proposal = mutate(
        canonical_digest(graph),
        [
            {"op": "set_model_profile", "value": {"node_id": "research", "reference": "verify"}},
            {
                "op": "set_skill_ref",
                "value": {"node_id": "research", "reference": "sha256:example"},
            },
        ],
    )
    result = apply_proposal(graph, proposal)
    assert result["nodes"][1]["model_profile"] == "verify"
    assert result["nodes"][1]["skill_ref"] == "sha256:example"
    assert "skill_ref" not in graph["nodes"][1]


def test_atomic_add_and_remove_edge_and_node():
    graph = base()
    value = {"id": "check", "kind": "agent", "inputs": ["input"], "outputs": ["output"]}
    new_edge = {"from": "research", "out": "result", "to": "check", "in": "input"}
    next_edge = {"from": "check", "out": "output", "to": "finish", "in": "answer"}
    new_graph = apply_proposal(
        graph,
        mutate(
            canonical_digest(graph),
            [
                {"op": "add_node", "value": value},
                {"op": "remove_edge", "value": graph["edges"][1]},
                {"op": "add_edge", "value": new_edge},
                {"op": "add_edge", "value": next_edge},
            ],
        ),
    )
    assert len(new_graph["nodes"]) == 4
    assert len(new_graph["edges"]) == 3
    original = apply_proposal(
        new_graph,
        mutate(
            canonical_digest(new_graph),
            [
                {"op": "remove_edge", "value": new_edge},
                {"op": "remove_edge", "value": next_edge},
                {"op": "remove_node", "value": "check"},
                {"op": "add_edge", "value": graph["edges"][1]},
            ],
        ),
    )
    assert original == graph


@pytest.mark.parametrize(
    ("ops", "code"),
    [
        ([{"op": "grant_permission", "value": "host.shell"}], "MUTATION_FORBIDDEN"),
        ([{"op": ["grant_permission"], "value": "host.shell"}], "MUTATION_FORBIDDEN"),
        ([{"op": "replace_evaluator", "value": "yes"}], "MUTATION_FORBIDDEN"),
        ([{"op": "add_node", "value": "bad"}], "GRAPH_SCHEMA_INVALID"),
        ([{"op": "add_edge", "value": []}], "GRAPH_SCHEMA_INVALID"),
        ([{"op": "remove_node", "value": 123}], "GRAPH_SCHEMA_INVALID"),
        ([{"op": "remove_edge", "value": 123}], "GRAPH_SCHEMA_INVALID"),
        (
            [{"op": "set_skill_ref", "value": {"node_id": "missing", "reference": "x"}}],
            "GRAPH_REFERENCE_MISSING",
        ),
        ([{"op": "set_model_profile", "value": {"node_id": "research"}}], "GRAPH_SCHEMA_INVALID"),
        (
            [
                {
                    "op": "add_node",
                    "value": {
                        "id": "bad",
                        "kind": "tool",
                        "inputs": [],
                        "outputs": [],
                        "grants": ["host.shell"],
                    },
                }
            ],
            "GRAPH_SCHEMA_INVALID",
        ),
        ([{"op": "remove_node", "value": "research"}], "GRAPH_REFERENCE_MISSING"),
        ([{"op": "remove_edge", "value": {"from": "nonexistent"}}], "GRAPH_REFERENCE_MISSING"),
        (
            [
                {
                    "op": "add_node",
                    "value": {"id": "orphan", "kind": "tool", "inputs": [], "outputs": []},
                }
            ],
            "GRAPH_REFERENCE_MISSING",
        ),
        ([{}], "MUTATION_FORBIDDEN"),
        (["oops"], "MUTATION_FORBIDDEN"),
    ],
)
def test_invalid_proposals(ops, code):  # type: ignore[no-untyped-def]
    graph = base()
    with pytest.raises(GraphContractError) as caught:
        apply_proposal(graph, mutate(canonical_digest(graph), ops))
    assert caught.value.code == code


@pytest.mark.parametrize(
    "proposal",
    [
        None,
        {},
        {"base_digest": "sha256:x", "operations": []},
        {"base_digest": "sha256:x", "operations": "bad"},
    ],
)
def test_bad_proposal_shape(proposal):  # type: ignore[no-untyped-def]
    graph = base()
    with pytest.raises(GraphContractError):
        apply_proposal(graph, proposal)


def test_proposal_stale_and_empty():
    graph = base()
    with pytest.raises(GraphContractError) as caught:
        apply_proposal(graph, mutate("sha256:wrong", [{"op": "remove_node", "value": "research"}]))
    assert caught.value.code == "MUTATION_STALE_BASE"
    with pytest.raises(GraphContractError) as caught:
        apply_proposal(graph, mutate(canonical_digest(graph), []))
    assert caught.value.code == "GRAPH_SCHEMA_INVALID"


def test_graph_id_seeded_fuzz():
    rng = random.Random(12345)  # noqa: S311 -- reproducible parser fuzz fixture
    for _ in range(300):
        candidate_id = "".join(
            rng.choice(string.ascii_letters + string.digits + "_-\x00.*")
            for _ in range(rng.randrange(0, 75))
        )
        graph = base()
        graph["id"] = candidate_id
        valid = (
            bool(candidate_id)
            and len(candidate_id) <= 64
            and candidate_id[0] in "abcdefghijklmnopqrstuvwxyz"
            and all(c in "abcdefghijklmnopqrstuvwxyz0123456789_-" for c in candidate_id)
        )
        if valid:
            assert validate_graph(graph)["id"] == candidate_id
        else:
            failed(graph, "GRAPH_SCHEMA_INVALID")


def test_nonexistent_removal_is_not_silently_accepted():
    graph = base()
    with pytest.raises(GraphContractError) as caught:
        apply_proposal(
            graph,
            mutate(
                canonical_digest(graph),
                [{"op": "remove_node", "value": "missing"}],
            ),
        )
    assert caught.value.code == "GRAPH_REFERENCE_MISSING"


def test_diamond_graph_is_valid_and_deduplicates_reachability():
    graph = base()
    graph["nodes"] = [
        {"id": "start", "kind": "goal", "inputs": [], "outputs": ["left", "right"]},
        {"id": "left", "kind": "agent", "inputs": ["from_start"], "outputs": ["to_end"]},
        {"id": "right", "kind": "agent", "inputs": ["from_start"], "outputs": ["to_end"]},
        {"id": "end", "kind": "terminal", "inputs": ["from_left", "from_right"], "outputs": []},
    ]
    graph["edges"] = [
        {"from": "start", "out": "left", "to": "left", "in": "from_start"},
        {"from": "start", "out": "right", "to": "right", "in": "from_start"},
        {"from": "left", "out": "to_end", "to": "end", "in": "from_left"},
        {"from": "right", "out": "to_end", "to": "end", "in": "from_right"},
    ]
    assert validate_graph(graph) == graph
