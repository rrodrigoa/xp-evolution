import hashlib
import json
import socket
from pathlib import Path
from unittest.mock import MagicMock, Mock

import pytest

from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.research import _PinnedHTTPS, extract_fixture, fetch_source

HOST = "docs.example.com"
URL = f"https://{HOST}/pilot"
FIXTURE = Path(__file__).parents[1] / "fixtures/known-sources.json"


def _answer(ip):
    return socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", (ip, 443)


def test_offline_extraction_reads_no_network_and_hashes_inert_text(monkeypatch):
    resolve = Mock(side_effect=AssertionError("fixture must not use DNS"))
    monkeypatch.setattr(socket, "getaddrinfo", resolve)
    fixture = json.loads(FIXTURE.read_text())
    html = fixture["sources"][0]["html"]
    result = extract_fixture(fixture)
    assert result == {
        "mode": "fixture",
        "sources": [
            {
                "source": "fixture:pilot-report",
                "trust": "untrusted",
                "text": "Pilot results The pilot used 20 simulated records.",
                "content_digest": "sha256:" + hashlib.sha256(html.encode()).hexdigest(),
            }
        ],
    }
    resolve.assert_not_called()


@pytest.mark.parametrize(
    "entry",
    [
        {"id": "../../secrets", "html": "x"},
        {"id": "pilot", "html": "x" * 65_537},
        {"id": "pilot", "html": "\ud800"},
        {"id": "pilot", "html": "ok", "grants": []},
    ],
)
def test_reject_invalid_fixture(entry):
    with pytest.raises(GraphContractError) as caught:
        extract_fixture({"schema_version": "evolutions.research-fixture.v1", "sources": [entry]})
    assert caught.value.code == "RESEARCH_INPUT_INVALID"


@pytest.mark.parametrize(
    "url",
    [
        "http://docs.example.com/pilot",
        "https://docs.example.com.evil.test/pilot",
        "https://docs.example.com@evil.test/pilot",
        "https://docs.example.com:8080/pilot",
        "https://docs.example.com/pilot?key=secret",
        "https://docs.example.com./pilot",
        "https://docs.example.com\\@evil.test/pilot",
        "https://127.0.0.1/pilot",
    ],
)
def test_bad_origin_never_resolves(monkeypatch, url):
    resolve = Mock()
    monkeypatch.setattr(socket, "getaddrinfo", resolve)
    with pytest.raises(GraphContractError) as caught:
        fetch_source(url, HOST)
    assert caught.value.code == "RESEARCH_ORIGIN_DENIED"
    resolve.assert_not_called()


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "169.254.169.254",
        "10.0.0.1",
        "100.64.0.1",
        "224.1.0.1",
        "192.0.0.10",
    ],
)
def test_mixed_public_private_dns_answers_deny_before_socket(monkeypatch, ip):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **kw: [_answer("1.1.1.1"), _answer(ip)])
    connection = Mock()
    monkeypatch.setattr("xp_libs_evolver.research._PinnedHTTPS", connection)
    with pytest.raises(GraphContractError) as caught:
        fetch_source(URL, HOST)
    assert caught.value.code == "RESEARCH_ADDRESS_DENIED"
    connection.assert_not_called()


@pytest.mark.parametrize("status", [200, 302])
def test_https_pins_first_dns_resolution_and_refuses_redirects(monkeypatch, status):
    dns = Mock(side_effect=[[_answer("1.1.1.1")], [_answer("127.0.0.1")]])
    monkeypatch.setattr(socket, "getaddrinfo", dns)
    connection = MagicMock()
    monkeypatch.setattr("xp_libs_evolver.research._PinnedHTTPS", connection)
    response = connection.return_value.getresponse.return_value.__enter__.return_value
    response.status = status
    response.headers.get_content_type.return_value = "text/html"
    response.headers.get.return_value = "identity"
    response.read.return_value = b"<p>safe text</p><iframe>ignore</iframe>"
    if status == 200:
        assert fetch_source(URL, HOST)["sources"][0]["text"] == "safe text"
        response.read.assert_called_once_with(65_537)
    else:
        with pytest.raises(GraphContractError) as caught:
            fetch_source(URL, HOST)
        assert caught.value.code == "RESEARCH_HTTP_DENIED"
        response.read.assert_not_called()
    connection.assert_called_once_with(HOST, ("1.1.1.1", 443))
    connection.return_value.request.assert_called_once_with(
        "GET", "/pilot", headers={"Accept": "text/html", "Accept-Encoding": "identity"}
    )
    connection.return_value.close.assert_called_once()
    dns.assert_called_once()


def test_https_socket_connects_numeric_ip_and_checks_domain_certificate(monkeypatch):
    tls = Mock()
    raw = Mock()
    monkeypatch.setattr("xp_libs_evolver.research.ssl.create_default_context", lambda: tls)
    monkeypatch.setattr(socket, "socket", lambda *_: raw)
    connection = _PinnedHTTPS(HOST, ("1.1.1.1", 443))
    connection.connect()
    raw.connect.assert_called_once_with(("1.1.1.1", 443))
    tls.wrap_socket.assert_called_once_with(raw, server_hostname=HOST)


def test_research_dns_faults_never_open_socket(monkeypatch):
    connection = Mock()
    monkeypatch.setattr("xp_libs_evolver.research._PinnedHTTPS", connection)
    for reply, code in (([], "RESEARCH_ADDRESS_DENIED"), (OSError("dns"), "RESEARCH_FETCH_FAILED")):
        monkeypatch.setattr(socket, "getaddrinfo", Mock(side_effect=[reply]))
        with pytest.raises(GraphContractError) as caught:
            fetch_source(URL, HOST)
        assert caught.value.code == code
    connection.assert_not_called()
    with pytest.raises(GraphContractError, match="bounded research fixture"):
        extract_fixture({"sources": []})


@pytest.mark.parametrize(
    ("scenario", "code"),
    [
        ("binary", "RESEARCH_HTTP_DENIED"),
        ("encoding", "RESEARCH_INPUT_INVALID"),
        ("timeout", "RESEARCH_FETCH_FAILED"),
    ],
)
def test_research_rejects_transport_faults_and_closes(monkeypatch, scenario, code):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **kw: [_answer("1.1.1.1")])
    connection = MagicMock()
    monkeypatch.setattr("xp_libs_evolver.research._PinnedHTTPS", lambda *args: connection)
    response = connection.getresponse.return_value.__enter__.return_value
    response.status = 200
    response.headers.get_content_type.return_value = (
        "application/octet-stream" if scenario == "binary" else "text/html"
    )
    response.headers.get.return_value = "identity"
    response.read.return_value = b"\xff"
    if scenario == "timeout":
        connection.request.side_effect = TimeoutError
    with pytest.raises(GraphContractError) as caught:
        fetch_source(URL, HOST)
    assert caught.value.code == code
    connection.close.assert_called_once()


def test_pinned_connection_closes_after_tls_rejection(monkeypatch):
    tls = Mock()
    tls.wrap_socket.side_effect = OSError("certificate rejected")
    raw = Mock()
    monkeypatch.setattr("xp_libs_evolver.research.ssl.create_default_context", lambda: tls)
    monkeypatch.setattr(socket, "socket", lambda *_: raw)
    with pytest.raises(OSError, match="certificate rejected"):
        _PinnedHTTPS(HOST, ("1.1.1.1", 443)).connect()
    raw.close.assert_called_once()
