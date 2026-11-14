"""Pure structural validation and atomic proposal application.

This module does NOT execute graph nodes or grant capabilities. It will be
reconciled with LangVision's actual canonical graph schema during P0.
"""

from __future__ import annotations

import copy
import hashlib
import json
import re
from collections import deque
from collections.abc import Mapping
from typing import Any, NoReturn

_ID = re.compile(r"^[a-z][a-z0-9_-]{0,63}$")
_ALLOWED_OPS = frozenset(
    {"add_node", "remove_node", "add_edge", "remove_edge", "set_model_profile", "set_skill_ref"}
)


class GraphContractError(ValueError):
    """Stable contract error. Descriptions may not contain untrusted input content."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _deny(code: str, message: str) -> NoReturn:
    raise GraphContractError(code, message)


def canonical_digest(document: Mapping[str, Any]) -> str:
    """Content hash; never a signature or an authorization token."""
    try:
        encoded = json.dumps(
            document, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
        ).encode("utf-8")
    except (TypeError, ValueError, UnicodeError) as error:
        raise GraphContractError("GRAPH_SCHEMA_INVALID", "Graph is not canonical JSON") from error
    return "sha256:" + hashlib.sha256(encoded).hexdigest()


def validate_graph(value: object) -> dict[str, Any]:
    """Fail-closed structural checks; defer runtime semantics to LangVision."""
    if not isinstance(value, dict):
        _deny("GRAPH_SCHEMA_INVALID", "Expected graph object")
    graph: dict[str, Any] = value
    if set(graph) != {"schema_version", "id", "entry", "nodes", "edges"}:
        _deny("GRAPH_SCHEMA_INVALID", "Unknown or missing graph fields")
    if graph["schema_version"] != "evolver.graph.v1" or not isinstance(graph["id"], str):
        _deny("GRAPH_SCHEMA_INVALID", "Unsupported graph schema or ID")
    if not _ID.fullmatch(graph["id"]):
        _deny("GRAPH_SCHEMA_INVALID", "Invalid graph ID")
    nodes = graph["nodes"]
    edges = graph["edges"]
    if not isinstance(nodes, list) or not 1 <= len(nodes) <= 100:
        _deny("GRAPH_SCHEMA_INVALID", "Invalid node count")
    if not isinstance(edges, list) or len(edges) > 500:
        _deny("GRAPH_SCHEMA_INVALID", "Invalid edge count")
    node_by_id: dict[str, dict[str, Any]] = {}
    for node in nodes:
        if not isinstance(node, dict) or not {"id", "kind", "inputs", "outputs"} <= set(node):
            _deny("GRAPH_SCHEMA_INVALID", "Invalid node object")
        if set(node) - {"id", "kind", "inputs", "outputs", "model_profile", "skill_ref"}:
            _deny("GRAPH_SCHEMA_INVALID", "Unknown node field")
        node_id = node["id"]
        if not isinstance(node_id, str) or not _ID.fullmatch(node_id):
            _deny("GRAPH_SCHEMA_INVALID", "Invalid node ID")
        if node_id in node_by_id:
            _deny("GRAPH_SCHEMA_INVALID", "Duplicate node ID")
        if node["kind"] not in ("goal", "agent", "tool", "terminal", "subgraph"):
            _deny("GRAPH_SCHEMA_INVALID", "Unsupported node kind")
        for port in ("inputs", "outputs"):
            value_ports = node[port]
            if (
                not isinstance(value_ports, list)
                or len(value_ports) > 32
                or any(not isinstance(p, str) or not _ID.fullmatch(p) for p in value_ports)
                or len(set(value_ports)) != len(value_ports)
            ):
                _deny("GRAPH_SCHEMA_INVALID", "Invalid node ports")
        for opt in ("model_profile", "skill_ref"):
            if opt in node and (not isinstance(node[opt], str) or len(node[opt]) > 256):
                _deny("GRAPH_SCHEMA_INVALID", "Invalid node reference")
        node_by_id[node_id] = node
    if not isinstance(graph["entry"], str) or graph["entry"] not in node_by_id:
        _deny("GRAPH_REFERENCE_MISSING", "Entry node does not exist")
    seen_edges: set[tuple[str, str, str, str]] = set()
    children: dict[str, list[str]] = {key: [] for key in node_by_id}
    indegree: dict[str, int] = {key: 0 for key in node_by_id}
    for edge in edges:
        if not isinstance(edge, dict) or set(edge) != {"from", "out", "to", "in"}:
            _deny("GRAPH_SCHEMA_INVALID", "Invalid edge object")
        fields = (edge["from"], edge["out"], edge["to"], edge["in"])
        if any(not isinstance(x, str) for x in fields):
            _deny("GRAPH_SCHEMA_INVALID", "Edge fields must be strings")
        source, output, target, input_port = fields
        if source not in node_by_id or target not in node_by_id:
            _deny("GRAPH_REFERENCE_MISSING", "Edge endpoint missing")
        if (
            output not in node_by_id[source]["outputs"]
            or input_port not in node_by_id[target]["inputs"]
        ):
            _deny("GRAPH_PORT_INCOMPATIBLE", "Edge port missing or incompatible")
        if fields in seen_edges:
            _deny("GRAPH_SCHEMA_INVALID", "Duplicate edge")
        seen_edges.add(fields)
        children[source].append(target)
        indegree[target] += 1
    queue = deque(node_id for node_id, degree in indegree.items() if degree == 0)
    walked = 0
    while queue:
        current = queue.popleft()
        walked += 1
        for child in children[current]:
            indegree[child] -= 1
            if indegree[child] == 0:
                queue.append(child)
    if walked != len(nodes):
        _deny("GRAPH_UNBOUNDED_CYCLE", "Cycles require LangVision bounded-loop support")
    reachable = {graph["entry"]}
    stack = [graph["entry"]]
    while stack:
        for child in children[stack.pop()]:
            if child not in reachable:
                reachable.add(child)
                stack.append(child)
    if len(reachable) != len(nodes):
        _deny("GRAPH_REFERENCE_MISSING", "Graph contains unreachable nodes")
    return copy.deepcopy(graph)


def apply_proposal(base: Mapping[str, Any], proposal: object) -> dict[str, Any]:
    """Atomically stage a candidate; supports no privileged mutations or execution."""
    graph = validate_graph(dict(base))
    if not isinstance(proposal, dict) or set(proposal) != {"base_digest", "operations"}:
        _deny("GRAPH_SCHEMA_INVALID", "Invalid proposal")
    if proposal["base_digest"] != canonical_digest(graph):
        _deny("MUTATION_STALE_BASE", "Proposal targets a different graph revision")
    operations = proposal["operations"]
    if not isinstance(operations, list) or not 1 <= len(operations) <= 100:
        _deny("GRAPH_SCHEMA_INVALID", "Invalid operations list")
    candidate = copy.deepcopy(graph)
    for operation in operations:
        if not isinstance(operation, dict) or set(operation) != {"op", "value"}:
            _deny("MUTATION_FORBIDDEN", "Invalid mutation operation")
        op, arg = operation["op"], operation["value"]
        if not isinstance(op, str) or op not in _ALLOWED_OPS:
            _deny("MUTATION_FORBIDDEN", "Unknown or privileged mutation")
        if op in ("add_node", "add_edge"):
            if not isinstance(arg, dict):
                _deny("GRAPH_SCHEMA_INVALID", "Mutation value must be an object")
            if op == "add_node" and not isinstance(arg.get("id"), str):
                _deny("GRAPH_SCHEMA_INVALID", "Added node requires an ID")
            candidate["nodes" if op == "add_node" else "edges"].append(arg.copy())
        elif op in ("remove_node", "remove_edge"):
            if op == "remove_node":
                if not isinstance(arg, str):
                    _deny("GRAPH_SCHEMA_INVALID", "Remove node requires an ID")
                kept = [n for n in candidate["nodes"] if n["id"] != arg]
                if len(kept) == len(candidate["nodes"]):
                    _deny("GRAPH_REFERENCE_MISSING", "Mutation node does not exist")
                candidate["nodes"] = kept
            else:
                if not isinstance(arg, dict):
                    _deny("GRAPH_SCHEMA_INVALID", "Remove edge requires an object")
                kept_edges = [e for e in candidate["edges"] if e != arg]
                if len(kept_edges) == len(candidate["edges"]):
                    _deny("GRAPH_REFERENCE_MISSING", "Mutation edge does not exist")
                candidate["edges"] = kept_edges
        else:
            if not isinstance(arg, dict) or set(arg) != {"node_id", "reference"}:
                _deny("GRAPH_SCHEMA_INVALID", "Invalid node reference update")
            found = False
            for node in candidate["nodes"]:
                if node["id"] == arg["node_id"]:
                    reference_field = "model_profile" if op == "set_model_profile" else "skill_ref"
                    node[reference_field] = arg["reference"]
                    found = True
            if not found:
                _deny("GRAPH_REFERENCE_MISSING", "Mutation node does not exist")
    return validate_graph(candidate)
