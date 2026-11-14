"""Turn explicitly supported local goals into canonical LangVision plans."""

from dataclasses import dataclass
from typing import Literal, NotRequired, TypedDict

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.langvision_runtime import validate_workflow


@dataclass(frozen=True)
class GoalTemplate:
    name: str
    workflow_id: str
    skill: str
    input_fields: tuple[str, ...]
    output_field: Literal["summary", "comparison"]


_TEMPLATES = {
    "summarize research notes": GoalTemplate(
        "Summarize research notes", "summarize-notes", "summarize-notes", ("notes",), "summary"
    ),
    "compare sources": GoalTemplate(
        "Compare sources", "compare-sources", "compare-sources", ("first", "second"), "comparison"
    ),
}
MAX_INPUT_CHARS = 16_384
REVIEWED_WORKFLOW_DIGESTS = {
    "Compare sources": "sha256:6e223faf1f8b4f355fbbaa05422a780eed13406021a63db15302684f3688b717",
    "Summarize research notes": "sha256:"
    "9e33ff9d3736b64c96e0bf80a871ac031e8813c3ac59de8701c10b25e6a7ee46",
}
_VERIFIER = "verify-comparison"


class PlanMutation(TypedDict):
    base_digest: str
    candidate_digest: str
    candidate: dict[str, object]
    operations: list[dict[str, object]]
    diff: NotRequired[str]


class Plan(TypedDict):
    schema_version: str
    goal: str
    input: dict[str, dict[str, str | int]]
    output: dict[str, dict[str, str]]
    limits: dict[str, int]
    workflow_digest: str
    workflow: dict[str, object]
    mutation: NotRequired[PlanMutation]


def _workflow(template: GoalTemplate, *, verify: bool = False) -> dict[str, object]:
    skills = [template.skill]
    nodes: list[dict[str, object]] = [
        {
            "id": "process",
            "type": "action",
            "skill": template.skill,
            "exits": {"complete": _VERIFIER if verify else "done"},
        },
    ]
    if verify:
        skills.append(_VERIFIER)
        nodes.append(
            {"id": _VERIFIER, "type": "action", "skill": _VERIFIER, "exits": {"complete": "done"}}
        )
    nodes.append({"id": "done", "type": "end"})
    return validate_workflow(
        {
            "schema_version": "langvision/v1",
            "kind": "Workflow",
            "id": template.workflow_id,
            "name": template.name,
            "master": {"skill": template.skill, "prompt": template.name},
            "resources": {"skills": skills},
            "entry": "process",
            "nodes": nodes,
        }
    )


def goal_template(goal: str) -> GoalTemplate:
    if not goal.strip() or len(goal) > 512:
        raise GraphContractError("GOAL_INVALID", "Supply a goal of 1 to 512 characters")
    template = _TEMPLATES.get(" ".join(goal.casefold().split()))
    if template is None:
        raise GraphContractError(
            "GOAL_UNSUPPORTED",
            "Supported goals are 'Summarize research notes' and 'Compare sources'",
        )
    return template


def plan_goal(goal: str, *, show_mutations: bool = False) -> Plan:
    template = goal_template(goal)
    if show_mutations and template.workflow_id != "compare-sources":
        raise GraphContractError("MUTATION_UNAVAILABLE", "Compare sources supports adaptation")
    workflow = _workflow(template)
    plan: Plan = {
        "schema_version": "evolutions.plan.v1",
        "goal": template.name,
        "input": {
            name: {"type": "string", "max_length": MAX_INPUT_CHARS}
            for name in template.input_fields
        },
        "output": {template.output_field: {"type": "string"}},
        "limits": {"seconds": 10, "model_calls": 0, "tool_calls": 0},
        "workflow_digest": canonical_digest(workflow),
        "workflow": workflow,
    }
    if show_mutations:
        candidate = _workflow(template, verify=True)
        plan["mutation"] = {
            "base_digest": plan["workflow_digest"],
            "candidate_digest": canonical_digest(candidate),
            "candidate": candidate,
            "operations": [
                {"op": "add_builtin_skill", "skill": _VERIFIER},
                {
                    "op": "add_action",
                    "node": _VERIFIER,
                    "skill": _VERIFIER,
                    "exit": {"complete": "done"},
                },
                {
                    "op": "redirect",
                    "node": "process",
                    "exit": "complete",
                    "from": "done",
                    "to": _VERIFIER,
                },
            ],
        }
    return plan


def normalized_comparison_workflow() -> dict[str, object]:
    """Stage a reviewed alternative that normalizes case before comparing."""
    return validate_workflow(
        {
            "schema_version": "langvision/v1",
            "kind": "Workflow",
            "id": "compare-sources",
            "name": "Compare sources",
            "entry": "normalize",
            "master": {
                "skill": "normalize-sources",
                "prompt": "Normalize source case before comparison.",
            },
            "resources": {"skills": ["normalize-sources", "compare-normalized"]},
            "nodes": [
                {
                    "id": "normalize",
                    "type": "action",
                    "skill": "normalize-sources",
                    "exits": {"complete": "process"},
                },
                {
                    "id": "process",
                    "type": "action",
                    "skill": "compare-normalized",
                    "exits": {"complete": "done"},
                },
                {"id": "done", "type": "end"},
            ],
        }
    )
