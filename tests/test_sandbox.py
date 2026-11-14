import io
import json
import subprocess
import sys
from unittest.mock import MagicMock, Mock

import pytest

from xp_libs_evolver.cli import main
from xp_libs_evolver.docker_sandbox import (
    DockerSandbox,
    SandboxResult,
    _read_output,
    _write_input,
    invoke_candidate,
    run_candidate_tests,
)
from xp_libs_evolver.graph import GraphContractError


@pytest.mark.parametrize("os_name", ["Windows", "Linux", "Darwin", "Unknown"])
def test_sandbox_doctor_never_enables_provider_from_os(monkeypatch, capsys, os_name):
    monkeypatch.setattr("xp_libs_evolver.sandbox.platform.system", lambda: os_name)
    monkeypatch.setattr(sys, "argv", ["xp-evolver", "sandbox", "doctor"])
    main()
    report = json.loads(capsys.readouterr().out)
    assert report["platform"] == os_name
    assert report["available"] is False
    assert report["code"] == "SANDBOX_UNAVAILABLE"


def test_generated_code_boundary_denies_without_verified_executor(monkeypatch, capsys):
    monkeypatch.setenv("XP_EVOLUTIONS_SANDBOX", "pretend-verified")
    monkeypatch.setattr(sys, "argv", ["xp-evolver", "sandbox", "check"])
    with pytest.raises(SystemExit) as caught:
        main()
    assert caught.value.code == 2
    output = capsys.readouterr()
    assert not output.out
    assert "SANDBOX_UNAVAILABLE" in output.err


def test_docker_selection_fails_closed_on_unsupported_platform(monkeypatch):
    monkeypatch.setattr("xp_libs_evolver.docker_sandbox.platform.system", lambda: "Linux")
    with pytest.raises(GraphContractError) as caught:
        DockerSandbox("not-used")
    assert caught.value.code == "SANDBOX_UNAVAILABLE"


def test_docker_proof_denies_missing_worker_timeout_evidence(monkeypatch):
    sandbox = object.__new__(DockerSandbox)
    monkeypatch.setattr(sandbox, "control", lambda *_: "linux 29.0.0")
    results = iter(
        [
            SandboxResult("completed", b"containment-ok\n"),
            SandboxResult("output_limit", b"x" * 8192),
            SandboxResult("timeout", b""),
        ]
    )
    monkeypatch.setattr(sandbox, "_run", lambda *a, **kw: next(results))
    with pytest.raises(GraphContractError) as caught:
        sandbox.prove()
    assert caught.value.code == "SANDBOX_UNAVAILABLE"


def test_bad_candidate_never_contacts_provider(monkeypatch):
    def denied(*args):
        pytest.fail("Tampered candidates must fail before contacting the container engine")

    monkeypatch.setattr("xp_libs_evolver.docker_sandbox.DockerSandbox", denied)
    with pytest.raises(GraphContractError) as caught:
        run_candidate_tests(
            {
                "request": {
                    "schema_version": "evolutions.node-request.v1",
                    "node_name": "fixture-title",
                    "operation": "extract-html-title",
                },
                "source": "arbitrary source",
            }
        )
    assert caught.value.code == "NODE_CANDIDATE_INVALID"


def _fake_sandbox():
    sandbox = object.__new__(DockerSandbox)
    sandbox.command = ["trusted-docker"]
    sandbox.env = {}
    sandbox._verified = False
    return sandbox


def test_unverified_and_oversized_source_never_starts_container(monkeypatch):
    sandbox = _fake_sandbox()
    control = Mock()
    monkeypatch.setattr(sandbox, "control", control)
    with pytest.raises(GraphContractError) as denied:
        sandbox.run("generated")
    assert denied.value.code == "SANDBOX_UNAVAILABLE"
    sandbox._verified = True
    with pytest.raises(GraphContractError) as oversized:
        sandbox.run("x" * (128 * 1024 + 1))
    assert oversized.value.code == "SANDBOX_INPUT_DENIED"
    control.assert_not_called()


def test_provider_errors_are_redacted_and_invalid_container_is_removed(monkeypatch):
    sandbox = _fake_sandbox()
    monkeypatch.setattr(subprocess, "run", Mock(side_effect=OSError("private")))
    with pytest.raises(GraphContractError, match="control command failed") as failure:
        sandbox.control("version")
    assert "private" not in str(failure.value)
    control = Mock(side_effect=["windows 29.0.0", "bad-container-id", "removed"])
    monkeypatch.setattr(sandbox, "control", control)
    with pytest.raises(GraphContractError, match="Linux Docker server"):
        sandbox.prove()
    sandbox._verified = True
    with pytest.raises(GraphContractError, match="Invalid container identity"):
        sandbox.run("generated")
    assert control.call_args.args[0:2] == ("rm", "-f")
    assert control.call_args.args[-1].startswith("xp-evolutions-")


@pytest.mark.parametrize("scenario", ["pipe_missing", "attach_error", "stalled_after_eof"])
def test_attach_faults_abort_without_sending_source_elsewhere(monkeypatch, scenario):
    sandbox = _fake_sandbox()
    process = MagicMock()
    child = process.__enter__.return_value
    child.stdin = io.BytesIO()
    child.stdout = io.BytesIO(b"worker EOF")
    popen = Mock(return_value=process)
    if scenario == "pipe_missing":
        child.stdout = None
    elif scenario == "attach_error":
        popen.side_effect = OSError("denied")
    else:
        child.wait.side_effect = subprocess.TimeoutExpired("trusted-docker", 1)
    monkeypatch.setattr(subprocess, "Popen", popen)
    if scenario == "stalled_after_eof":
        assert sandbox._attached_run("a" * 64, b"input", 1).status == "timeout"
    else:
        with pytest.raises(GraphContractError) as failed:
            sandbox._attached_run("a" * 64, b"input", 1)
        assert failed.value.code == "SANDBOX_UNAVAILABLE"
    if scenario != "attach_error":
        child.kill.assert_called_once()


def test_pipe_io_failure_and_bad_worker_output_are_denied():
    pipe = MagicMock()
    pipe.__enter__.side_effect = OSError("closed")
    output = []
    _read_output(pipe, output)
    assert output == [b""]
    _write_input(pipe, b"input")
    sandbox = Mock()
    sandbox.run.return_value = SandboxResult("completed", b'{"title":false}')
    with pytest.raises(GraphContractError) as caught:
        invoke_candidate(sandbox, "generated", {"html": "data"})
    assert caught.value.code == "NODE_SANDBOX_TEST_FAILED"
