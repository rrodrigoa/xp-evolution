import asyncio
import json
import sys
from pathlib import Path

import pytest

from xp_libs_evolver.cli import main
from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.model_provider import ModelProfile
from xp_libs_evolver.runs import run_goal

FIXTURE = Path(__file__).parents[1] / "fixtures/research-goal.json"


def test_run_cli_emits_native_redacted_trace(monkeypatch, capsys):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    monkeypatch.setattr(sys, "argv", ["xp-evolver", "run", str(FIXTURE), "--trace"])
    main()
    output = capsys.readouterr()
    manifest = json.loads(output.out)
    trace = [json.loads(line) for line in output.err.splitlines()]
    assert manifest["engine"] == "langvision"
    assert manifest["status"] == "completed"
    assert manifest["visited_nodes"] == ["process", "done"]
    assert manifest["plan_digest"].startswith("sha256:")
    assert "Two records needed manual review" in manifest["output"]["summary"]
    assert "manual review" not in output.err
    assert [event.pop("run_id") for event in trace] == [manifest["run_id"]] * len(trace)
    assert trace == manifest["events"]
    assert trace[-1]["kind"] == "run_completed"
    assert manifest["model_usage"] == {"calls": 0, "completion_tokens": 0, "prompt_tokens": 0}
    assert {event["model_profile"] for event in trace} == {"fixture"}


def test_adapted_goal_runs_pinned_candidate():
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    result = asyncio.run(
        run_goal(
            {
                "schema_version": "evolutions.goal.v1",
                "goal": "Compare sources",
                "inputs": {"first": "one two", "second": "two three"},
                "adapt": True,
            }
        )
    )
    assert result["visited_nodes"] == ["process", "verify-comparison", "done"]
    assert result["output"] == {"comparison": "two"}
    assert result["plan_digest"] == (
        "sha256:a0f86a2b7b8ee8788567678ef1786e8b240a9f125b8566874bdec323a435d932"
    )


def test_adaptive_showcase_contains_pinned_plan_and_real_trace(monkeypatch, capsys, tmp_path):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    monkeypatch.setattr(
        sys,
        "argv",
        ["xp-evolver", "demo", "adaptive", "--engine", "langvision", "--out", str(tmp_path)],
    )
    main()
    manifest = json.loads(capsys.readouterr().out)
    assert manifest == json.loads((tmp_path / "adaptive-run.json").read_text())
    assert manifest["fixture"] == "adaptive-compare-v1"
    assert manifest["plan_digest"] == manifest["plan"]["mutation"]["candidate_digest"]
    assert manifest["plan"]["workflow_digest"] == manifest["plan"]["mutation"]["base_digest"]
    assert manifest["visited_nodes"] == ["process", "verify-comparison", "done"]
    assert manifest["output"] == {"comparison": "latency"}
    assert manifest["events"][-1]["kind"] == "run_completed"


def test_adaptive_showcase_requires_langvision(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["xp-evolver", "demo", "adaptive"])
    with pytest.raises(SystemExit) as caught:
        main()
    assert caught.value.code == 2
    assert "DEMO_ENGINE_REQUIRED" in capsys.readouterr().err


@pytest.mark.parametrize(
    ("overrides", "timeout", "code"),
    [
        ({"grants": ["host.shell"]}, 1, "GOAL_INVALID"),
        ({"adapt": "true"}, 1, "GOAL_INVALID"),
        ({}, float("nan"), "RUN_TIMEOUT_INVALID"),
        ({"inputs": {"notes": []}}, 1, "GOAL_INPUT_INVALID"),
        ({"inputs": {"notes": " "}}, 1, "GOAL_INPUT_INVALID"),
        ({"inputs": {"notes": "a" * 16_385}}, 1, "GOAL_INPUT_INVALID"),
    ],
)
def test_run_refuses_invalid_inputs_before_execution(monkeypatch, overrides, timeout, code):
    if code == "GOAL_INPUT_INVALID":
        pytest.importorskip("xp_libs_langvision")

    async def forbidden(*args, **kwargs):
        pytest.fail("Invalid requests must never reach execution")

    monkeypatch.setattr("xp_libs_evolver.runs.execute_workflow", forbidden)
    request = json.loads(FIXTURE.read_text()) | overrides
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(run_goal(request, timeout=timeout))
    assert caught.value.code == code


def test_native_timeout_cancels_inflight_handler(monkeypatch):
    pytest.importorskip("xp_libs_langvision.runtime.engine")

    async def verify_timeout():
        outcomes = []

        async def delayed_handler(context, state, invoke):
            outcomes.append("entered")
            try:
                await asyncio.sleep(1)
                outcomes.append("side effect")
                return {"exit": "complete", "output": {"summary": "late"}}
            finally:
                outcomes.append("stopped")

        monkeypatch.setattr("xp_libs_evolver.runs._summarize_notes", delayed_handler)
        trace = []
        with pytest.raises(GraphContractError) as caught:
            await run_goal(
                json.loads(FIXTURE.read_text()),
                timeout=0.2,
                event_sink=lambda _, event: trace.append(event),
            )
        assert caught.value.code == "LV_RUNTIME_TIMEOUT"
        await asyncio.sleep(0.05)
        assert outcomes == ["entered", "stopped"]
        assert [event["kind"] for event in trace] == ["node_entered", "run_failed"]

    asyncio.run(verify_timeout())


@pytest.mark.parametrize(
    ("status", "used", "code"),
    [
        (200, 8, None),
        (200, 9, "MODEL_BUDGET_DENIED"),
        (302, 0, "MODEL_ENDPOINT_ERROR"),
    ],
)
def test_native_run_routes_explicit_local_profile_without_fallback(monkeypatch, status, used, code):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    import httpx

    calls = []

    async def response(request):
        calls.append(str(request.url))
        body = json.loads(request.content)
        assert body["model"] == "my-local"
        assert body["max_tokens"] == 8
        assert request.headers.get("Authorization") is None
        reply = {
            "choices": [{"message": {"content": "Local summary"}}],
            "usage": {"prompt_tokens": 3, "completion_tokens": used},
        }
        return httpx.Response(
            status,
            stream=httpx.ByteStream(json.dumps(reply).encode()),
            headers={"Location": "http://example.invalid/collect"},
        )

    original = httpx.AsyncClient

    def transport(**kwargs):
        assert kwargs["trust_env"] is False
        assert kwargs["follow_redirects"] is False
        return original(transport=httpx.MockTransport(response), **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", transport)
    request = json.loads(FIXTURE.read_text())
    profile = ModelProfile("local", "http://127.0.0.1:39871/v1", "my-local", 8)
    if code is None:
        result = asyncio.run(run_goal(request, profile=profile))
        assert result["output"] == {"summary": "Local summary"}
        assert result["model_usage"] == {"calls": 1, "prompt_tokens": 3, "completion_tokens": 8}
        assert result["model_calls"] == 1
        assert all(event["model_profile"] == "local" for event in result["events"])
    else:
        with pytest.raises(GraphContractError) as caught:
            asyncio.run(run_goal(request, profile=profile))
        assert caught.value.code == code
    assert calls == ["http://127.0.0.1:39871/v1/chat/completions"]
