"""Persist projects, conversations, agent revisions and approved tool selections."""

import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Any
from uuid import uuid4

from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.model_provider import ModelProfile, probe_models
from xp_libs_evolver.workbench_agent import MOCK_TOOLS, compile_graph, run_agent, starter_graph

OPERATIONS = {
    "workspace_list",
    "workspace_create",
    "workspace_open",
    "workspace_settings",
    "workspace_models",
    "chat_create",
    "chat_open",
    "chat_send",
    "agent_get",
    "agent_save",
}
_SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, endpoint TEXT NOT NULL DEFAULT '',
 model TEXT NOT NULL DEFAULT '', tools TEXT NOT NULL DEFAULT '[]',
 mcp_label TEXT NOT NULL DEFAULT 'Mock Incident Desk'
);
CREATE TABLE IF NOT EXISTS agents (
 project TEXT NOT NULL REFERENCES projects(id), id TEXT NOT NULL, name TEXT NOT NULL,
 graph TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(project,id)
);
CREATE TABLE IF NOT EXISTS chats (
 project TEXT NOT NULL REFERENCES projects(id), id TEXT NOT NULL, name TEXT NOT NULL,
 PRIMARY KEY(project,id)
);
CREATE TABLE IF NOT EXISTS turns (
 seq INTEGER PRIMARY KEY, project TEXT NOT NULL, chat TEXT NOT NULL, agent TEXT NOT NULL,
 prompt TEXT NOT NULL, answer TEXT NOT NULL, receipt TEXT NOT NULL,
 FOREIGN KEY(project,chat) REFERENCES chats(project,id),
 FOREIGN KEY(project,agent) REFERENCES agents(project,id)
);
CREATE INDEX IF NOT EXISTS turns_chat ON turns(project,chat,seq);
"""


def _error(code: str = "WORKBENCH_INVALID") -> GraphContractError:
    return GraphContractError(code, "Invalid or unavailable workbench operation")


def _text(value: object, maximum: int) -> str:
    if not isinstance(value, str) or not 1 <= len(value.strip().encode()) <= maximum:
        raise _error()
    return value.strip()


def _require_row(row: sqlite3.Row | None) -> sqlite3.Row:
    if row is None:
        raise _error("WORKBENCH_NOT_FOUND")
    return row


def _create(db: sqlite3.Connection, table: str, project: str, name: str, limit: int) -> str:
    identifier = uuid4().hex
    if table == "projects":
        count = db.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
        if count >= limit:
            raise _error("WORKBENCH_LIMIT")
        db.execute("INSERT INTO projects(id,name) VALUES(?,?)", (identifier, name))
        db.execute(
            "INSERT INTO agents(project,id,name,graph) VALUES(?,?,?,?)",
            (identifier, uuid4().hex, "Incident investigator", json.dumps(starter_graph())),
        )
        return identifier
    query = (
        "SELECT COUNT(*) FROM chats WHERE project=?"
        if table == "chats"
        else ("SELECT COUNT(*) FROM agents WHERE project=?")
    )
    if db.execute(query, (project,)).fetchone()[0] >= limit:
        raise _error("WORKBENCH_LIMIT")
    return identifier


def dispatch_workbench(method: str, params: object, workspace: Path) -> dict[str, Any]:
    fields = {
        "workspace_list": set(),
        "workspace_create": {"name"},
        "workspace_open": {"project"},
        "workspace_settings": {"project", "endpoint", "model", "tools", "label"},
        "workspace_models": {"endpoint"},
        "chat_create": {"project", "name"},
        "chat_open": {"project", "chat", "before"},
        "chat_send": {"project", "chat", "agent", "prompt"},
        "agent_get": {"project", "agent"},
        "agent_save": {"project", "agent", "revision", "name", "graph"},
    }
    if not isinstance(params, dict) or set(params) != fields[method]:
        raise _error()
    if method == "workspace_models":
        return dict(probe_models(_text(params["endpoint"], 256)))
    workspace.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(workspace / "workbench.sqlite3")) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript(_SCHEMA)
        if method == "workspace_list":
            return {
                "projects": [
                    dict(row) for row in db.execute("SELECT id,name FROM projects ORDER BY rowid")
                ]
            }
        if method == "workspace_create":
            with db:
                db.execute("BEGIN IMMEDIATE")
                return {"id": _create(db, "projects", "", _text(params["name"], 120), 40)}
        return _project_action(db, method, params)


def _project_action(db: sqlite3.Connection, method: str, params: dict[str, Any]) -> dict[str, Any]:
    project = _text(params["project"], 32)
    row = _require_row(db.execute("SELECT * FROM projects WHERE id=?", (project,)).fetchone())
    enabled = set(json.loads(row["tools"]))
    if method == "workspace_open":
        return {
            "id": project,
            "name": row["name"],
            "endpoint": row["endpoint"],
            "model": row["model"],
            "mcp": {"label": row["mcp_label"], "enabled": sorted(enabled), "tools": MOCK_TOOLS},
            "agents": [
                dict(item)
                for item in db.execute(
                    "SELECT id,name,revision FROM agents WHERE project=? ORDER BY rowid", (project,)
                )
            ],
            "chats": [
                dict(item)
                for item in db.execute(
                    "SELECT id,name FROM chats WHERE project=? ORDER BY rowid DESC", (project,)
                )
            ],
        }
    if method == "workspace_settings":
        tools = params["tools"]
        if (
            not isinstance(tools, list)
            or len(tools) > len(MOCK_TOOLS)
            or any(not isinstance(tool, str) or tool not in MOCK_TOOLS for tool in tools)
            or len(set(tools)) != len(tools)
        ):
            raise _error()
        endpoint, model = params["endpoint"], params["model"]
        if (endpoint, model) != ("", ""):
            endpoint, model = _text(endpoint, 256), _text(model, 256)
            ModelProfile("local", endpoint, model).validate()
        with db:
            db.execute(
                "UPDATE projects SET endpoint=?,model=?,tools=?,mcp_label=? WHERE id=?",
                (endpoint, model, json.dumps(tools), _text(params["label"], 120), project),
            )
        return {"status": "saved"}
    if method == "chat_create":
        with db:
            db.execute("BEGIN IMMEDIATE")
            identifier = _create(db, "chats", project, "", 100)
            db.execute(
                "INSERT INTO chats VALUES(?,?,?)", (project, identifier, _text(params["name"], 120))
            )
        return {"id": identifier}
    if method.startswith("agent_"):
        return _agent_action(db, method, params, project, enabled)
    chat = _text(params["chat"], 32)
    _require_row(
        db.execute("SELECT id FROM chats WHERE project=? AND id=?", (project, chat)).fetchone()
    )
    return _chat_action(db, method, params, row, project, chat, enabled)


def _agent_action(
    db: sqlite3.Connection, method: str, params: dict[str, Any], project: str, enabled: set[str]
) -> dict[str, Any]:
    if method == "agent_get":
        row = _require_row(
            db.execute(
                "SELECT id,name,graph,revision FROM agents WHERE project=? AND id=?",
                (project, _text(params["agent"], 32)),
            ).fetchone()
        )
        return {**dict(row), "graph": json.loads(row["graph"])}
    graph = params["graph"]
    compile_graph(graph, enabled)
    document, name = json.dumps(graph, ensure_ascii=False), _text(params["name"], 120)
    with db:
        db.execute("BEGIN IMMEDIATE")
        if params["agent"] is None and params["revision"] is None:
            identifier = _create(db, "agents", project, "", 30)
            db.execute(
                "INSERT INTO agents(project,id,name,graph) VALUES(?,?,?,?)",
                (project, identifier, name, document),
            )
        else:
            identifier, revision = _text(params["agent"], 32), params["revision"]
            if type(revision) is not int or not 1 <= revision < 2**53:
                raise _error()
            updated = db.execute(
                "UPDATE agents SET name=?,graph=?,revision=revision+1 "
                "WHERE project=? AND id=? AND revision=?",
                (name, document, project, identifier, revision),
            )
            if updated.rowcount != 1:
                raise _error("AGENT_REVISION_CONFLICT")
    return {"id": identifier}


def _chat_action(
    db: sqlite3.Connection,
    method: str,
    params: dict[str, Any],
    settings: sqlite3.Row,
    project: str,
    chat: str,
    enabled: set[str],
) -> dict[str, Any]:
    if method == "chat_open":
        before = params["before"]
        if before is not None and (type(before) is not int or not 1 <= before < 2**53):
            raise _error()
        rows = db.execute(
            "SELECT seq,prompt,answer,receipt FROM turns WHERE project=? AND chat=? "
            "AND (? IS NULL OR seq<?) ORDER BY seq DESC LIMIT 4",
            (project, chat, before, before),
        ).fetchall()
        return {
            "turns": [
                {**dict(row), "receipt": json.loads(row["receipt"])} for row in reversed(rows[:3])
            ],
            "before": rows[2]["seq"] if len(rows) > 3 else None,
        }
    if not settings["endpoint"] or not settings["model"]:
        raise _error("WORKBENCH_MODEL_REQUIRED")
    agent = _text(params["agent"], 32)
    selected = _require_row(
        db.execute(
            "SELECT graph,name,revision FROM agents WHERE project=? AND id=?", (project, agent)
        ).fetchone()
    )
    prompt = _text(params["prompt"], 2400)
    recent = db.execute(
        "SELECT seq,prompt,answer FROM turns WHERE project=? AND chat=? ORDER BY seq DESC LIMIT 3",
        (project, chat),
    ).fetchall()
    last = recent[0]["seq"] if recent else None
    receipt = asyncio.run(
        run_agent(
            json.loads(selected["graph"]),
            enabled,
            settings["endpoint"],
            settings["model"],
            chat,
            {
                "message": prompt,
                "history": [
                    {"user": row["prompt"], "assistant": row["answer"]} for row in reversed(recent)
                ],
            },
        )
    )
    output = receipt.pop("output")
    answer = output if isinstance(output, str) else json.dumps(output, ensure_ascii=False)
    answer = _text(answer, 4096)
    receipt.update(agent=selected["name"], revision=selected["revision"], model=settings["model"])
    with db:
        db.execute("BEGIN IMMEDIATE")
        current = db.execute(
            "SELECT MAX(seq) FROM turns WHERE project=? AND chat=?", (project, chat)
        ).fetchone()[0]
        if current != last:
            raise _error("CHAT_CONFLICT")
        seq = db.execute(
            "INSERT INTO turns(project,chat,agent,prompt,answer,receipt) VALUES(?,?,?,?,?,?)",
            (project, chat, agent, prompt, answer, json.dumps(receipt)),
        ).lastrowid
    return {"seq": seq, "prompt": prompt, "answer": answer, "receipt": receipt}
