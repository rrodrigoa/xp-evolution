"""Represent bounded planner strategies as canonical, authority-free graphs."""

import asyncio
from typing import Any, TypedDict

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.langvision_runtime import execute_workflow, validate_workflow
from xp_libs_evolver.planning import plan_goal

_VERBS = {"compare": "Compare sources", "summarize": "Summarize research notes"}
_MAX_WALL_SECONDS = 12
_TRAINING = (
    ("compare sources that include research notes", "Compare sources"),
    ("summarize these research notes", "Summarize research notes"),
)
_HOLDOUT = (
    ("summarize this project memo about sources", "Summarize research notes"),
    ("compare the two release logs", "Compare sources"),
)


class StrategyTrial(TypedDict):
    name: str
    digest: str
    workflow: dict[str, object]
    score: int
    runs: list[dict[str, object]]


def read_meta_task(task: object) -> str:
    if (
        not isinstance(task, dict)
        or set(task) != {"schema_version", "goal"}
        or task["schema_version"] != "evolutions.meta-task.v1"
        or not isinstance(task["goal"], str)
        or not 1 <= len(task["goal"]) <= 512
    ):
        raise GraphContractError("META_TASK_INVALID", "Expected a bounded planner goal")
    words = task["goal"].casefold().split()
    if len(words) < 2 or words[0] not in _VERBS:
        raise GraphContractError(
            "META_TASK_UNSUPPORTED", "Use a supported comparison or summary goal"
        )
    canonical_digest(task)
    return " ".join(words)


def meta_workflow(verified: bool) -> dict[str, object]:
    roles = ["decompose", "route"]
    if verified:
        roles.append("verify-intent")
    nodes = [
        {"id": role, "type": "action", "skill": role, "exits": {"complete": next_node}}
        for role, next_node in zip(roles, [*roles[1:], "done"], strict=True)
    ]
    return validate_workflow(
        {
            "schema_version": "langvision/v1",
            "kind": "Workflow",
            "id": "meta-planner",
            "name": "Planner strategy",
            "entry": "decompose",
            "master": {"skill": "decompose", "prompt": "Select a reviewed goal template."},
            "resources": {"skills": roles},
            "nodes": [*nodes, {"id": "done", "type": "end"}],
        }
    )


async def _decompose(context: object, state: dict[str, Any], invoke: object) -> dict[str, object]:
    words = state["input"]["goal"].split()
    return {
        "exit": "complete",
        "state_updates": {"verb": words[0], "mentions_notes": "notes" in words},
    }


async def _route(context: object, state: dict[str, Any], invoke: object) -> dict[str, object]:
    intent = "summarize" if state["data"]["mentions_notes"] else "compare"
    return {"exit": "complete", "output": {"template": _VERBS[intent]}}


async def _verify_intent(
    context: object, state: dict[str, Any], invoke: object
) -> dict[str, object]:
    return {"exit": "complete", "output": {"template": _VERBS[state["data"]["verb"]]}}


async def compare_strategies(task: object, *, execute: bool = False) -> dict[str, object]:
    goal = read_meta_task(task)
    strategies = []
    for label, verified in (("baseline", False), ("verified", True)):
        workflow = meta_workflow(verified)
        strategy = {"name": label, "digest": canonical_digest(workflow), "workflow": workflow}
        if execute:
            strategy["trace"] = await run_strategy(workflow, goal)
        strategies.append(strategy)
    return {
        "schema_version": "evolutions.meta-proposal.v1",
        "goal": goal,
        "strategies": strategies,
        "mode": "langvision" if execute else "preview",
        "authority": {"models": 0, "tools": 0},
    }


async def run_strategy(workflow: dict[str, object], goal: str) -> dict[str, object]:
    return await execute_workflow(
        workflow,
        {"goal": goal},
        {
            "decompose": _decompose,
            "route": _route,
            "verify-intent": _verify_intent,
        },
        timeout=2,
    )


async def grade_strategy(verified: bool, fixtures: tuple[tuple[str, str], ...]) -> StrategyTrial:
    workflow = meta_workflow(verified)
    resources = workflow.get("resources")
    if not isinstance(resources, dict) or any(
        resources.get(k) for k in ("permissions", "mcps", "approvals")
    ):
        raise GraphContractError(
            "META_AUTHORITY_DENIED", "Planner strategies cannot request authority"
        )
    runs = []
    for goal, expected in fixtures:
        result = await run_strategy(workflow, goal)
        if (
            result["engine"] != "langvision"
            or result["model_calls"] != 0
            or result["tool_calls"] != 0
        ):
            raise GraphContractError(
                "META_AUTHORITY_DENIED", "Planner violated fixed execution limits"
            )
        runs.append(
            {
                "run_id": result["run_id"],
                "workflow_digest": result["workflow_digest"],
                "visited_nodes": result["visited_nodes"],
                "passed": result["status"] == "completed"
                and result["output"] == {"template": expected},
            }
        )
    return {
        "name": "verified" if verified else "baseline",
        "workflow": workflow,
        "digest": canonical_digest(workflow),
        "score": sum(run["passed"] is True for run in runs),
        "runs": runs,
    }


async def evaluate_meta(max_iterations: int) -> dict[str, object]:
    if type(max_iterations) is not int or not 1 <= max_iterations <= 2:
        raise GraphContractError("META_BUDGET_DENIED", "Meta-search permits one to two iterations")
    try:
        async with asyncio.timeout(_MAX_WALL_SECONDS):
            trials = [
                await grade_strategy(index == 1, _TRAINING) for index in range(max_iterations)
            ]
    except TimeoutError as exc:
        raise GraphContractError("META_TIMEOUT", "Meta-search exceeded its time budget") from exc
    result = {
        "engine": "langvision",
        "schema_version": "evolutions.meta-search.v1",
        "trials": trials,
        "winner": max(trials, key=lambda trial: trial["score"])["name"],
        "budget": {"iterations": max_iterations, "seconds": _MAX_WALL_SECONDS, "model_calls": 0},
        "evaluator_digest": canonical_digest(
            {"rubric": "exact-reviewed-template-v1", "cases": _TRAINING}
        ),
    }
    return {**result, "report_digest": canonical_digest(result)}


async def meta_demo() -> dict[str, object]:
    search = await evaluate_meta(2)
    try:
        async with asyncio.timeout(_MAX_WALL_SECONDS):
            baseline = await grade_strategy(False, _HOLDOUT)
            candidate = await grade_strategy(True, _HOLDOUT)
            improved = search["winner"] == "verified" and candidate["score"] > baseline["score"]
            selected = candidate if improved else baseline
            run = await run_strategy(selected["workflow"], "compare the research notes and sources")
    except TimeoutError as exc:
        raise GraphContractError("META_TIMEOUT", "Meta showcase exceeded its time budget") from exc
    output = run["output"]
    if not isinstance(output, dict) or output.get("template") not in _VERBS.values():
        raise GraphContractError("META_AUTHORITY_DENIED", "Strategy returned an unknown template")
    task = plan_goal(output["template"])
    report = {
        "fixture": "meta-evolution-v1",
        "engine": "langvision",
        "search": search,
        "holdout_digest": canonical_digest({"cases": _HOLDOUT}),
        "ablation": {"without_verifier": baseline, "with_verifier": candidate},
        "selected_strategy": selected["name"],
        "selected_digest": selected["digest"],
        "verdict": "eligible" if improved else "retained_baseline",
        "run": run,
        "task_plan": task,
    }
    return {**report, "report_digest": canonical_digest(report)}
