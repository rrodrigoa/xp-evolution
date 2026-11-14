import asyncio
import json
from pathlib import Path

import pytest

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.meta import compare_strategies, evaluate_meta, meta_demo, read_meta_task

FIXTURE = Path(__file__).parents[1] / "fixtures/meta-task.json"


def test_meta_compares_reviewed_strategies_on_native_runtime():
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    task = json.loads(FIXTURE.read_text())
    preview = asyncio.run(compare_strategies(task))
    evidence = asyncio.run(compare_strategies(task, execute=True))
    assert preview["mode"] == "preview"
    assert evidence["mode"] == "langvision"
    baseline, candidate = evidence["strategies"]
    assert [item["digest"] for item in preview["strategies"]] == [
        baseline["digest"],
        candidate["digest"],
    ]
    assert baseline["trace"]["output"] == {"template": "Summarize research notes"}
    assert candidate["trace"]["output"] == {"template": "Compare sources"}
    assert candidate["trace"]["visited_nodes"] == ["decompose", "route", "verify-intent", "done"]
    assert all(
        trial["digest"] == canonical_digest(trial["workflow"]) for trial in (baseline, candidate)
    )
    assert all(
        trial["workflow"]["resources"]["permissions"] == [] for trial in (baseline, candidate)
    )


@pytest.mark.parametrize("patch", [{"grants": []}, {"evaluator": "approve"}, {"goal": "shell run"}])
def test_meta_request_cannot_change_policy_or_evaluator(patch):
    with pytest.raises(GraphContractError) as caught:
        read_meta_task(json.loads(FIXTURE.read_text()) | patch)
    assert caught.value.code in ("META_TASK_INVALID", "META_TASK_UNSUPPORTED")


def test_meta_search_ranks_frozen_strategies():
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    result = asyncio.run(evaluate_meta(2))
    assert result["winner"] == "verified"
    assert [trial["score"] for trial in result["trials"]] == [1, 2]
    assert len({run["run_id"] for trial in result["trials"] for run in trial["runs"]}) == 4


def test_meta_search_budgets_and_cancels(monkeypatch):
    outcomes = []

    async def slow(*args):
        try:
            await asyncio.sleep(10)
        finally:
            outcomes.append("cancelled")

    monkeypatch.setattr("xp_libs_evolver.meta.grade_strategy", slow)
    monkeypatch.setattr("xp_libs_evolver.meta._MAX_WALL_SECONDS", 0.02)
    with pytest.raises(GraphContractError) as capped:
        asyncio.run(evaluate_meta(3))
    assert capped.value.code == "META_BUDGET_DENIED"
    assert not outcomes
    with pytest.raises(GraphContractError) as timeout:
        asyncio.run(evaluate_meta(2))
    assert timeout.value.code == "META_TIMEOUT"
    assert outcomes == ["cancelled"]


def test_meta_demo_uses_heldout_ablation_and_compiles_bounded_task():
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    report = asyncio.run(meta_demo())
    assert report["ablation"]["without_verifier"]["score"] == 1
    assert report["ablation"]["with_verifier"]["score"] == 2
    assert report["selected_strategy"] == "verified"
    assert report["task_plan"]["goal"] == "Compare sources"
    assert report["task_plan"]["workflow"]["resources"]["permissions"] == []
    assert report["run"]["model_calls"] == report["run"]["tool_calls"] == 0
