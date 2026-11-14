"""Local, offline HTTP workbench for the first coding milestone."""

import json
import re
import secrets
import sqlite3
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib.resources import files
from pathlib import Path
from socket import socket
from threading import BoundedSemaphore
from typing import Any
from uuid import uuid4

from xp_libs_evolver import coding_files
from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.poc import run_demo

_SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, root TEXT NOT NULL, identity TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chats (
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
 seq INTEGER PRIMARY KEY, chat TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
 text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_chat ON notes(chat,seq);
"""
_FIELDS = {
    "projects": set(),
    "graph": set(),
    "models": set(),
    "project_create": {"name", "root", "read_only"},
    "project_open": {"project"},
    "project_rename": {"project", "name"},
    "project_delete": {"project"},
    "chat_create": {"project", "name"},
    "chat_rename": {"project", "chat", "name"},
    "chat_delete": {"project", "chat"},
    "chat_open": {"project", "chat"},
    "note_add": {"project", "chat", "text"},
    "files": {"project", "path"},
    "preview": {"project", "path"},
}
_ASSETS = {
    "/": ("index.html", "text/html"),
    "/ui.css": ("ui.css", "text/css"),
    "/ui.js": ("ui.js", "text/javascript"),
}


def _invalid() -> GraphContractError:
    return GraphContractError("INVALID_INPUT", "Check the supplied fields")


def _text(value: object, limit: int) -> str:
    if not isinstance(value, str):
        raise _invalid()
    cleaned = value.strip()
    if not 1 <= len(cleaned.encode()) <= limit or any(
        not ch.isprintable() and ch not in "\r\n\t" for ch in cleaned
    ):
        raise _invalid()
    return cleaned


def _row(row: sqlite3.Row | None) -> sqlite3.Row:
    if row is None:
        raise GraphContractError("NOT_FOUND", "Project or conversation is unavailable")
    return row


def _limit(count: int, maximum: int) -> None:
    if count >= maximum:
        raise GraphContractError("LOCAL_LIMIT", "The workbench storage limit has been reached")


def _project(db: sqlite3.Connection, method: str, args: dict[str, Any]) -> dict[str, object]:
    if method == "projects":
        return {"projects": [dict(row) for row in db.execute("SELECT id,name FROM projects")]}
    if method == "project_create":
        if args["read_only"] is not True:
            raise _invalid()
        _limit(db.execute("SELECT COUNT(*) FROM projects").fetchone()[0], 30)
        name = _text(args["name"], 120)
        root, identity = coding_files.grant(_text(args["root"], 660))
        identifier = uuid4().hex
        db.execute("INSERT INTO projects VALUES(?,?,?,?)", (identifier, name, root, identity))
        return {"id": identifier}
    project = _text(args["project"], 32)
    row = _row(db.execute("SELECT * FROM projects WHERE id=?", (project,)).fetchone())
    if method == "project_open":
        chats = db.execute(
            "SELECT id,name FROM chats WHERE project=? ORDER BY rowid DESC", (project,)
        )
        return {
            "id": project,
            "name": row["name"],
            "root": row["root"],
            "chats": [dict(chat) for chat in chats],
        }
    if method == "project_rename":
        db.execute("UPDATE projects SET name=? WHERE id=?", (_text(args["name"], 120), project))
        return {"id": project}
    if method == "project_delete":
        db.execute("DELETE FROM projects WHERE id=?", (project,))
        return {"status": "deleted"}
    if method in ("files", "preview"):
        if not isinstance(args["path"], str) or len(args["path"]) > 240:
            raise _invalid()
        return coding_files.inspect(
            row["root"], row["identity"], args["path"], file=method == "preview"
        )
    return _chat(db, method, args, project)


def _chat(
    db: sqlite3.Connection, method: str, args: dict[str, Any], project: str
) -> dict[str, object]:
    if method == "chat_create":
        _limit(
            db.execute("SELECT COUNT(*) FROM chats WHERE project=?", (project,)).fetchone()[0], 50
        )
        identifier = uuid4().hex
        db.execute(
            "INSERT INTO chats VALUES(?,?,?)", (identifier, project, _text(args["name"], 120))
        )
        return {"id": identifier}
    chat = _text(args["chat"], 32)
    row = _row(
        db.execute("SELECT name FROM chats WHERE project=? AND id=?", (project, chat)).fetchone()
    )
    if method == "chat_open":
        notes = db.execute("SELECT text FROM notes WHERE chat=? ORDER BY seq", (chat,))
        return {"id": chat, "name": row["name"], "notes": [note["text"] for note in notes]}
    if method == "chat_rename":
        db.execute("UPDATE chats SET name=? WHERE id=?", (_text(args["name"], 120), chat))
        return {"id": chat}
    if method == "chat_delete":
        db.execute("DELETE FROM chats WHERE id=?", (chat,))
        return {"status": "deleted"}
    _limit(db.execute("SELECT COUNT(*) FROM notes WHERE chat=?", (chat,)).fetchone()[0], 100)
    note = _text(args["text"], 2000)
    db.execute("INSERT INTO notes(chat,text) VALUES(?,?)", (chat, note))
    return {"text": note}


def dispatch(database: Path, request: object) -> dict[str, object]:
    if not isinstance(request, dict) or set(request) != {"method", "args"}:
        raise _invalid()
    method, args = request["method"], request["args"]
    if not isinstance(method, str) or method not in _FIELDS or not isinstance(args, dict):
        raise _invalid()
    if set(args) != _FIELDS[method]:
        raise _invalid()
    if method == "graph":
        return run_demo()
    if method == "models":
        from xp_libs_evolver.model_provider import probe_ollama_models
        return {"models": probe_ollama_models()["models"]}
    with closing(sqlite3.connect(database, timeout=2)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE")
        return _project(db, method, args)


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, host: str, port: int, database: Path) -> None:
        if host != "127.0.0.1" or not 0 <= port <= 65535:
            raise GraphContractError("BIND_DENIED", "Bind to numeric IPv4 loopback only")
        self.database = database
        self.token = secrets.token_urlsafe(32)
        self.slots = BoundedSemaphore(16)
        super().__init__((host, port), LocalHandler)
        self.authority = f"127.0.0.1:{self.server_port}"
        self.origin = f"http://{self.authority}"

    def get_request(self) -> tuple[socket, Any]:
        connection, address = super().get_request()
        connection.settimeout(3)
        return connection, address

    def process_request(self, request: socket | tuple[bytes, socket], client_address: Any) -> None:
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        super().process_request(request, client_address)

    def process_request_thread(
        self, request: socket | tuple[bytes, socket], client_address: Any
    ) -> None:
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


class LocalHandler(BaseHTTPRequestHandler):
    server: LocalServer

    def log_message(self, format: str, *args: Any) -> None:
        pass

    def _send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; "
            "style-src 'self'; connect-src 'self'; frame-ancestors 'none'; "
            "base-uri 'none'; form-action 'none'",
        )
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, result: dict[str, object]) -> None:
        self._send(status, json.dumps(result, ensure_ascii=True).encode(), "application/json")

    def _host(self) -> bool:
        return self.headers.get_all("Host") == [self.server.authority]

    def do_GET(self) -> None:
        if not self._host():
            self._json(403, {"error": "ORIGIN_DENIED"})
            return
        if self.path not in _ASSETS:
            self._json(404, {"error": "NOT_FOUND"})
            return
        name, content_type = _ASSETS[self.path]
        asset = files("xp_libs_evolver").joinpath("coding_assets", name).read_bytes()
        if self.path == "/":
            asset = asset.replace(b"__SESSION_TOKEN__", self.server.token.encode())
        self._send(200, asset, content_type)

    def do_POST(self) -> None:
        token = self.headers.get_all("X-XP-Session")
        if (
            not self._host()
            or self.headers.get_all("Origin") != [self.server.origin]
            or not token
            or len(token) != 1
            or not token[0].isascii()
            or not secrets.compare_digest(token[0], self.server.token)
        ):
            self._json(403, {"error": "ORIGIN_DENIED"})
            return
        if self.path != "/api":
            self._json(404, {"error": "NOT_FOUND"})
            return
        length = self.headers.get_all("Content-Length")
        if (
            self.headers.get_all("Content-Type") != ["application/json"]
            or "Transfer-Encoding" in self.headers
            or not length
            or len(length) != 1
            or not re.fullmatch(r"[0-9]{1,5}", length[0])
            or not 0 < int(length[0]) <= 8192
        ):
            self._json(400, {"error": "INVALID_REQUEST"})
            return
        try:
            raw = self.rfile.read(int(length[0]))
            if len(raw) != int(length[0]):
                raise ValueError
            result = dispatch(self.server.database, json.loads(raw.decode("utf-8")))
        except GraphContractError as exc:
            self._json(400, {"error": exc.code, "message": str(exc)})
        except (ValueError, RecursionError):
            self._json(400, {"error": "INVALID_REQUEST"})
        except TimeoutError:
            self._json(408, {"error": "REQUEST_TIMEOUT"})
        except (OSError, sqlite3.Error):
            self._json(409, {"error": "LOCAL_OPERATION_FAILED"})
        else:
            self._json(200, result)


def create_server(host: str, port: int, data_dir: Path) -> LocalServer:
    if host != "127.0.0.1":
        raise GraphContractError("BIND_DENIED", "Bind to numeric IPv4 loopback only")
    data_dir.mkdir(parents=True, exist_ok=True)
    database = data_dir / "coding.sqlite3"
    with closing(sqlite3.connect(database)) as db:
        db.executescript(_SCHEMA)
    return LocalServer(host, port, database)


def serve_ui(host: str, port: int, data_dir: Path) -> None:
    with create_server(host, port, data_dir) as server:
        print(f"XP Evolutions offline workbench: {server.origin}", flush=True)
        server.serve_forever()
