"""Run the fixed, authority-free V05 workflow through the optional LangVision SDK."""

import asyncio
from collections.abc import Callable
from importlib.metadata import PackageNotFoundError, version
from typing import Any, Never

from xp_libs_evolver.graph import GraphContractError

_SDK_VERSION = "0.1.0"
_SKILL = "count-characters"
EventSink = Callable[[str, dict[str, object]], None]
Skill = Callable[..., Any]
_TRACE_FIELDS = {"seq", "kind", "node", "via", "to"}


def _require_sdk() -> str:
    try:
        installed = version("xp-libs-langvision")
    except PackageNotFoundError as exc:
        raise GraphContractError(
            "LANGVISION_UNAVAILABLE", "Install the trusted LangVision SDK, then run doctor"
        ) from exc
    if installed != _SDK_VERSION:
        raise GraphContractError("LANGVISION_VERSION_UNSUPPORTED", "Use LangVision 0.1.0")
    return installed


def validate_workflow(document: dict[str, object]) -> dict[str, object]:
    _require_sdk()
    try:
        from pydantic import ValidationError
        from xp_libs_langvision import WorkflowSpec
    except ImportError as exc:
        raise GraphContractError(
            "LANGVISION_UNAVAILABLE", "Install the trusted LangVision SDK"
        ) from exc
    try:
        workflow: dict[str, object] = WorkflowSpec.model_validate(document).model_dump(
            mode="json", exclude_none=True
        )
    except ValidationError as exc:
        raise GraphContractError(
            "LANGVISION_WORKFLOW_INVALID", "Workflow failed SDK validation"
        ) from exc
    return workflow


class _DisabledModel:
    async def turn(self, node: str, messages: object, tools: object) -> Never:
        raise GraphContractError("MODEL_DISABLED", "The fixture permits zero model calls")


async def _count_characters(
    context: object, state: dict[str, dict[str, object]], invoke: object
) -> dict[str, object]:
    text = state["input"]["text"]
    if not isinstance(text, str):
        raise ValueError("Expected text")
    return {"exit": "complete", "output": {"characters": len(text)}}


async def execute_workflow(
    document: dict[str, object],
    inputs: dict[str, str],
    skills: dict[str, Skill],
    *,
    timeout: float,
    event_sink: EventSink | None = None,
) -> dict[str, object]:
    installed = _require_sdk()
    try:
        from langsmith import tracing_context
        from xp_libs_langvision import WorkflowSpec
        from xp_libs_langvision.runtime.contracts import ExecutionPrincipal
        from xp_libs_langvision.runtime.engine import LangVision
        from xp_libs_langvision.runtime.registry import ResourceRegistry
    except ImportError as exc:
        raise GraphContractError(
            "LANGVISION_UNAVAILABLE",
            "Install the trusted LangVision SDK and runtime extra, then run doctor",
        ) from exc

    workflow = WorkflowSpec.model_validate(document)
    registry = ResourceRegistry()
    for name, handler in skills.items():
        registry.register_skill(name, handler)

    def emit(run_id: str, event: dict[str, Any]) -> None:
        if event_sink is not None:
            event_sink(run_id, {key: event[key] for key in event.keys() & _TRACE_FIELDS})

    with tracing_context(enabled=False):
        app = LangVision(
            workflow, registry=registry, model=_DisabledModel(), timeout=timeout, event_sink=emit
        )
        result = await app.ainvoke(
            dict(inputs),
            thread_id=workflow.id,
            principal=ExecutionPrincipal("local-fixture", "evolutions"),
        )
    if result["status"] != "completed":
        code = result.get("error", {}).get("code", "LANGVISION_RUN_FAILED")
        raise GraphContractError(code, "LangVision run failed")
    return {
        "engine": "langvision",
        "sdk_version": installed,
        "events": [
            {key: event[key] for key in event.keys() & _TRACE_FIELDS} for event in result["events"]
        ],
        **{
            key: result[key]
            for key in (
                "status",
                "run_id",
                "workflow_digest",
                "visited_nodes",
                "output",
                "model_calls",
                "tool_calls",
            )
        },
    }


def run_langvision_demo() -> dict[str, object]:
    result = asyncio.run(
        execute_workflow(
            {
                "schema_version": "langvision/v1",
                "kind": "Workflow",
                "id": "evolutions-demo",
                "name": "Character count fixture",
                "master": {"skill": _SKILL, "prompt": "Count characters in the supplied text."},
                "resources": {"skills": [_SKILL]},
                "entry": "count",
                "nodes": [
                    {
                        "id": "count",
                        "type": "action",
                        "skill": _SKILL,
                        "exits": {"complete": "done"},
                    },
                    {"id": "done", "type": "end"},
                ],
            },
            {"text": "LangVision"},
            {_SKILL: _count_characters},
            timeout=10,
        )
    )
    return {"fixture": "character-count-v1", **result}
