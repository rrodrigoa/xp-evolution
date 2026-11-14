import asyncio
import json

import pytest

from xp_libs_evolver.workbench_model import WorkbenchModel


@pytest.mark.parametrize("fault", [None, "other-tool", "duplicate", "redirect", "oversize"])
def test_model_transport_enforces_request_and_reply_scope(monkeypatch, fault):
    httpx = pytest.importorskip("httpx")
    pytest.importorskip("langchain_core")
    pytest.importorskip("xp_libs_langvision")
    from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage

    alias = "mock__lookup"
    arguments = {"incident": "ALPHA"}
    calls = [
        {
            "id": "request-2",
            "function": {
                "name": "host-exec" if fault == "other-tool" else alias,
                "arguments": json.dumps(arguments),
            },
        }
    ]
    if fault == "duplicate":
        calls *= 2

    class Reply(httpx.AsyncByteStream):
        async def __aiter__(self):
            if fault == "oversize":
                yield b"x" * 65_537
            else:
                yield json.dumps({"choices": [{"message": {"tool_calls": calls}}]}).encode()

    def handle(request):
        assert request.url.path == "/v1/chat/completions"
        assert request.headers["Accept-Encoding"] == "identity"
        assert "Authorization" not in request.headers
        body = json.loads(request.content)
        assert body["max_tokens"] == 768
        assert [message["role"] for message in body["messages"]] == [
            "system",
            "user",
            "assistant",
            "tool",
        ]
        assert body["messages"][-1]["tool_call_id"] == "request-1"
        assert body["messages"][-2]["tool_calls"][0]["function"]["name"] == alias
        if fault == "redirect":
            return httpx.Response(307, headers={"Location": "http://example.invalid/path"})
        return httpx.Response(200, stream=Reply())

    real_client = httpx.AsyncClient

    def client(**kwargs):
        assert kwargs["trust_env"] is False
        assert kwargs["follow_redirects"] is False
        return real_client(transport=httpx.MockTransport(handle), **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", client)
    conversation = [
        SystemMessage("fixture"),
        HumanMessage("request"),
        AIMessage(
            content="",
            tool_calls=[{"id": "request-1", "name": alias, "args": arguments}],
        ),
        ToolMessage("record", tool_call_id="request-1"),
    ]
    model = WorkbenchModel("http://127.0.0.1:4321/v1", "fixture")

    async def run():
        return await model.turn("fixture", conversation, [{"function": {"name": alias}}])

    if fault is None:
        assert asyncio.run(run()).tool_calls[0]["args"] == arguments
    else:
        expected = httpx.HTTPStatusError if fault == "redirect" else ValueError
        with pytest.raises(expected):
            asyncio.run(run())


def test_non_json_final_reply_retries_once_with_tools_disabled(monkeypatch):
    pytest.importorskip("xp_libs_langvision")
    from langchain_core.messages import AIMessage, HumanMessage

    requests = []

    async def request(self, data, allowed):
        requests.append((json.loads(json.dumps(data)), allowed))
        if len(requests) == 1:
            return AIMessage(content="The answer is 130.")
        return AIMessage(content='{"exit":"complete","output":130}')

    monkeypatch.setattr(WorkbenchModel, "_request", request)
    model = WorkbenchModel("http://127.0.0.1:4321/v1", "fixture")
    reply = asyncio.run(
        model.turn(
            "verify",
            [HumanMessage("What is the combined impact?")],
            [{"function": {"name": "mock__lookup"}}],
        )
    )
    assert json.loads(reply.content)["output"] == 130
    assert requests[0][1] == {"mock__lookup"}
    assert requests[1][1] == set()
    assert requests[1][0]["response_format"] == {"type": "json_object"}
    assert "tools" not in requests[1][0]
    assert len(requests) == 2
