"""Bounded loopback model adapter for editable LangVision workflows."""

import json
from typing import Any

from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.model_provider import _loopback_endpoint


class WorkbenchModel:
    def __init__(self, endpoint: str, model: str) -> None:
        host, port = _loopback_endpoint(endpoint)
        authority = f"[{host}]:{port}" if ":" in host else f"{host}:{port}"
        self.url = f"http://{authority}/v1/chat/completions"
        self.model = model

    async def turn(self, node: str, messages: list[Any], tools: list[dict[str, Any]]) -> Any:
        from xp_libs_langvision.runtime.engine import NodeOutcome

        roles = {"human": "user", "ai": "assistant", "system": "system", "tool": "tool"}
        wire: list[dict[str, Any]] = []
        for message in messages:
            item = {"role": roles[message.type], "content": message.content}
            if message.type == "tool":
                item["tool_call_id"] = message.tool_call_id
            if message.type == "ai" and message.tool_calls:
                item["tool_calls"] = [
                    {
                        "id": call["id"],
                        "type": "function",
                        "function": {"name": call["name"], "arguments": json.dumps(call["args"])},
                    }
                    for call in message.tool_calls
                ]
            wire.append(item)
        request: dict[str, Any] = {
            "model": self.model,
            "messages": wire,
            "temperature": 0,
            "max_tokens": 768,
            "stream": False,
            "reasoning_effort": "none",
        }
        if tools:
            request["tools"] = tools
        allowed = {tool["function"]["name"] for tool in tools}
        reply = await self._request(request, allowed)
        if reply.tool_calls:
            return reply
        text = reply.content.strip().replace("\r\n", "\n")
        if text.startswith("```json\n") and text.endswith("\n```"):
            text = text[8:-4]
        try:
            outcome = NodeOutcome.model_validate_json(text)
        except (ValueError, RecursionError):
            # Request a structured final answer once, with tool execution disabled on retry.
            request.pop("tools", None)
            request["response_format"] = {"type": "json_object"}
            wire.append(
                {
                    "role": "user",
                    "content": (
                        'Respond with one JSON object containing "exit" and "output". '
                        "Use an allowed exit and available evidence. Omit surrounding prose."
                    ),
                }
            )
            return await self._request(request, set())
        reply.content = outcome.model_dump_json()
        return reply

    async def _request(self, request: dict[str, Any], allowed: set[str]) -> Any:
        import httpx
        from langchain_core.messages import AIMessage

        if len(json.dumps(request).encode()) > 65_536:
            raise GraphContractError("MODEL_BUDGET_DENIED", "Model input exceeds 64 KiB")
        data = bytearray()
        async with (
            httpx.AsyncClient(
                timeout=httpx.Timeout(75, connect=3), trust_env=False, follow_redirects=False
            ) as client,
            client.stream(
                "POST", self.url, json=request, headers={"Accept-Encoding": "identity"}
            ) as response,
        ):
            response.raise_for_status()
            if response.headers.get("content-encoding", "identity") != "identity":
                raise ValueError("Unexpected compression")
            async for chunk in response.aiter_raw(chunk_size=4096):
                data.extend(chunk)
                if len(data) > 65_536:
                    raise ValueError("Oversized model response")
        reply = json.loads(data)["choices"][0]["message"]
        calls = reply.get("tool_calls") or []
        content = reply.get("content") or ""
        if not isinstance(content, str) or len(content.encode()) > 8192 or len(calls) > 4:
            raise ValueError("Invalid model response")
        parsed = []
        identities = set()
        for call in calls:
            identifier, function = call["id"], call["function"]
            args = json.loads(function["arguments"])
            if (
                not isinstance(identifier, str)
                or not 1 <= len(identifier) <= 128
                or identifier in identities
                or function["name"] not in allowed
                or not isinstance(args, dict)
            ):
                raise ValueError("Invalid tool request")
            identities.add(identifier)
            parsed.append({"id": identifier, "name": function["name"], "args": args})
        return AIMessage(content=content, tool_calls=parsed)
