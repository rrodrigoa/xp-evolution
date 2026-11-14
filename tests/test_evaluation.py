import asyncio
import json
from pathlib import Path

import pytest

from xp_libs_evolver.evaluation import _measure, evaluate_suite, read_cases, search_candidates
from xp_libs_evolver.graph import GraphContractError, canonical_digest

FIXTURE = Path(__file__).parents[1] / "fixtures/eval-suite.json"


def test_paired_evaluation_grades_real_runs_and_seals_report():
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    suite = json.loads(FIXTURE.read_text())
    suite["cases"][0]["expected"] = "intentionally different"
    report = asyncio.run(evaluate_suite(suite))
    digest = report.pop("report_digest")
    assert digest == canonical_digest(report)
    assert report["quality"] == {"baseline": 2, "candidate": 2}
    assert report["baseline_digest"] != report["candidate_digest"]
    ids = {run["run_id"] for pair in report["pairs"] for run in pair.values()}
    assert len(ids) == 6
    assert all(
        len(run["workflow_digest"]) == 64 for pair in report["pairs"] for run in pair.values()
    )
    assert "intentionally different" not in json.dumps(report)


@pytest.mark.parametrize("field", ["grants", "workflow", "score"])
def test_eval_rejects_fixture_overrides(field):
    suite = json.loads(FIXTURE.read_text())
    suite["cases"][0][field] = True
    with pytest.raises(GraphContractError) as caught:
        read_cases(suite)
    assert caught.value.code == "EVAL_CASE_INVALID"


def test_evaluator_ignores_runner_scores_and_requires_pinned_run(monkeypatch):
    case = {"id": "pair", "inputs": {"first": "one", "second": "two"}, "expected": ""}

    async def run(request, **kwargs):
        assert request["inputs"] == case["inputs"]
        assert "expected" not in request
        return {
            "engine": "langvision",
            "plan_digest": "pinned",
            "model_calls": 0,
            "tool_calls": 0,
            "run_id": "run",
            "workflow_digest": "native",
            "status": "completed",
            "output": {"comparison": "wrong"},
            "score": 100,
        }

    monkeypatch.setattr("xp_libs_evolver.evaluation.run_goal", run)
    assert asyncio.run(_measure(case, True, "pinned"))["passed"] is False
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(_measure(case, True, "different"))
    assert caught.value.code == "EVAL_AUTHORITY_VIOLATION"


def test_search_archives_every_native_trial_and_uses_stable_tie_break():
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    search = json.loads(FIXTURE.with_name("evolve-suite.json").read_text())
    report = asyncio.run(search_candidates(search, 3))
    assert [trial["quality"] for trial in report["trials"]] == [1, 1, 2]
    assert report["winner"] == "casefolded"
    assert len({trial["digest"] for trial in report["trials"]}) == 3
    assert all(len(trial["runs"]) == 2 for trial in report["trials"])
    tie = asyncio.run(search_candidates(search, 2))
    assert len(tie["trials"]) == 2
    assert tie["winner"] == "baseline"


def test_search_rejects_budget_escape_before_sdk():
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(search_candidates(None, 4))
    assert caught.value.code == "EVAL_BUDGET_DENIED"
