import json
import sys
from pathlib import Path

import pytest

from xp_libs_evolver.cli import main

FIXTURES = Path(__file__).parents[1] / "fixtures"


@pytest.fixture
def command(monkeypatch, capsys):
    def invoke(*args):
        monkeypatch.setattr(sys, "argv", ["xp-evolver", *map(str, args)])
        main()
        return capsys.readouterr().out

    return invoke


def test_public_read_only_routes(command):
    assert json.loads(command("doctor", "--desktop"))["status"] == "ready"
    assert (
        json.loads(command("research", "--fixture", FIXTURES / "known-sources.json"))["mode"]
        == "fixture"
    )
    assert json.loads(command("sandbox", "doctor"))["available"] is False


def test_capability_cli_lifecycle_keeps_token_out_of_inspection(command, tmp_path):
    workspace = ("--workspace", tmp_path)
    action = ("--action", FIXTURES / "title-action.json")
    preview = json.loads(command("capabilities", "request", *workspace, *action))
    request = preview["request_id"]
    token_file = tmp_path / "receipt.json"
    assert command(
        "capabilities", "approve", request, *workspace, *action, "--token-out", token_file
    ).startswith("APPROVED")
    token = json.loads(token_file.read_text())["token"]
    assert command("capabilities", "revoke", request, *workspace).startswith("REVOKED")
    state = command("capabilities", "inspect", *workspace)
    assert token not in state
    assert json.loads(state)["requests"][0]["status"] == "revoked"


def test_runtime_cli_routes_export_native_results(command, tmp_path):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    eval_report = tmp_path / "eval.json"
    assert json.loads(command("eval", FIXTURES / "eval-suite.json", "--out", eval_report))[
        "quality"
    ] == {"baseline": 3, "candidate": 3}
    assert eval_report.is_file()
    search_report = tmp_path / "search.json"
    assert (
        json.loads(command("evolve", "--max-candidates", 3, "--out", search_report))["winner"]
        == "casefolded"
    )
    workspace = ("--workspace", tmp_path / "catalog")
    ids = json.loads(
        command("library", "add", *workspace, "--kind", "archive", "--file", search_report)
    )["ids"]
    assert json.loads(command("library", "list", *workspace))["entries"]
    assert (
        json.loads(command("library", "approve", *workspace, "--id", ids[0]))["state"] == "approved"
    )
    assert (
        json.loads(command("library", "recommend", *workspace, "--goal", "Compare sources"))[
            "digest"
        ]
        == ids[0]
    )
    run = json.loads(
        command("library", "run", *workspace, "--request", FIXTURES / "compare-goal.json")
    )
    assert run["status"] == "completed"
    assert (
        json.loads(command("library", "revoke", *workspace, "--id", ids[0]))["state"] == "revoked"
    )
    assert (
        json.loads(command("library", "delete", *workspace, "--id", ids[0]))["state"] == "deleted"
    )
    assert (
        json.loads(command("library", "export", *workspace, "--id", run["catalog_record"]))[
            "payload"
        ]["run_id"]
        == run["run_id"]
    )
    assert json.loads(command("meta", "evaluate", "--max-iterations", 2))["winner"] == "verified"
