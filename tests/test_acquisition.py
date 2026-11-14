import asyncio

import pytest

from xp_libs_evolver.acquisition import acquire_demo
from xp_libs_evolver.broker import CapabilityBroker
from xp_libs_evolver.docker_sandbox import run_candidate_tests
from xp_libs_evolver.graph import GraphContractError


def test_acquire_requires_consent_before_contacting_provider(tmp_path, monkeypatch):
    def forbidden(*args):
        pytest.fail("Approval must be verified before opening the provider")

    monkeypatch.setattr("xp_libs_evolver.acquisition.DockerSandbox", forbidden)
    preview = asyncio.run(acquire_demo(tmp_path, docker_desktop=True))
    assert preview["status"] == "approval_required"
    assert preview["candidate"]["sandbox_tests"] == "not_run"
    approval = preview["approval"]
    request = approval["request_id"]
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(
            acquire_demo(
                tmp_path, approval={"request_id": request, "token": "forged"}, docker_desktop=True
            )
        )
    assert caught.value.code == "APPROVAL_REQUIRED"
    broker = CapabilityBroker(tmp_path)
    receipt = {"request_id": request, "token": broker.approve(request, approval["action"])}
    with pytest.raises(GraphContractError) as disabled:
        asyncio.run(acquire_demo(tmp_path, approval=receipt))
    assert disabled.value.code == "SANDBOX_UNAVAILABLE"
    broker.revoke(request)
    with pytest.raises(GraphContractError) as revoked:
        asyncio.run(acquire_demo(tmp_path, approval=receipt, docker_desktop=True))
    assert revoked.value.code == "APPROVAL_REVOKED"


def test_acquire_rejects_self_approval_fields(tmp_path):
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(acquire_demo(tmp_path, approval={"approved": True}, docker_desktop=True))
    assert caught.value.code == "APPROVAL_REQUIRED"


def test_acquire_rechecks_revocation_at_dispatch(tmp_path, monkeypatch):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    preview = asyncio.run(acquire_demo(tmp_path))
    approval = preview["approval"]
    request = approval["request_id"]
    broker = CapabilityBroker(tmp_path)
    receipt = {"request_id": request, "token": broker.approve(request, approval["action"])}

    class Probe:
        def __init__(self, config):
            pass

        def prove(self):
            broker.revoke(request)
            return {"provider": "test-fixture"}

    def require_approval(provider, source, inputs, *, authorize):
        authorize()
        pytest.fail("Revoked approval must deny dispatch")

    monkeypatch.setattr("xp_libs_evolver.acquisition.DockerSandbox", Probe)
    monkeypatch.setattr("xp_libs_evolver.acquisition.exercise_candidate", lambda *a: [])
    monkeypatch.setattr("xp_libs_evolver.acquisition.invoke_candidate", require_approval)
    with pytest.raises(GraphContractError) as revoked:
        asyncio.run(acquire_demo(tmp_path, approval=receipt, docker_desktop=True))
    assert revoked.value.code == "APPROVAL_REVOKED"


def test_opt_in_acquisition_uses_real_docker_and_langvision(pytestconfig, tmp_path):
    if not pytestconfig.getoption("--verify-docker-desktop"):
        pytest.skip("Supply --verify-docker-desktop to run the real Windows isolation test")
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    broker = CapabilityBroker(tmp_path)
    prepared = asyncio.run(acquire_demo(tmp_path))
    preview = prepared["approval"]
    request = preview["request_id"]
    receipt = {"request_id": request, "token": broker.approve(request, preview["action"])}
    result = asyncio.run(acquire_demo(tmp_path, approval=receipt, docker_desktop=True))
    assert result["engine"] == "langvision"
    assert result["status"] == "completed"
    assert result["isolation"]["provider"] == "docker-desktop-linux"
    assert result["output"] == {"title": "Pilot evidence"}
    assert len(result["sandbox_tests"]) == 2
    isolated_tests = run_candidate_tests(prepared["candidate"])
    assert isolated_tests["source_digest"] == result["candidate_digest"]
    assert all(case["passed"] for case in isolated_tests["tests"])
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(acquire_demo(tmp_path, approval=receipt, docker_desktop=True))
    assert caught.value.code == "APPROVAL_REPLAY"
