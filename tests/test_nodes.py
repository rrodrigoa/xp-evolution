import hashlib
import json
import sys
from pathlib import Path

import pytest

from xp_libs_evolver.cli import main
from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.nodes import build_node, verify_node

FIXTURE = Path(__file__).parents[1] / "fixtures/node-request.json"


def test_quarantine_compiles_only_allowlisted_operation_to_inert_bytes():
    request = json.loads(FIXTURE.read_text())
    candidate = build_node(request)
    assert candidate["status"] == "quarantined"
    assert candidate["sandbox_tests"] == "not_run"
    assert candidate["source_digest"] == (
        "sha256:" + hashlib.sha256(candidate["source"].encode()).hexdigest()
    )
    assert candidate["test_manifest_digest"] == canonical_digest({"tests": candidate["tests"]})
    verify_node(candidate)
    candidate["source"] += '\n__import__("os").system("echo forbidden")\n'
    with pytest.raises(GraphContractError) as caught:
        verify_node(candidate)
    assert caught.value.code == "NODE_CANDIDATE_INVALID"


@pytest.mark.parametrize(
    "override",
    [
        {"node_name": "../../escaped"},
        {"operation": "shell"},
        {"source": "import os"},
        {"grants": ["host.shell"]},
    ],
)
def test_reject_node_request_that_supplies_paths_code_or_grants(override):
    with pytest.raises(GraphContractError) as caught:
        build_node(json.loads(FIXTURE.read_text()) | override)
    assert caught.value.code == "NODE_REQUEST_INVALID"


def test_quarantine_cli_writes_data_and_denies_testing_without_isolation(
    monkeypatch, tmp_path, capsys
):
    path = tmp_path / "candidate.json"
    monkeypatch.setattr(
        sys, "argv", ["xp-evolver", "nodes", "build", "--fixture", str(FIXTURE), "--out", str(path)]
    )
    main()
    candidate = json.loads(capsys.readouterr().out)
    assert candidate == json.loads(path.read_text())
    assert list(tmp_path.iterdir()) == [path]
    monkeypatch.setattr(sys, "argv", ["xp-evolver", "nodes", "test", str(path)])
    with pytest.raises(SystemExit) as denied:
        main()
    assert denied.value.code == 2
    assert "SANDBOX_UNAVAILABLE" in capsys.readouterr().err
    assert json.loads(path.read_text())["sandbox_tests"] == "not_run"
