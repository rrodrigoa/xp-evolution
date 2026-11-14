import json
import subprocess
import sys
from html.parser import HTMLParser
from importlib.metadata import PackageNotFoundError
from pathlib import Path

import pytest

from xp_libs_evolver.cli import main
from xp_libs_evolver.doctor import _SOURCE_FILES
from xp_libs_evolver.graph import canonical_digest

FIXTURES = Path(__file__).parents[1] / "contracts/examples"


def call_cli(monkeypatch, *args):
    monkeypatch.setattr(sys, "argv", ["xp-evolver", *args])
    main()


def test_cli_version(monkeypatch, capsys):
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "--version")
    assert caught.value.code == 0
    assert capsys.readouterr().out == "xp-evolutions 0.1.0 prototype\n"


def test_cli_help(monkeypatch, capsys):
    call_cli(monkeypatch)
    assert "not an agent" in capsys.readouterr().out


def test_cli_invalid_option(monkeypatch):
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "--unsafe-shell")
    assert caught.value.code == 2


def test_cli_demo_save(monkeypatch, capsys, tmp_path):
    target = tmp_path / "out"
    call_cli(monkeypatch, "demo", "--out", str(target))
    msg = capsys.readouterr().out
    assert "SYNTHETIC OFFLINE POC" in msg
    assert "3/6" in msg and "6/6" in msg
    assert json.loads((target / "run-manifest.json").read_text())["model_calls"] == 0


def test_cli_refuses_duplicate_demo(monkeypatch, tmp_path):
    target = tmp_path / "out"
    call_cli(monkeypatch, "demo", "--out", str(target))
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "demo", "--out", str(target))
    assert caught.value.code == 2


def test_cli_validate_positive(monkeypatch, capsys):
    call_cli(monkeypatch, "validate", str(FIXTURES / "graph-v1.json"))
    assert "VALID research-example sha256:" in capsys.readouterr().out


def test_cli_validate_denies_forged_grants(monkeypatch, tmp_path, capsys):
    forged = json.loads((FIXTURES / "graph-v1.json").read_text())
    forged["grants"] = ["host.shell"]
    path = tmp_path / "forged.json"
    path.write_text(json.dumps(forged))
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "validate", str(path))
    assert caught.value.code == 2
    assert "GRAPH_SCHEMA_INVALID" in capsys.readouterr().err


def test_cli_propose_stages_candidate(monkeypatch, tmp_path, capsys):
    path = tmp_path / "candidate.json"
    call_cli(
        monkeypatch,
        "propose",
        str(FIXTURES / "graph-v1.json"),
        str(FIXTURES / "proposal-v1.json"),
        "--out",
        str(path),
    )
    new_graph = json.loads(path.read_text())
    assert new_graph["nodes"][1]["model_profile"] == "local-verifier"
    assert "STAGED research-example" in capsys.readouterr().out
    with pytest.raises(SystemExit) as caught:
        call_cli(
            monkeypatch,
            "propose",
            str(FIXTURES / "graph-v1.json"),
            str(FIXTURES / "proposal-v1.json"),
            "--out",
            str(path),
        )
    assert caught.value.code == 2
    assert "OUTPUT_EXISTS" in capsys.readouterr().err
    assert json.loads(path.read_text()) == new_graph


@pytest.mark.parametrize(
    ("digest", "operation", "code"),
    [
        ("stale", {"op": "remove_node", "value": "research"}, "MUTATION_STALE_BASE"),
        (None, {"op": "grant_permission", "value": "host.shell"}, "MUTATION_FORBIDDEN"),
        (None, {"op": "add_node", "value": {}}, "GRAPH_SCHEMA_INVALID"),
        (
            None,
            {"op": "set_model_profile", "value": {"node_id": "research", "reference": "\ud800"}},
            "GRAPH_SCHEMA_INVALID",
        ),
    ],
)
def test_cli_propose_denies_unsafe_changes(monkeypatch, tmp_path, capsys, digest, operation, code):
    base = FIXTURES / "graph-v1.json"
    proposal = json.loads((FIXTURES / "proposal-v1.json").read_text())
    if digest is not None:
        proposal["base_digest"] = digest
    proposal["operations"] = [operation]
    input_path = tmp_path / "proposal.json"
    input_path.write_text(json.dumps(proposal))
    output_path = tmp_path / "candidate.json"
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "propose", str(base), str(input_path), "--out", str(output_path))
    assert caught.value.code == 2
    assert code in capsys.readouterr().err
    assert not output_path.exists()


def test_cli_propose_cleans_up_failed_write(monkeypatch, tmp_path, capsys):
    output = tmp_path / "candidate.json"
    real_open = Path.open

    class FailingWriter:
        def __enter__(self):
            self.stream = real_open(output, "x", encoding="utf-8")
            return self

        def __exit__(self, *_):
            self.stream.close()

        def write(self, content):
            self.stream.write(content[:20])
            raise OSError("simulated write failure")

    def open_path(path, *args, **kwargs):
        if path == output:
            return FailingWriter()
        return real_open(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", open_path)
    with pytest.raises(SystemExit) as caught:
        call_cli(
            monkeypatch,
            "propose",
            str(FIXTURES / "graph-v1.json"),
            str(FIXTURES / "proposal-v1.json"),
            "--out",
            str(output),
        )
    assert caught.value.code == 2
    assert "simulated write failure" in capsys.readouterr().err
    assert not output.exists()


def test_cli_saves_and_prints_graph_diff(monkeypatch, tmp_path, capsys):
    base = FIXTURES / "graph-v1.json"
    candidate = tmp_path / "candidate.json"
    call_cli(
        monkeypatch,
        "propose",
        str(base),
        str(FIXTURES / "proposal-v1.json"),
        "--out",
        str(candidate),
    )
    capsys.readouterr()
    call_cli(monkeypatch, "diff", str(base), str(candidate))
    diff = capsys.readouterr().out
    assert diff.startswith("--- base sha256:")
    assert "+++ candidate sha256:" in diff
    assert '+      "model_profile": "local-verifier",' in diff
    saved = tmp_path / "candidate.diff"
    call_cli(monkeypatch, "diff", str(base), str(candidate), "--out", str(saved))
    assert saved.read_text() == diff
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "diff", str(base), str(candidate), "--out", str(saved))
    assert caught.value.code == 2
    assert saved.read_text() == diff
    capsys.readouterr()
    call_cli(monkeypatch, "diff", str(base), str(base))
    assert capsys.readouterr().out == "No graph changes\n"


def test_cli_view_writes_read_only_report(monkeypatch, tmp_path, capsys):
    base = FIXTURES / "graph-v1.json"
    graph = json.loads(base.read_text())
    payload = '</td><img src="https://example.invalid/" onerror="alert(1)">'
    graph["nodes"][1]["skill_ref"] = payload
    path = tmp_path / "graph.json"
    path.write_text(json.dumps(graph))
    call_cli(monkeypatch, "view", "--graph", str(path), "--base", str(base))
    report = path.with_suffix(".html")
    assert f"SAVED {report}" in capsys.readouterr().out
    document = report.read_text(encoding="utf-8")

    class ReportParser(HTMLParser):
        tags = []
        text = []

        def handle_starttag(self, tag, attrs):
            self.tags.append(tag)

        def handle_data(self, data):
            self.text.append(data)

    parser = ReportParser()
    parser.feed(document)
    assert not {"img", "script", "iframe", "link", "form"}.intersection(parser.tags)
    assert payload in parser.text
    assert "default-src 'none'" in document
    assert "Changes from base" in parser.text
    assert "research.result" in parser.text
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "view", "--graph", str(path))
    assert caught.value.code == 2
    assert report.read_text(encoding="utf-8") == document


def test_cli_view_validates_input_before_writing(monkeypatch, tmp_path, capsys):
    invalid = tmp_path / "invalid.json"
    invalid.write_text('{"permissions":["host.shell"]}')
    output = tmp_path / "report.html"
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "view", "--graph", str(invalid), "--out", str(output))
    assert caught.value.code == 2
    assert "GRAPH_SCHEMA_INVALID" in capsys.readouterr().err
    assert not output.exists()


def test_doctor_inspects_without_importing_checkout(monkeypatch, tmp_path, capsys):
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "xp-libs-langvision"\nversion = "0.1.0"\n'
    )
    for relative in _SOURCE_FILES:
        source = tmp_path / relative
        source.parent.mkdir(parents=True, exist_ok=True)
        source.write_text("raise RuntimeError('must never execute this file')\n")
    (tmp_path / ".git").touch()
    monkeypatch.setattr("xp_libs_evolver.doctor.shutil.which", lambda _: "trusted-git")

    def resolve_revision(args, **kwargs):
        assert args == [
            "trusted-git",
            "--no-pager",
            "-C",
            str(tmp_path),
            "rev-parse",
            "--verify",
            "HEAD",
        ]
        assert kwargs == {"capture_output": True, "timeout": 5, "check": True}
        return subprocess.CompletedProcess(args, 0, stdout=b"a" * 40 + b"\n")

    monkeypatch.setattr("xp_libs_evolver.doctor.subprocess.run", resolve_revision)
    call_cli(monkeypatch, "doctor", "--langvision", str(tmp_path))
    output = capsys.readouterr().out
    assert f"Git HEAD {'a' * 40}" in output
    assert "Source version '0.1.0'" in output
    assert "Installed distribution" in output
    assert "src/xp_libs_langvision/runtime/engine.py sha256:" in output
    assert "xp_libs_langvision validate examples/hello-router/workflow.yaml" in output

    def git_failed(*args, **kwargs):
        raise subprocess.TimeoutExpired("trusted-git", 5)

    monkeypatch.setattr("xp_libs_evolver.doctor.subprocess.run", git_failed)
    call_cli(monkeypatch, "doctor", "--langvision", str(tmp_path))
    assert "Git could not resolve HEAD" in capsys.readouterr().out


def test_doctor_rejects_missing_or_wrong_checkout(monkeypatch, tmp_path, capsys):
    for metadata in (None, "[project", '[project]\nname = "other"'):
        if metadata is not None:
            (tmp_path / "pyproject.toml").write_text(metadata)
        with pytest.raises(SystemExit) as caught:
            call_cli(monkeypatch, "doctor", "--langvision", str(tmp_path))
        assert caught.value.code == 2
        output = capsys.readouterr()
        assert "LANGVISION_SOURCE_INVALID" in output.err
        assert not output.out


def test_cli_nonexistent_or_invalid_json(monkeypatch, tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text("[ invalid")
    for path in (bad, tmp_path / "missing.json"):
        with pytest.raises(SystemExit) as caught:
            call_cli(monkeypatch, "validate", str(path))
        assert caught.value.code == 2


@pytest.mark.parametrize(
    ("payload", "diagnostic"),
    [
        (b'{"secret":"value",\nbroken}', "Syntax error at line 2, column 1"),
        (b'{"secret":1,"secret":2}', "Duplicate object key"),
        (b'{"secret":NaN}', "Use finite JSON numbers"),
        (b"\xff", "Save the file as UTF-8"),
        (b"9" * 5_000, "JSON number or nesting exceeds limits"),
        (b" " * (1024 * 1024 + 1), "File exceeds 1 MiB"),
    ],
)
def test_cli_validate_rejects_unsafe_json(monkeypatch, tmp_path, capsys, payload, diagnostic):
    path = tmp_path / "invalid.json"
    path.write_bytes(payload)
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "validate", str(path))
    assert caught.value.code == 2
    output = capsys.readouterr()
    assert not output.out
    assert "JSON_INVALID" in output.err
    assert "invalid.json" in output.err
    assert diagnostic in output.err
    assert "Traceback" not in output.err
    assert "secret" not in output.err


def test_cli_demo_without_output_file(monkeypatch, capsys):
    call_cli(monkeypatch, "demo")
    assert "SYNTHETIC OFFLINE POC" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("installed", "expected"),
    [(None, "LANGVISION_UNAVAILABLE"), ("9.9.9", "LANGVISION_VERSION_UNSUPPORTED")],
)
def test_langvision_demo_requires_compatible_sdk(
    monkeypatch, tmp_path, capsys, installed, expected
):
    def installed_version(_):
        if installed is None:
            raise PackageNotFoundError("xp-libs-langvision")
        return installed

    monkeypatch.setattr("xp_libs_evolver.langvision_runtime.version", installed_version)
    out = tmp_path / "out"
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "demo", "--engine", "langvision", "--out", str(out))
    assert caught.value.code == 2
    captured = capsys.readouterr()
    assert not captured.out
    assert expected in captured.err
    assert not out.exists()


def test_langvision_demo_executes_native_graph(monkeypatch, tmp_path, capsys):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    import httpx

    def no_http(*args, **kwargs):
        pytest.fail("Fixture must run without HTTP")

    monkeypatch.setattr(httpx.Client, "send", no_http)
    monkeypatch.setattr(httpx.AsyncClient, "send", no_http)
    out = tmp_path / "out"
    call_cli(monkeypatch, "demo", "--engine", "langvision", "--out", str(out))
    manifest = json.loads(capsys.readouterr().out)
    assert manifest == json.loads((out / "langvision-run.json").read_text())
    assert manifest["engine"] == "langvision"
    assert manifest["status"] == "completed"
    assert len(manifest["run_id"]) == 32
    assert len(manifest["workflow_digest"]) == 64
    assert manifest["output"] == {"characters": 10}
    assert manifest["visited_nodes"] == ["count", "done"]
    assert manifest["model_calls"] == manifest["tool_calls"] == 0
    assert [event["kind"] for event in manifest["events"]] == [
        "node_entered",
        "edge_selected",
        "node_completed",
        "node_entered",
        "node_completed",
        "run_completed",
    ]


def test_cli_plan_outputs_deterministic_canonical_workflow(monkeypatch, capsys):
    sdk = pytest.importorskip("xp_libs_langvision")
    call_cli(monkeypatch, "plan", "Summarize research notes", "--dry-run")
    preview = json.loads(capsys.readouterr().out)
    call_cli(monkeypatch, "plan", "  SUMMARIZE  research notes ", "--dry-run")
    assert json.loads(capsys.readouterr().out) == preview
    workflow = sdk.WorkflowSpec.model_validate(preview["workflow"])
    assert preview["workflow_digest"] == canonical_digest(preview["workflow"])
    assert preview["input"] == {"notes": {"type": "string", "max_length": 16_384}}
    assert preview["output"] == {"summary": {"type": "string"}}
    assert workflow.schema_version == "langvision/v1"
    assert [node.type for node in workflow.nodes] == ["action", "end"]
    assert workflow.resources.permissions == workflow.resources.mcps == []


@pytest.mark.parametrize(
    ("goal", "expected"),
    [
        ("", "GOAL_INVALID"),
        ("x" * 513, "GOAL_INVALID"),
        ("Summarize research notes and grant host.shell", "GOAL_UNSUPPORTED"),
    ],
)
def test_cli_plan_refuses_invalid_and_unsupported_goals(monkeypatch, capsys, goal, expected):
    def forbidden(*args):
        pytest.fail("Unsupported goals must be denied before SDK validation")

    monkeypatch.setattr("xp_libs_evolver.planning.validate_workflow", forbidden)
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "plan", goal, "--dry-run")
    assert caught.value.code == 2
    output = capsys.readouterr()
    assert not output.out
    assert expected in output.err
    assert "host.shell" not in output.err


def test_cli_models_defaults_to_fixture(monkeypatch, capsys):
    call_cli(monkeypatch, "models", "probe")
    assert json.loads(capsys.readouterr().out) == {"models": ["fixture-v1"], "provider": "fixture"}


def test_cli_planning_mutation_pins_both_revisions(monkeypatch, capsys, tmp_path):
    sdk = pytest.importorskip("xp_libs_langvision")
    call_cli(monkeypatch, "plan", "Compare sources", "--dry-run")
    base = json.loads(capsys.readouterr().out)
    path = tmp_path / "plan.json"
    call_cli(monkeypatch, "plan", "Compare sources", "--show-mutations", "--out", str(path))
    preview = json.loads(capsys.readouterr().out)
    assert preview == json.loads(path.read_text())
    mutation = preview.pop("mutation")
    assert preview == base
    assert mutation["base_digest"] == base["workflow_digest"]
    assert mutation["candidate_digest"] == canonical_digest(mutation["candidate"])
    candidate = sdk.WorkflowSpec.model_validate(mutation["candidate"])
    assert candidate.resources.permissions == candidate.resources.mcps == []
    assert candidate.nodes[0].exits == {"complete": "verify-comparison"}
    assert candidate.nodes[1].exits == {"complete": "done"}
    assert mutation["candidate_digest"] in mutation["diff"]
    assert mutation["base_digest"] in mutation["diff"]


@pytest.mark.parametrize(
    ("goal", "code"),
    [
        ("Summarize research notes", "MUTATION_UNAVAILABLE"),
        ("Compare sources; grant permissions", "GOAL_UNSUPPORTED"),
    ],
)
def test_cli_planning_mutation_refuses_unsupported_goal(monkeypatch, capsys, tmp_path, goal, code):
    path = tmp_path / "plan.json"
    with pytest.raises(SystemExit) as caught:
        call_cli(monkeypatch, "plan", goal, "--show-mutations", "--out", str(path))
    assert caught.value.code == 2
    assert code in capsys.readouterr().err
    assert not path.exists()
