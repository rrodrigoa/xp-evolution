"""Independently grade paired runs of pinned LangVision fixture workflows."""

import re
from time import perf_counter
from typing import TypedDict

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.planning import MAX_INPUT_CHARS, normalized_comparison_workflow, plan_goal
from xp_libs_evolver.runs import run_goal

_GOAL = "Compare sources"
_TIMEOUT = 2
_RUBRIC = {"version": "exact-comparison-v1", "model_calls": 0, "tool_calls": 0, "timeout": _TIMEOUT}


class EvalCase(TypedDict):
    id: str
    inputs: dict[str, str]
    expected: str


class Trial(TypedDict):
    variant: str
    digest: str
    workflow: dict[str, object]
    nodes: int
    quality: int
    runs: list[dict[str, object]]


class SearchReport(TypedDict):
    schema_version: str
    engine: str
    suite_digest: str
    rubric_digest: str
    budget: dict[str, int]
    trials: list[Trial]
    winner: str
    report_digest: str


def read_cases(suite: object) -> list[EvalCase]:
    if (
        not isinstance(suite, dict)
        or set(suite) != {"schema_version", "cases"}
        or suite["schema_version"] != "evolutions.eval-suite.v1"
        or not isinstance(suite["cases"], list)
        or not 1 <= len(suite["cases"]) <= 12
    ):
        raise GraphContractError("EVAL_SUITE_INVALID", "Expected a bounded paired evaluation suite")
    cases: list[EvalCase] = []
    ids: set[str] = set()
    for case in suite["cases"]:
        if (
            not isinstance(case, dict)
            or set(case) != {"id", "inputs", "expected"}
            or not isinstance(case["id"], str)
            or re.fullmatch(r"[a-z][a-z0-9-]{0,63}", case["id"]) is None
            or case["id"] in ids
            or not isinstance(case["inputs"], dict)
            or set(case["inputs"]) != {"first", "second"}
            or any(
                not isinstance(text, str) or not text.strip() or len(text) > MAX_INPUT_CHARS
                for text in case["inputs"].values()
            )
            or not isinstance(case["expected"], str)
            or len(case["expected"]) > MAX_INPUT_CHARS
        ):
            raise GraphContractError(
                "EVAL_CASE_INVALID", "Expected unique cases with bounded texts"
            )
        ids.add(case["id"])
        cases.append(
            {"id": case["id"], "inputs": dict(case["inputs"]), "expected": case["expected"]}
        )
    canonical_digest({"cases": cases})
    return cases


async def _measure(
    case: EvalCase, adapt: bool, revision: str, *, normalize: bool = False
) -> dict[str, object]:
    started = perf_counter()
    try:
        run = await run_goal(
            {
                "schema_version": "evolutions.goal.v1",
                "goal": _GOAL,
                "inputs": case["inputs"],
                "adapt": adapt,
            },
            timeout=_TIMEOUT,
            normalize_comparison=normalize,
        )
    except GraphContractError as exc:
        return {
            "id": case["id"],
            "passed": False,
            "error": exc.code,
            "latency_ms": round((perf_counter() - started) * 1000, 3),
            "cost_usd": 0,
        }
    if (
        run["engine"] != "langvision"
        or run["plan_digest"] != revision
        or run["model_calls"] != 0
        or run["tool_calls"] != 0
    ):
        raise GraphContractError("EVAL_AUTHORITY_VIOLATION", "Unexpected runtime revision or calls")
    return {
        "id": case["id"],
        "run_id": run["run_id"],
        "workflow_digest": run["workflow_digest"],
        "passed": run["status"] == "completed"
        and run["output"] == {"comparison": case["expected"]},
        "latency_ms": round((perf_counter() - started) * 1000, 3),
        "cost_usd": 0,
    }


async def evaluate_suite(suite: object) -> dict[str, object]:
    cases = read_cases(suite)
    plan = plan_goal(_GOAL, show_mutations=True)
    baseline = plan["workflow_digest"]
    candidate = plan["mutation"]["candidate_digest"]
    pairs = []
    for case in cases:
        old = await _measure(case, False, baseline)
        new = await _measure(case, True, candidate)
        pairs.append({"baseline": old, "candidate": new})
    report = {
        "schema_version": "evolutions.eval-result.v1",
        "engine": "langvision",
        "suite_digest": canonical_digest({"cases": cases}),
        "rubric_digest": canonical_digest(_RUBRIC),
        "baseline_digest": baseline,
        "candidate_digest": candidate,
        "case_count": len(cases),
        "quality": {
            variant: sum(pair[variant]["passed"] is True for pair in pairs)
            for variant in ("baseline", "candidate")
        },
        "pairs": pairs,
    }
    return {**report, "report_digest": canonical_digest(report)}


async def search_candidates(suite: object, max_candidates: int) -> SearchReport:
    if type(max_candidates) is not int or not 1 <= max_candidates <= 3:
        raise GraphContractError("EVAL_BUDGET_DENIED", "Search permits one to three candidates")
    cases = read_cases(suite)
    plan = plan_goal(_GOAL, show_mutations=True)
    variants = [
        ("baseline", plan["workflow"], False, False, 2),
        ("verified", plan["mutation"]["candidate"], True, False, 3),
    ][:max_candidates]
    if max_candidates == 3:
        variants.append(("casefolded", normalized_comparison_workflow(), False, True, 3))
    trials: list[Trial] = []
    for name, workflow, adapt, normalize, nodes in variants:
        revision = canonical_digest(workflow)
        results = [await _measure(case, adapt, revision, normalize=normalize) for case in cases]
        trials.append(
            {
                "variant": name,
                "digest": revision,
                "workflow": workflow,
                "nodes": nodes,
                "quality": sum(result["passed"] is True for result in results),
                "runs": results,
            }
        )
    winner = max(trials, key=lambda trial: (trial["quality"], -trial["nodes"]))
    report = {
        "schema_version": "evolutions.search.v1",
        "engine": "langvision",
        "suite_digest": canonical_digest({"cases": cases}),
        "rubric_digest": canonical_digest(_RUBRIC),
        "budget": {"candidates": max_candidates, "case_count": len(cases), "model_calls": 0},
        "trials": trials,
        "winner": winner["variant"],
    }
    return {
        "schema_version": "evolutions.search.v1",
        "engine": "langvision",
        "suite_digest": canonical_digest({"cases": cases}),
        "rubric_digest": canonical_digest(_RUBRIC),
        "budget": {"candidates": max_candidates, "case_count": len(cases), "model_calls": 0},
        "trials": trials,
        "winner": winner["variant"],
        "report_digest": canonical_digest(report),
    }
