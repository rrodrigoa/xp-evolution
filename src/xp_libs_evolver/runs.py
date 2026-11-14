"""Run bounded goals through LangVision using only reviewed local handlers."""

from typing import Any

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.langvision_runtime import EventSink, execute_workflow
from xp_libs_evolver.model_provider import ModelProfile, ModelReply, summarize_locally
from xp_libs_evolver.planning import (
    MAX_INPUT_CHARS,
    REVIEWED_WORKFLOW_DIGESTS,
    goal_template,
    normalized_comparison_workflow,
    plan_goal,
)

_FIXTURE_PROFILE = ModelProfile()


async def _summarize_notes(
    context: object, state: dict[str, Any], invoke: object
) -> dict[str, object]:
    lines = [line.strip() for line in state["input"]["notes"].splitlines() if line.strip()]
    return {"exit": "complete", "output": {"summary": "\n".join(lines[:2])}}


async def _compare_sources(
    context: object, state: dict[str, Any], invoke: object
) -> dict[str, object]:
    inputs = state["input"]
    common = sorted(set(inputs["first"].split()) & set(inputs["second"].split()))
    return {"exit": "complete", "output": {"comparison": " ".join(common)}}


async def _verify_comparison(
    context: object, state: dict[str, Any], invoke: object
) -> dict[str, object]:
    expected = await _compare_sources(context, state, invoke)
    if state["output"] != expected["output"]:
        raise ValueError("Comparison failed verification")
    return expected


async def _normalize_sources(
    context: object, state: dict[str, Any], invoke: object
) -> dict[str, object]:
    return {
        "exit": "complete",
        "state_updates": {key: value.casefold() for key, value in state["input"].items()},
    }


async def _compare_normalized(
    context: object, state: dict[str, Any], invoke: object
) -> dict[str, object]:
    return await _compare_sources(context, {"input": state["data"]}, invoke)


async def run_goal(
    request: object,
    *,
    timeout: float = 10,
    event_sink: EventSink | None = None,
    profile: ModelProfile = _FIXTURE_PROFILE,
    include_plan: bool = False,
    normalize_comparison: bool = False,
    reviewed_workflow: dict[str, object] | None = None,
) -> dict[str, object]:
    if (
        not isinstance(request, dict)
        or set(request) - {"schema_version", "goal", "inputs", "adapt"}
        or request.get("schema_version") != "evolutions.goal.v1"
        or not isinstance(request.get("goal"), str)
        or not isinstance(request.get("inputs"), dict)
        or not isinstance(request.get("adapt", False), bool)
    ):
        raise GraphContractError("GOAL_INVALID", "Expected a bounded evolutions.goal.v1 request")
    if not 0 < timeout <= 10:
        raise GraphContractError(
            "RUN_TIMEOUT_INVALID", "Set a run timeout above zero and at most 10s"
        )
    template = goal_template(request["goal"])
    if reviewed_workflow is None:
        plan = plan_goal(template.name, show_mutations=request.get("adapt", False))
        workflow = plan["mutation"]["candidate"] if "mutation" in plan else plan["workflow"]
    else:
        if (
            request.get("adapt")
            or normalize_comparison
            or profile.name != "fixture"
            or canonical_digest(reviewed_workflow) != REVIEWED_WORKFLOW_DIGESTS[template.name]
        ):
            raise GraphContractError(
                "LIBRARY_REUSE_DENIED", "Review pin and fixture profile required"
            )
        plan = None
        workflow = reviewed_workflow
    inputs = request["inputs"]
    if set(inputs) != set(template.input_fields) or any(
        not isinstance(text, str) or not text.strip() or len(text) > MAX_INPUT_CHARS
        for text in inputs.values()
    ):
        raise GraphContractError(
            "GOAL_INPUT_INVALID", "Supply the planned text inputs within bounds"
        )
    canonical_digest(inputs)  # Reject text that cannot be encoded as Unicode JSON.
    profile.validate()
    if profile.name == "local" and template.name != "Summarize research notes":
        raise GraphContractError("MODEL_PROFILE_DENIED", "This goal uses only reviewed local logic")
    skills = {
        "summarize-notes": _summarize_notes,
        "compare-sources": _compare_sources,
        "verify-comparison": _verify_comparison,
    }
    if normalize_comparison:
        if template.name != "Compare sources" or request.get("adapt"):
            raise GraphContractError(
                "EVAL_VARIANT_INVALID", "Normalization requires a base comparison"
            )
        workflow = normalized_comparison_workflow()
        skills.update(
            {"normalize-sources": _normalize_sources, "compare-normalized": _compare_normalized}
        )
    model_reply: ModelReply | None = None
    model_error: GraphContractError | None = None
    model_calls = 0

    async def summarize_with_model(
        context: object,
        state: dict[str, Any],
        invoke: object,
    ) -> dict[str, object]:
        nonlocal model_calls, model_reply, model_error
        try:
            if model_calls >= 1:
                raise GraphContractError(
                    "MODEL_BUDGET_DENIED", "The run allows one local model call"
                )
            model_calls += 1
            model_reply = await summarize_locally(profile, state["input"]["notes"])
        except GraphContractError as exc:
            model_error = exc
            raise
        return {"exit": "complete", "output": {"summary": model_reply["text"]}}

    def emit(run_id: str, event: dict[str, object]) -> None:
        if event_sink is not None:
            event_sink(run_id, {**event, "model_profile": profile.name})

    if profile.name == "local":
        skills["summarize-notes"] = summarize_with_model
    try:
        result = await execute_workflow(workflow, inputs, skills, timeout=timeout, event_sink=emit)
    except GraphContractError as exc:
        if model_error is not None:
            raise model_error from exc
        raise
    events = result["events"]
    if not isinstance(events, list):
        raise GraphContractError("LANGVISION_TRACE_INVALID", "Expected native events")
    result["events"] = [{**event, "model_profile": profile.name} for event in events]
    usage = {"calls": model_calls, "prompt_tokens": 0, "completion_tokens": 0}
    if model_reply is not None:
        usage.update(
            prompt_tokens=model_reply["prompt_tokens"],
            completion_tokens=model_reply["completion_tokens"],
        )
    manifest = {
        "plan_digest": canonical_digest(workflow),
        "model_profile": profile.name,
        "model_usage": usage,
        **result,
        "langvision_model_calls": result["model_calls"],
        "model_calls": model_calls,
    }
    if include_plan and plan is not None:
        manifest["plan"] = plan
    return manifest


async def run_adaptive_demo() -> dict[str, object]:
    request = {
        "schema_version": "evolutions.goal.v1",
        "goal": "Compare sources",
        "inputs": {"first": "coverage reproducibility latency", "second": "latency stability"},
        "adapt": True,
    }
    run = await run_goal(request, include_plan=True)
    return {"fixture": "adaptive-compare-v1", "goal": request, **run}
