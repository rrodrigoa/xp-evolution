import asyncio
import json
from pathlib import Path

import pytest

from xp_libs_evolver.model_provider import ModelProfile
from xp_libs_evolver.runs import run_goal


def test_opt_in_local_model_runs_in_langvision(pytestconfig):
    url = pytestconfig.getoption("--model-url")
    model = pytestconfig.getoption("--model-id")
    if url is None and model is None:
        pytest.skip("Supply --model-url and --model-id to enable the live model smoke")
    if url is None or model is None:
        pytest.fail("Both --model-url and --model-id are required for the live model smoke")
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    fixture = Path(__file__).parents[1] / "fixtures/research-goal.json"
    request = json.loads(fixture.read_text(encoding="utf-8"))
    profile = ModelProfile("local", url, model, 96)
    result = asyncio.run(run_goal(request, profile=profile))
    assert result["engine"] == "langvision"
    assert result["status"] == "completed"
    assert result["output"]["summary"].strip()
    assert result["model_calls"] == 1
    assert 0 < result["model_usage"]["completion_tokens"] <= 96
