"""Compile an allowlisted node request to inert source in a quarantine bundle."""

import hashlib
import re

from xp_libs_evolver.graph import GraphContractError, canonical_digest

_HTML_TITLE_SOURCE = """\
from html.parser import HTMLParser


class TitleParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.inside_title = False
        self.done = False
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == "title" and not self.done:
            self.inside_title = True

    def handle_endtag(self, tag):
        if tag == "title" and self.inside_title:
            self.inside_title = False
            self.done = True

    def handle_data(self, data):
        if self.inside_title:
            self.parts.append(data)


def handle(inputs):
    html = inputs["html"]
    if not isinstance(html, str) or len(html.encode("utf-8")) > 65536:
        raise ValueError("Expected bounded HTML text")
    parser = TitleParser()
    parser.feed(html)
    parser.close()
    return {"title": " ".join("".join(parser.parts).split())}
"""


def build_node(request: object) -> dict[str, object]:
    if (
        not isinstance(request, dict)
        or set(request) != {"schema_version", "node_name", "operation"}
        or request["schema_version"] != "evolutions.node-request.v1"
        or request["operation"] != "extract-html-title"
        or not isinstance(request["node_name"], str)
        or re.fullmatch(r"[a-z][a-z0-9-]{0,63}", request["node_name"]) is None
    ):
        raise GraphContractError("NODE_REQUEST_INVALID", "Expected an allowlisted node request")
    tests = [
        {
            "input": {"html": "<title> Pilot &amp; review </title>"},
            "expected": {"title": "Pilot & review"},
        },
        {"input": {"html": "<p>No title</p>"}, "expected": {"title": ""}},
    ]
    return {
        "schema_version": "evolutions.node-candidate.v1",
        "request": dict(request),
        "status": "quarantined",
        "sandbox_tests": "not_run",
        "source": _HTML_TITLE_SOURCE,
        "source_digest": "sha256:" + hashlib.sha256(_HTML_TITLE_SOURCE.encode("utf-8")).hexdigest(),
        "test_manifest_digest": canonical_digest({"tests": tests}),
        "tests": tests,
    }


def verify_node(candidate: object) -> dict[str, object]:
    if not isinstance(candidate, dict) or candidate != build_node(candidate.get("request")):
        raise GraphContractError(
            "NODE_CANDIDATE_INVALID", "Candidate content or test manifest changed"
        )
    return candidate
