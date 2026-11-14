"""Offline fixture and explicit loopback OpenAI-compatible model discovery."""

import json
from dataclasses import dataclass
from http.client import HTTPConnection, HTTPException
from typing import Literal, TypedDict
from urllib.parse import urlsplit

from xp_libs_evolver.graph import GraphContractError

_MAX_RESPONSE = 65_536
_SOCKET_TIMEOUT = 2.0


class ModelListing(TypedDict):
    provider: Literal["fixture", "local"]
    models: list[str]


@dataclass(frozen=True)
class ModelProfile:
    name: Literal["fixture", "local"] = "fixture"
    url: str | None = None
    model_id: str | None = None
    max_output_tokens: int = 128

    def validate(self) -> None:
        if self.name not in ("fixture", "local"):
            raise GraphContractError(
                "MODEL_PROFILE_INVALID", "Use a fixture or local model profile"
            )
        if type(self.max_output_tokens) is not int or not 1 <= self.max_output_tokens <= 256:
            raise GraphContractError("MODEL_BUDGET_DENIED", "Set output tokens between 1 and 256")
        if self.name == "fixture" and (self.url is not None or self.model_id is not None):
            raise GraphContractError(
                "MODEL_PROFILE_INVALID", "Select local to use a model endpoint"
            )
        if self.name == "local":
            if self.url is None or self.model_id is None or not 1 <= len(self.model_id) <= 256:
                raise GraphContractError("MODEL_PROFILE_INVALID", "Supply local URL and model ID")
            _loopback_endpoint(self.url)


class ModelReply(TypedDict):
    text: str
    prompt_tokens: int
    completion_tokens: int


def _loopback_endpoint(url: str) -> tuple[str, int]:
    try:
        if any(ch.isspace() or ord(ch) < 32 for ch in url) or "?" in url or "#" in url:
            raise ValueError("Unexpected URL component")
        parsed = urlsplit(url)
        host, port = parsed.hostname, parsed.port
        if (
            parsed.scheme != "http"
            or host not in ("127.0.0.1", "::1")
            or port is None
            or port == 0
            or parsed.username is not None
            or parsed.path not in ("/v1", "/v1/")
        ):
            raise ValueError("Unexpected endpoint")
    except ValueError as exc:
        raise GraphContractError(
            "MODEL_ENDPOINT_DENIED", "Use a numeric loopback HTTP endpoint with a port and /v1"
        ) from exc
    return host, port




# Ollama-specific constants
_OLLAMA_PORT = 11434
_OLLAMA_PATH = "/v1"


def _ollama_tags_endpoint() -> str:
    """Return the standard Ollama tags endpoint URL."""
    return "http://127.0.0.1:" + str(_OLLAMA_PORT) + "/api/tags"


def probe_ollama_models() -> ModelListing:
    """Discover models installed in local Ollama server."""
    import httpx
    url = _ollama_tags_endpoint()
    try:
        with httpx.Client(timeout=httpx.Timeout(5.0), follow_redirects=False) as client:
            response = client.get(url)
            if response.status_code != 200:
                raise GraphContractError(
                    "MODEL_ENDPOINT_ERROR", f"Local HTTP {response.status_code}"
                )
            raw = response.content
    except (OSError, httpx.HTTPError) as exc:
        raise GraphContractError(
            "MODEL_ENDPOINT_UNAVAILABLE", "Ollama local request failed"
        ) from exc
    if len(raw) > _MAX_RESPONSE:
        raise GraphContractError("MODEL_RESPONSE_INVALID", "Model response exceeds 64 KiB")
    try:
        payload = json.loads(raw)
    except (ValueError, RecursionError) as exc:
        raise GraphContractError("MODEL_RESPONSE_INVALID", "Invalid model response JSON") from exc
    models = []
    if isinstance(payload, dict) and "models" in payload:
        for row in payload["models"]:
            identifier = row.get("name") if isinstance(row, dict) else row
            if isinstance(identifier, str) and 1 <= len(identifier) <= 256:
                models.append(identifier)
    if not models:
        raise GraphContractError("MODEL_RESPONSE_INVALID", "No model IDs found in response")
    return {"provider": "local", "models": sorted(set(models))}


def _ollama_model_id(value: str) -> str:
    """Validate and normalize an Ollama model ID."""
    if not value or len(value) > 256:
        raise GraphContractError("MODEL_PROFILE_INVALID", "Model ID must be 1-256 characters")
    if any(ch.isspace() or ord(ch) < 32 for ch in value):
        raise GraphContractError("MODEL_PROFILE_INVALID", "Model ID contains invalid characters")
    # Normalize: if no tag specified, append :latest
    if ":" not in value:
        return value + ":latest"
    return value

def _model_ids(value: object) -> list[str]:
    rows = value.get("data") if isinstance(value, dict) else None
    if not isinstance(rows, list) or len(rows) > 100:
        raise GraphContractError("MODEL_RESPONSE_INVALID", "Expected a bounded model list")
    models = []
    for row in rows:
        identifier = row.get("id") if isinstance(row, dict) else None
        if not isinstance(identifier, str) or not 1 <= len(identifier) <= 256:
            raise GraphContractError("MODEL_RESPONSE_INVALID", "Invalid model ID")
        models.append(identifier)
    return sorted(set(models))


def probe_models(url: str | None = None) -> ModelListing:
    if url is None:
        return {"provider": "fixture", "models": ["fixture-v1"]}
    host, port = _loopback_endpoint(url)
    connection = HTTPConnection(host, port, timeout=_SOCKET_TIMEOUT)
    try:
        connection.request("GET", "/v1/models", headers={"Accept": "application/json"})
        with connection.getresponse() as response:
            if response.status != 200:
                raise GraphContractError("MODEL_ENDPOINT_ERROR", f"Local HTTP {response.status}")
            raw = response.read(_MAX_RESPONSE + 1)
    except (OSError, HTTPException) as exc:
        raise GraphContractError(
            "MODEL_ENDPOINT_UNAVAILABLE", "Local model request failed"
        ) from exc
    finally:
        connection.close()
    if len(raw) > _MAX_RESPONSE:
        raise GraphContractError("MODEL_RESPONSE_INVALID", "Model response exceeds 64 KiB")
    try:
        payload = json.loads(raw)
    except (ValueError, RecursionError) as exc:
        raise GraphContractError("MODEL_RESPONSE_INVALID", "Invalid model response JSON") from exc
    return {"provider": "local", "models": _model_ids(payload)}


async def summarize_locally(profile: ModelProfile, notes: str) -> ModelReply:
    profile.validate()
    if profile.name != "local" or profile.url is None or profile.model_id is None:
        raise GraphContractError("MODEL_PROFILE_INVALID", "Select a configured local model")
    if len(notes.encode("utf-8")) > 4096:
        raise GraphContractError("MODEL_BUDGET_DENIED", "Local model input exceeds 4 KiB")
    try:
        import httpx
    except ImportError as exc:
        raise GraphContractError(
            "MODEL_UNAVAILABLE", "Install the LangVision runtime extra"
        ) from exc

    host, port = _loopback_endpoint(profile.url)
    authority = f"[{host}]:{port}" if ":" in host else f"{host}:{port}"
    request = {
        "model": profile.model_id,
        "messages": [
            {"role": "system", "content": "Summarize the supplied notes as plain text."},
            {"role": "user", "content": notes},
        ],
        "max_tokens": profile.max_output_tokens,
        "temperature": 0,
        "stream": False,
    }
    raw = bytearray()
    try:
        async with (
            httpx.AsyncClient(
                timeout=httpx.Timeout(8.0, connect=_SOCKET_TIMEOUT),
                trust_env=False,
                follow_redirects=False,
            ) as client,
            client.stream(
                "POST",
                f"http://{authority}/v1/chat/completions",
                json=request,
                headers={"Accept-Encoding": "identity"},
            ) as response,
        ):
            if response.status_code != 200:
                raise GraphContractError(
                    "MODEL_ENDPOINT_ERROR", f"Local HTTP {response.status_code}"
                )
            if response.headers.get("content-encoding", "identity") != "identity":
                raise GraphContractError("MODEL_RESPONSE_INVALID", "Use an uncompressed response")
            async for chunk in response.aiter_raw(chunk_size=4096):
                if len(raw) + len(chunk) > _MAX_RESPONSE:
                    raise GraphContractError("MODEL_RESPONSE_INVALID", "Response exceeds 64 KiB")
                raw.extend(chunk)
    except httpx.HTTPError as exc:
        raise GraphContractError(
            "MODEL_ENDPOINT_UNAVAILABLE", "Local model request failed"
        ) from exc
    return _parse_reply(raw, profile.max_output_tokens)


def _parse_reply(raw: bytearray, max_tokens: int) -> ModelReply:
    try:
        payload = json.loads(raw)
        message = payload["choices"][0]["message"]
        text = message["content"]
        prompt_tokens = payload["usage"]["prompt_tokens"]
        completion_tokens = payload["usage"]["completion_tokens"]
        if (
            not isinstance(text, str)
            or not text.strip()
            or len(text.encode("utf-8")) > 4096
            or message.get("tool_calls")
            or message.get("function_call")
            or type(prompt_tokens) is not int
            or prompt_tokens < 0
            or type(completion_tokens) is not int
            or completion_tokens < 0
        ):
            raise ValueError("Invalid reply")
    except (KeyError, IndexError, TypeError, ValueError, RecursionError) as exc:
        raise GraphContractError(
            "MODEL_RESPONSE_INVALID", "Expected bounded text and token usage"
        ) from exc
    if completion_tokens > max_tokens:
        raise GraphContractError("MODEL_BUDGET_DENIED", "Model exceeded its output token budget")
    return {"text": text, "prompt_tokens": prompt_tokens, "completion_tokens": completion_tokens}
