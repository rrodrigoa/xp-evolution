"""Bounded HTML extraction with optional explicit, pinned HTTPS transport."""

import hashlib
import ipaddress
import re
import socket
import ssl
from html.parser import HTMLParser
from http.client import HTTPException, HTTPSConnection
from urllib.parse import urlsplit

from xp_libs_evolver.graph import GraphContractError

_MAX_BYTES = 65_536
_TIMEOUT = 3.0
_DOMAIN = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}")
_HIDDEN = {"head", "script", "style", "template", "noscript", "iframe", "object", "svg"}


class _TextParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.hidden: list[str] = []
        self.text: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _HIDDEN:
            self.hidden.append(tag)

    def handle_endtag(self, tag: str) -> None:
        if self.hidden and tag == self.hidden[-1]:
            self.hidden.pop()

    def handle_data(self, data: str) -> None:
        if not self.hidden:
            self.text.append(data)


def _source(raw: bytes, source: str) -> dict[str, object]:
    if len(raw) > _MAX_BYTES:
        raise GraphContractError("RESEARCH_INPUT_INVALID", "HTML source exceeds 64 KiB")
    try:
        parser = _TextParser()
        parser.feed(raw.decode("utf-8"))
        parser.close()
    except (ValueError, RecursionError) as exc:
        raise GraphContractError("RESEARCH_INPUT_INVALID", "Expected UTF-8 HTML") from exc
    return {
        "source": source,
        "content_digest": "sha256:" + hashlib.sha256(raw).hexdigest(),
        "trust": "untrusted",
        "text": " ".join(" ".join(parser.text).split()),
    }


def extract_fixture(fixture: object) -> dict[str, object]:
    if (
        not isinstance(fixture, dict)
        or set(fixture) != {"schema_version", "sources"}
        or fixture["schema_version"] != "evolutions.research-fixture.v1"
        or not isinstance(fixture["sources"], list)
        or not 1 <= len(fixture["sources"]) <= 8
    ):
        raise GraphContractError("RESEARCH_INPUT_INVALID", "Expected a bounded research fixture")
    results = []
    ids: set[str] = set()
    for entry in fixture["sources"]:
        if (
            not isinstance(entry, dict)
            or set(entry) != {"id", "html"}
            or not isinstance(entry["id"], str)
            or re.fullmatch(r"[a-z][a-z0-9-]{0,63}", entry["id"]) is None
            or entry["id"] in ids
            or not isinstance(entry["html"], str)
        ):
            raise GraphContractError(
                "RESEARCH_INPUT_INVALID", "Expected unique fixture IDs and HTML"
            )
        ids.add(entry["id"])
        try:
            raw = entry["html"].encode("utf-8")
        except UnicodeEncodeError as exc:
            raise GraphContractError("RESEARCH_INPUT_INVALID", "Expected UTF-8 HTML") from exc
        results.append(_source(raw, f"fixture:{entry['id']}"))
    return {"mode": "fixture", "sources": results}


def approved_url(url: str, domain: str) -> tuple[str, str]:
    try:
        if (
            not url.isascii()
            or not 1 <= len(url) <= 2048
            or any(ch.isspace() or ord(ch) < 32 or ch in "\\?#" for ch in url)
        ):
            raise ValueError("Unexpected URL component")
        parsed = urlsplit(url)
        if (
            len(domain) > 253
            or _DOMAIN.fullmatch(domain) is None
            or parsed.scheme != "https"
            or parsed.netloc not in (domain, f"{domain}:443")
        ):
            raise ValueError("Origin mismatch")
    except ValueError as exc:
        raise GraphContractError(
            "RESEARCH_ORIGIN_DENIED", "Use HTTPS on the exact explicitly approved DNS domain"
        ) from exc
    return domain, parsed.path or "/"


def _resolve_public(domain: str) -> tuple[str, int]:
    try:
        answers = socket.getaddrinfo(
            domain, 443, family=socket.AF_INET, type=socket.SOCK_STREAM, proto=socket.IPPROTO_TCP
        )
    except OSError as exc:
        raise GraphContractError(
            "RESEARCH_FETCH_FAILED", "Could not resolve the approved domain"
        ) from exc
    public = []
    for family, _, _, _, address in answers:
        ip = ipaddress.ip_address(address[0])
        if (
            family != socket.AF_INET
            or ip.version != 4
            or not ip.is_global
            or ip.is_multicast
            or ip.is_reserved
            or ip in ipaddress.ip_network("192.0.0.0/24")
        ):
            raise GraphContractError("RESEARCH_ADDRESS_DENIED", "DNS returned a non-public address")
        public.append((str(ip), 443))
    if not public:
        raise GraphContractError("RESEARCH_ADDRESS_DENIED", "No public address was resolved")
    return public[0]


class _PinnedHTTPS(HTTPSConnection):
    def __init__(self, host: str, address: tuple[str, int]) -> None:
        self.tls_context = ssl.create_default_context()
        super().__init__(host, port=443, timeout=_TIMEOUT, context=self.tls_context)
        self.address = address

    def connect(self) -> None:
        raw = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            raw.settimeout(_TIMEOUT)
            raw.connect(self.address)
            self.sock = self.tls_context.wrap_socket(raw, server_hostname=self.host)
        except OSError:
            raw.close()
            raise


def fetch_source(url: str, domain: str) -> dict[str, object]:
    host, path = approved_url(url, domain)
    connection = _PinnedHTTPS(host, _resolve_public(host))
    try:
        connection.request(
            "GET", path, headers={"Accept": "text/html", "Accept-Encoding": "identity"}
        )
        with connection.getresponse() as response:
            if response.status != 200:
                raise GraphContractError("RESEARCH_HTTP_DENIED", f"HTTP {response.status}")
            if (
                response.headers.get_content_type() != "text/html"
                or response.headers.get("Content-Encoding", "identity") != "identity"
            ):
                raise GraphContractError("RESEARCH_HTTP_DENIED", "Expected uncompressed HTML")
            raw = response.read(_MAX_BYTES + 1)
    except (OSError, HTTPException) as exc:
        raise GraphContractError("RESEARCH_FETCH_FAILED", "HTTPS request failed") from exc
    finally:
        connection.close()
    return {"mode": "https", "sources": [_source(raw, f"https://{host}{path}")]}
