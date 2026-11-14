import json
import os
import re
from contextlib import contextmanager
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread

import pytest

from xp_libs_evolver.coding_ui import create_server, dispatch
from xp_libs_evolver.graph import GraphContractError


@pytest.fixture
def roots():
    if os.name != "nt":
        pytest.skip("C00 read grants use Windows NTFS handles")
    # Windows typically puts pytest's default temp dir under protected AppData.
    location = Path("workspaces").resolve()
    location.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=location, prefix="coding-test-") as directory:
        root = Path(directory)
        first, second = root / "one", root / "two"
        first.mkdir()
        second.mkdir()
        yield first, second


def test_durable_project_chat_and_read_only_grants(tmp_path, roots):
    first, second = roots
    text = '<img src=x onerror="window.xpExecuted=true">'
    (first / "README.md").write_text(text, encoding="utf-8")
    (second / "other.txt").write_text("different folder", encoding="utf-8")
    with create_server("127.0.0.1", 0, tmp_path) as server:
        database = server.database

        def call(method, **args):
            return dispatch(database, {"method": method, "args": args})

        one = call("project_create", name="One", root=str(first), read_only=True)["id"]
        two = call("project_create", name="Two", root=str(second), read_only=True)["id"]
        chat = call("chat_create", project=one, name="Local notes")["id"]
        call("note_add", project=one, chat=chat, text=text)
        assert call("preview", project=one, path="README.md")["text"] == text
        assert call("files", project=two, path="")["items"] == [
            {"name": "other.txt", "directory": False},
        ]
        with pytest.raises(GraphContractError) as error:
            call("chat_open", project=two, chat=chat)
        assert error.value.code == "NOT_FOUND"

    with create_server("127.0.0.1", 0, tmp_path):
        assert call("chat_open", project=one, chat=chat)["notes"] == [text]
        call("project_rename", project=one, name="Renamed")
        call("chat_rename", project=one, chat=chat, name="Updated")
        assert call("project_open", project=one)["chats"][0]["name"] == "Updated"
        call("chat_delete", project=one, chat=chat)
        assert not call("project_open", project=one)["chats"]
        call("project_delete", project=one)
        with pytest.raises(GraphContractError):
            call("preview", project=one, path="README.md")
    assert (first / "README.md").read_text(encoding="utf-8") == text


def test_rejects_windows_escape_paths_and_unpreviewable_files(tmp_path, roots):
    first, second = roots
    (second / "escape.txt").write_text("outside", encoding="utf-8")
    (first / "binary.py").write_bytes(b"\x00\xff")
    (first / "large.py").write_bytes(b"a" * 32769)
    (first / ".env").write_text("hidden", encoding="utf-8")
    (first / "credentials.json").write_text("{}", encoding="utf-8")
    from _winapi import CreateJunction

    CreateJunction(str(second), str(first / "junction"))
    try:
        os.link(second / "escape.txt", first / "alias.txt")
    except PermissionError:
        hardlink = False
    else:
        hardlink = True
    with create_server("127.0.0.1", 0, tmp_path) as server:

        def call(method, **args):
            return dispatch(server.database, {"method": method, "args": args})

        for root in (str(Path.home()), first.anchor, "\\\\remote\\share", str(first / "junction")):
            with pytest.raises(GraphContractError):
                call("project_create", name="Denied", root=root, read_only=True)
        with pytest.raises(GraphContractError):
            call("project_create", name="Denied", root=str(first), read_only=False)
        project = call("project_create", name="Grant", root=str(first), read_only=True)["id"]
        denied = {
            "../two/escape.txt",
            "..\\two\\escape.txt",
            str(second / "escape.txt"),
            "junction/escape.txt",
            "binary.py",
            "large.py",
            ".env",
            "credentials.json",
            "nul.txt",
            "ordinary.py:private",
            "ordinary.py.",
            "/ordinary.py",
        }
        if hardlink:
            denied.add("alias.txt")
        for path in denied:
            with pytest.raises(GraphContractError):
                call("preview", project=project, path=path)
        listing = call("files", project=project, path="")["items"]
        assert all(item["name"] != "junction" for item in listing)
        first.rename(first.with_name("original"))
        first.mkdir()
        (first / "replacement.txt").write_text("wrong directory", encoding="utf-8")
        with pytest.raises(GraphContractError):
            call("preview", project=project, path="replacement.txt")


@contextmanager
def running(tmp_path):
    with create_server("127.0.0.1", 0, tmp_path) as server:
        thread = Thread(target=server.serve_forever)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def test_loopback_origin_nonce_framing_and_graph(tmp_path):
    with pytest.raises(GraphContractError):
        create_server("0.0.0.0", 0, tmp_path)  # noqa: S104 -- rejected before binding
    with running(tmp_path) as server:

        def send(method, path, body=None, headers=None):
            conn = HTTPConnection("127.0.0.1", server.server_port, timeout=3)
            try:
                conn.request(method, path, body, headers or {})
                response = conn.getresponse()
                return response.status, response.getheaders(), response.read()
            finally:
                conn.close()

        status, headers, page = send("GET", "/")
        assert status == 200
        assert "frame-ancestors 'none'" in dict(headers)["Content-Security-Policy"]
        assert not any(name.lower().startswith("access-control-") for name, _ in headers)
        token = re.search(rb'name="xp-session" content="([^"]+)"', page)[1].decode()
        expected = {
            "Origin": server.origin,
            "X-XP-Session": token,
            "Content-Type": "application/json",
        }
        graph = json.dumps({"method": "graph", "args": {}})
        assert send("GET", "/", headers={"Host": "example.invalid"})[0] == 403
        assert send("GET", "/../../README.md")[0] == 404
        assert send("GET", "/ui.js")[0] == 200
        for changes in (
            {"Origin": "http://localhost"},
            {"X-XP-Session": "stale"},
            {"Host": "example.invalid"},
        ):
            assert send("POST", "/api", graph, expected | changes)[0] == 403
        assert send("POST", "/api", graph)[0] == 403
        assert send("POST", "/api", "{}", expected)[0] == 400
        assert send("POST", "/api", "x" * 8193, expected)[0] == 400
        status, _, raw = send("POST", "/api", graph, expected)
        assert status == 200
        report = json.loads(raw)
        assert report["manifest"]["mode"] == "offline-illustration"
        assert report["manifest"]["model_calls"] == 0
        assert report["evaluation"]["candidate"]["correct"] == 6
