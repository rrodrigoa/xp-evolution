"""Acquire the fixture HTML-title capability through an approved isolated run."""

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from xp_libs_evolver.broker import CapabilityBroker, action_digest, validate_sandbox_action
from xp_libs_evolver.docker_sandbox import DockerSandbox, exercise_candidate, invoke_candidate
from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.langvision_runtime import execute_workflow
from xp_libs_evolver.nodes import build_node
from xp_libs_evolver.sandbox import require_verified_executor
from xp_libs_evolver.skills import create_skill

_HANDLER = "extract-html-title"


async def acquire_demo(
    workspace: Path,
    *,
    approval: object = None,
    docker_desktop: bool = False,
) -> dict[str, object]:
    candidate = build_node(
        {
            "schema_version": "evolutions.node-request.v1",
            "node_name": "pilot-page-title",
            "operation": _HANDLER,
        }
    )
    action = validate_sandbox_action(
        {
            "action": f"sandbox.{_HANDLER}",
            "candidate_digest": candidate["source_digest"],
            "inputs": {"html": "<title>Pilot evidence</title><p>Simulated local fixture.</p>"},
        }
    )
    broker = CapabilityBroker(workspace)
    if approval is None:
        return {
            "status": "approval_required",
            "candidate": candidate,
            "approval": broker.request(action, 300),
        }
    if (
        not isinstance(approval, dict)
        or set(approval) != {"request_id", "token"}
        or not isinstance(approval["request_id"], str)
        or not isinstance(approval["token"], str)
    ):
        raise GraphContractError("APPROVAL_REQUIRED", "Provide the local approval receipt")
    identifier, token = approval["request_id"], approval["token"]
    broker.check(identifier, token, action)
    if not docker_desktop:
        require_verified_executor()
    source = candidate["source"]
    if not isinstance(source, str):
        raise GraphContractError("NODE_CANDIDATE_INVALID", "Expected quarantined source")
    workflow: dict[str, object] = {
        "schema_version": "langvision/v1",
        "kind": "Workflow",
        "id": "acquire-title",
        "name": "Acquire HTML title extraction",
        "master": {"skill": _HANDLER, "prompt": "Extract the title from supplied HTML."},
        "resources": {"skills": [_HANDLER]},
        "entry": "extract",
        "nodes": [
            {"id": "extract", "type": "action", "skill": _HANDLER, "exits": {"complete": "done"}},
            {"id": "done", "type": "end"},
        ],
    }

    def consume() -> None:
        broker.consume(identifier, token, action)

    with TemporaryDirectory(prefix="evolutions-acquire-") as config:
        sandbox = DockerSandbox(config)
        isolation = await asyncio.to_thread(sandbox.prove)
        tested = await asyncio.to_thread(exercise_candidate, sandbox, candidate)
        action_error: GraphContractError | None = None

        async def extract(
            context: object, state: dict[str, Any], invoke: object
        ) -> dict[str, object]:
            nonlocal action_error
            if state["input"] != action["inputs"]:
                raise GraphContractError(
                    "APPROVAL_ACTION_MISMATCH", "Runtime inputs differ from approval"
                )
            try:
                pending = asyncio.create_task(
                    asyncio.to_thread(
                        invoke_candidate,
                        sandbox,
                        source,
                        action["inputs"],
                        authorize=consume,
                    )
                )
                try:
                    output = await asyncio.shield(pending)
                except asyncio.CancelledError:
                    await asyncio.gather(pending, return_exceptions=True)
                    raise
            except GraphContractError as exc:
                action_error = exc
                raise
            return {"exit": "complete", "output": output}

        try:
            run = await execute_workflow(
                workflow, action["inputs"], {_HANDLER: extract}, timeout=10
            )
        except GraphContractError as exc:
            if action_error is not None:
                raise action_error from exc
            raise
    skill = create_skill(
        {
            "schema_version": "evolutions.skill-request.v1",
            "skill_name": "pilot-page-title",
            "goal": "Extract HTML title",
            "source_refs": [candidate["source_digest"], candidate["test_manifest_digest"]],
        }
    )
    return {
        **run,
        "fixture": "acquire-html-title-v1",
        "candidate_digest": candidate["source_digest"],
        "approval": {"request_id": identifier, "action_digest": action_digest(action)},
        "isolation": isolation,
        "sandbox_tests": tested,
        "skill": skill,
    }
