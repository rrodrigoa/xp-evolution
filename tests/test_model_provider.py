import asyncio
import json
from unittest.mock import MagicMock

import pytest

from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.model_provider import ModelProfile, probe_models, summarize_locally


@pytest.fixture
def http(monkeypatch):
    factory = MagicMock()
    monkeypatch.setattr("xp_libs_evolver.model_provider.HTTPConnection", factory)
    return factory


def test_default_model_probe_stays_offline(http):
    assert probe_models() == {"provider": "fixture", "models": ["fixture-v1"]}
    http.assert_not_called()


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:39871/v1",
        "https://127.0.0.1:39871/v1",
        "http://127.0.0.1.evil.example:39871/v1",
        "http://user@127.0.0.1:39871/v1",
        "http://127.0.0.1:0/v1",
        "http://127.0.0.1/v1",
        "http://127.0.0.1:99999/v1",
        "http://127.0.0.1:39871/v1/../other",
        "http://127.0.0.1:39871/v1?redirect=yes",
        "http://127.0.0.1:39871/v1#fragment",
        " http://127.0.0.1:39871/v1",
    ],
)
def test_model_probe_denies_unapproved_urls_before_connect(http, url):
    with pytest.raises(GraphContractError) as caught:
        probe_models(url)
    assert caught.value.code == "MODEL_ENDPOINT_DENIED"
    http.assert_not_called()


def test_explicit_probe_uses_fixed_request_without_proxy_or_credentials(http, monkeypatch):
    monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:9000")
    monkeypatch.setenv("OPENAI_API_KEY", "fake-key")
    connection = http.return_value
    response = connection.getresponse.return_value.__enter__.return_value
    response.status = 200
    response.read.return_value = json.dumps({"data": [{"id": "beta"}, {"id": "alpha"}]}).encode()
    assert probe_models("http://[::1]:39871/v1/") == {
        "provider": "local",
        "models": ["alpha", "beta"],
    }
    http.assert_called_once_with("::1", 39871, timeout=2.0)
    connection.request.assert_called_once_with(
        "GET", "/v1/models", headers={"Accept": "application/json"}
    )
    response.read.assert_called_once_with(65_537)
    connection.close.assert_called_once()


@pytest.mark.parametrize(
    ("status", "body", "expected"),
    [
        (302, b"", "MODEL_ENDPOINT_ERROR"),
        (200, b"x" * 65_537, "MODEL_RESPONSE_INVALID"),
        (200, b"not-json", "MODEL_RESPONSE_INVALID"),
        (200, b'{"data":"bad"}', "MODEL_RESPONSE_INVALID"),
        (200, b'{"data":[{"id":1}]}', "MODEL_RESPONSE_INVALID"),
    ],
)
def test_model_probe_rejects_bad_responses(http, status, body, expected):
    connection = http.return_value
    response = connection.getresponse.return_value.__enter__.return_value
    response.status = status
    response.read.return_value = body
    with pytest.raises(GraphContractError) as caught:
        probe_models("http://127.0.0.1:39871/v1")
    assert caught.value.code == expected
    assert connection.request.call_count == 1
    connection.close.assert_called_once()


def test_model_probe_timeout_is_redacted_and_closes(http):
    connection = http.return_value
    connection.request.side_effect = TimeoutError("secret")
    with pytest.raises(GraphContractError, match="Local model request failed") as caught:
        probe_models("http://127.0.0.1:39871/v1")
    assert caught.value.code == "MODEL_ENDPOINT_UNAVAILABLE"
    assert "secret" not in str(caught.value)
    connection.close.assert_called_once()


@pytest.mark.parametrize(
    ("profile", "expected"),
    [
        (ModelProfile(max_output_tokens=0), "MODEL_BUDGET_DENIED"),
        (ModelProfile(url="http://127.0.0.1:39871/v1"), "MODEL_PROFILE_INVALID"),
        (ModelProfile("local"), "MODEL_PROFILE_INVALID"),
        (
            ModelProfile("local", "http://example.invalid:39871/v1", "local"),
            "MODEL_ENDPOINT_DENIED",
        ),
    ],
)
def test_model_profile_preflight_denies_invalid_config(profile, expected):
    with pytest.raises(GraphContractError) as caught:
        profile.validate()
    assert caught.value.code == expected


def test_local_model_requires_explicit_profile_and_bounded_input():
    profile = ModelProfile("local", "http://127.0.0.1:39871/v1", "test-model")
    for selected, notes, code in (
        (ModelProfile(), "local notes", "MODEL_PROFILE_INVALID"),
        (profile, "x" * 4097, "MODEL_BUDGET_DENIED"),
    ):
        with pytest.raises(GraphContractError) as caught:
            asyncio.run(summarize_locally(selected, notes))
        assert caught.value.code == code


@pytest.mark.parametrize(
    ("scenario", "code"),
    [
        ("compressed", "MODEL_RESPONSE_INVALID"),
        ("flood", "MODEL_RESPONSE_INVALID"),
        ("invalid", "MODEL_RESPONSE_INVALID"),
        ("timeout", "MODEL_ENDPOINT_UNAVAILABLE"),
    ],
)
def test_model_response_denies_faults_without_fallback(monkeypatch, scenario, code):
    httpx = pytest.importorskip("httpx")
    calls = []

    async def receive(request):
        calls.append(request.url.path)
        if scenario == "timeout":
            raise httpx.ReadTimeout("local test")
        body = b"x" * 65_537 if scenario == "flood" else b'{"choices": []}'
        return httpx.Response(
            200,
            stream=httpx.ByteStream(body),
            headers={"Content-Encoding": "gzip" if scenario == "compressed" else "identity"},
        )

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(transport=httpx.MockTransport(receive), **kwargs),
    )
    profile = ModelProfile("local", "http://127.0.0.1:39871/v1", "test-model")
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(summarize_locally(profile, "bounded fixture"))
    assert caught.value.code == code
    assert calls == ["/v1/chat/completions"]
