import asyncio
import json
import re
from copy import deepcopy
from pathlib import Path

import pytest

from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.workbench import dispatch_workbench
from xp_libs_evolver.workbench_agent import MOCK_TOOLS, compile_graph, mock_provider, starter_graph


def test_projects_agents_and_mcp_settings(tmp_path):
    pytest.importorskip("xp_libs_langvision")

    def call(method, **params):
        return dispatch_workbench(method, params, tmp_path)

    first = call("workspace_create", name="Incidents")["id"]
    second = call("workspace_create", name="Experiments")["id"]
    chat = call("chat_create", project=first, name="Triage")["id"]
    assert call("workspace_open", project=second)["chats"] == []
    assert call("chat_open", project=first, chat=chat, before=None)["turns"] == []
    with pytest.raises(GraphContractError) as exc:
        call("chat_open", project=second, chat=chat, before=None)
    assert exc.value.code == "WORKBENCH_NOT_FOUND"

    listed = call("workspace_open", project=first)
    assert listed["mcp"]["enabled"] == []
    with pytest.raises(GraphContractError) as exc:
        call(
            "workspace_settings",
            project=first,
            endpoint="",
            model="",
            label="Unsafe",
            tools=["exec"],
        )
    assert exc.value.code == "WORKBENCH_INVALID"
    call(
        "workspace_settings",
        project=first,
        endpoint="",
        model="",
        label="Records",
        tools=["lookup"],
    )
    assert call("workspace_open", project=first)["mcp"]["enabled"] == ["lookup"]
    assert call("workspace_open", project=second)["mcp"]["enabled"] == []

    agent = listed["agents"][0]["id"]
    graph = call("agent_get", project=first, agent=agent)["graph"]
    graph["nodes"][0]["prompt"] = "Investigate the request with evidence."
    call("agent_save", project=first, agent=agent, revision=1, name="Triage agent", graph=graph)
    assert call("agent_get", project=first, agent=agent)["revision"] == 2
    with pytest.raises(GraphContractError) as exc:
        call("agent_save", project=first, agent=agent, revision=1, name="Stale", graph=graph)
    assert exc.value.code == "AGENT_REVISION_CONFLICT"
    graph["nodes"][0]["permissions"] = ["host.exec"]
    with pytest.raises(GraphContractError) as exc:
        call("agent_save", project=first, agent=agent, revision=2, name="Unsafe", graph=graph)
    assert exc.value.code == "AGENT_GRAPH_INVALID"


def test_real_mock_mcp_and_node_scope():
    pytest.importorskip("mcp")
    pytest.importorskip("xp_libs_langvision")
    from xp_libs_langvision.runtime.contracts import ExecutionPrincipal, InvocationContext

    graph = starter_graph()
    compiled = compile_graph(graph, {"lookup"})
    assert compiled["nodes"][0]["mcps"] == []
    assert compiled["nodes"][1]["mcps"] == ["mock"]
    broken = deepcopy(graph)
    broken["nodes"][0]["exits"]["direct"] = "missing"
    with pytest.raises(GraphContractError) as exc:
        compile_graph(broken, set())
    assert exc.value.code == "LANGVISION_WORKFLOW_INVALID"

    async def check():
        context = InvocationContext(
            "thread", "digest", "investigate", ExecutionPrincipal("user", "tenant"), "run"
        )
        tools = await mock_provider({"lookup"})(context)
        assert [tool.descriptor.name for tool in tools] == ["lookup"]
        assert await tools[0].invoke({"incident": "ALPHA"}, context) == {
            "incident": "ALPHA",
            "region": "east",
            "impact": 60,
            "cost": 4,
        }

    asyncio.run(check())


def test_chat_history_pages_and_rejected_model_tool(tmp_path, monkeypatch):
    pytest.importorskip("xp_libs_langvision")
    from langchain_core.messages import AIMessage

    from xp_libs_evolver.workbench_model import WorkbenchModel

    model_inputs = []

    async def turn(self, node, messages, tools):
        assert node == "plan"
        assert tools == []
        request = json.loads(messages[1].content)["input"]
        if request["message"] == "call disabled tool":
            return AIMessage(
                content="",
                tool_calls=[{"id": "unauthorized", "name": "mock__lookup", "args": {}}],
            )
        model_inputs.append(request)
        return AIMessage(content=json.dumps({"exit": "direct", "output": request["message"]}))

    monkeypatch.setattr(WorkbenchModel, "turn", turn)

    def call(method, **params):
        return dispatch_workbench(method, params, tmp_path)

    project = call("workspace_create", name="Offline checks")["id"]
    with pytest.raises(GraphContractError) as exc:
        call(
            "workspace_settings",
            project=project,
            endpoint="http://example.invalid:4321/v1",
            model="test-model",
            label="Records",
            tools=[],
        )
    assert exc.value.code == "MODEL_ENDPOINT_DENIED"
    call(
        "workspace_settings",
        project=project,
        endpoint="http://127.0.0.1:4321/v1",
        model="test-model",
        label="Records",
        tools=[],
    )
    agent = call("workspace_open", project=project)["agents"][0]["id"]
    chat = call("chat_create", project=project, name="History")["id"]
    other = call("chat_create", project=project, name="Empty")["id"]
    for prompt in ("one", "two", "three", "four"):
        result = call("chat_send", project=project, chat=chat, agent=agent, prompt=prompt)
        assert result["receipt"]["visited_nodes"] == ["plan", "done"]
        assert result["receipt"]["tool_calls"] == 0
    assert [turn["assistant"] for turn in model_inputs[-1]["history"]] == ["one", "two", "three"]
    with pytest.raises(GraphContractError) as exc:
        call("chat_send", project=project, chat=chat, agent=agent, prompt="call disabled tool")
    assert exc.value.code == "LV_MODEL_TOOL_UNAUTHORIZED"
    page = call("chat_open", project=project, chat=chat, before=None)
    assert [turn["prompt"] for turn in page["turns"]] == ["two", "three", "four"]
    older = call("chat_open", project=project, chat=chat, before=page["before"])
    assert [turn["prompt"] for turn in older["turns"]] == ["one"]
    assert call("chat_open", project=project, chat=other, before=None)["turns"] == []


def test_live_workbench_agent(pytestconfig, tmp_path):
    endpoint, model = pytestconfig.getoption("--model-url"), pytestconfig.getoption("--model-id")
    if not endpoint or not model:
        pytest.skip("Supply --model-url and --model-id to run the live workbench scenario")
    pytest.importorskip("mcp")
    pytest.importorskip("xp_libs_langvision")

    def call(method, **params):
        return dispatch_workbench(method, params, tmp_path)

    project = call("workspace_create", name="Live incident review")["id"]
    call(
        "workspace_settings",
        project=project,
        endpoint=endpoint,
        model=model,
        label="Mock Incident Desk",
        tools=list(MOCK_TOOLS),
    )
    agent = call("workspace_open", project=project)["agents"][0]["id"]
    example = Path(__file__).resolve().parents[1] / "examples/desktop/capacity-triage.agent.json"
    graph = json.loads(example.read_text(encoding="utf-8"))
    call(
        "agent_save", project=project, agent=agent, revision=1, name="Capacity triage", graph=graph
    )
    chat = call("chat_create", project=project, name="Triage evidence")["id"]
    try:
        turn = call(
            "chat_send",
            project=project,
            chat=chat,
            agent=agent,
            prompt="For ALPHA, BETA and GAMMA, maximize combined impact within each region's own "
            "capacity budget. Use evidence. Report both selected incident IDs, combined impact, "
            "and unused east capacity.",
        )
    except GraphContractError as exc:
        pytest.fail(f"Live capacity-triage run failed with {exc.code}")
    assert turn["receipt"]["visited_nodes"] == ["plan", "investigate", "verify", "repair", "done"]
    assert turn["receipt"]["tool_calls"] >= 5
    assert turn["receipt"]["model_calls"] >= 6
    assert json.loads(turn["answer"]) == {
        "east_choice": "BETA",
        "west_choice": "GAMMA",
        "impact": 130,
        "unused_east": 0,
    }
    assert call("chat_open", project=project, chat=chat, before=None)["turns"][0] == turn

    reader = call(
        "agent_save",
        project=project,
        agent=None,
        revision=None,
        name="History reader",
        graph={
            "entry": "read",
            "nodes": [
                {
                    "id": "read",
                    "prompt": "Report the impact value from the most recent assistant "
                    "message in chat history.",
                    "tools": False,
                    "exits": {"complete": "done"},
                },
                {"id": "done", "exits": {}},
            ],
        },
    )["id"]
    followup = call(
        "chat_send",
        project=project,
        chat=chat,
        agent=reader,
        prompt="What combined impact did the previous answer report?",
    )
    assert re.findall(r"\b\d+\b", followup["answer"]) == ["130"]
    assert followup["receipt"]["visited_nodes"] == ["read", "done"]
    assert followup["receipt"]["tool_calls"] == 0
