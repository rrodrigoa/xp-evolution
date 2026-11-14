"""Local operator approvals bound to one sandbox action, revision and input digest."""

import hashlib
import re
import secrets
import sqlite3
from contextlib import closing
from pathlib import Path
from time import time
from typing import TypedDict
from uuid import uuid4

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.research import approved_url

_ACTION = "sandbox.extract-html-title"
_DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
_SCHEMA = """
CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, action_digest TEXT NOT NULL, expires_at INTEGER NOT NULL,
    status TEXT NOT NULL, token_digest TEXT
);
CREATE TABLE IF NOT EXISTS audit (
    seq INTEGER PRIMARY KEY, request_id TEXT NOT NULL, decision TEXT NOT NULL,
    at INTEGER NOT NULL
);
"""


class SandboxAction(TypedDict):
    action: str
    candidate_digest: str
    inputs: dict[str, str]


class ResearchAction(TypedDict):
    action: str
    url: str
    domain: str


class NoteAction(TypedDict):
    action: str
    before_digest: str
    after: str


type BrokerAction = SandboxAction | ResearchAction | NoteAction


def validate_note_action(action: object) -> NoteAction:
    if (
        not isinstance(action, dict)
        or set(action) != {"action", "before_digest", "after"}
        or action["action"] != "desktop.edit_note"
        or not isinstance(action["before_digest"], str)
        or _DIGEST.fullmatch(action["before_digest"]) is None
        or not isinstance(action["after"], str)
        or len(action["after"]) > 4096
        or any(not ch.isprintable() and ch not in "\n\r\t" for ch in action["after"])
    ):
        raise GraphContractError("NATIVE_NOTE_INVALID", "Expected a bounded temporary note update")
    if len(action["after"].encode("utf-8")) > 4096:
        raise GraphContractError("NATIVE_NOTE_INVALID", "Note exceeds 4 KiB")
    return {
        "action": "desktop.edit_note",
        "before_digest": action["before_digest"],
        "after": action["after"],
    }


def validate_sandbox_action(action: object) -> SandboxAction:
    if (
        not isinstance(action, dict)
        or set(action) != {"action", "candidate_digest", "inputs"}
        or action["action"] != _ACTION
        or not isinstance(action["candidate_digest"], str)
        or _DIGEST.fullmatch(action["candidate_digest"]) is None
        or not isinstance(action["inputs"], dict)
        or set(action["inputs"]) != {"html"}
        or not isinstance(action["inputs"]["html"], str)
    ):
        raise GraphContractError("APPROVAL_ACTION_INVALID", "Expected a pinned HTML title action")
    html = action["inputs"]["html"]
    try:
        size = len(html.encode("utf-8"))
    except UnicodeEncodeError as exc:
        raise GraphContractError("APPROVAL_ACTION_INVALID", "Expected UTF-8 HTML") from exc
    if size > 16_384:
        raise GraphContractError("APPROVAL_ACTION_INVALID", "Approval input exceeds 16 KiB")
    return {
        "action": _ACTION,
        "candidate_digest": action["candidate_digest"],
        "inputs": {"html": html},
    }


def validate_action(action: object) -> BrokerAction:
    if isinstance(action, dict) and action.get("action") == "desktop.edit_note":
        return validate_note_action(action)
    if isinstance(action, dict) and action.get("action") == "desktop.research":
        if (
            set(action) != {"action", "url", "domain"}
            or not isinstance(action["url"], str)
            or not isinstance(action["domain"], str)
        ):
            raise GraphContractError(
                "APPROVAL_ACTION_INVALID", "Expected an exact HTTPS research request"
            )
        approved_url(action["url"], action["domain"])
        return {"action": "desktop.research", "url": action["url"], "domain": action["domain"]}
    return validate_sandbox_action(action)


def action_digest(action: BrokerAction) -> str:
    return canonical_digest(dict(validate_action(action)))


class CapabilityBroker:
    def __init__(self, workspace: Path) -> None:
        self.workspace = workspace
        self.path = workspace / "capabilities.sqlite3"

    def _connect(self) -> sqlite3.Connection:
        if self.workspace.is_symlink() or self.path.is_symlink():
            raise GraphContractError(
                "APPROVAL_STORE_DENIED", "Use a direct local approval workspace"
            )
        self.workspace.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=2)
        connection.row_factory = sqlite3.Row
        try:
            connection.executescript(_SCHEMA)
        except sqlite3.Error:
            connection.close()
            raise
        return connection

    def inspect(self) -> dict[str, object]:
        if not self.path.exists():
            return {"policy": "deny-by-default", "requests": [], "audit": []}
        with closing(self._connect()) as db:
            rows = db.execute(
                "SELECT id, action_digest, expires_at, status FROM requests "
                "ORDER BY rowid DESC LIMIT 50"
            )
            requests = [dict(row) for row in rows]
            rows = db.execute("SELECT * FROM audit ORDER BY seq DESC LIMIT 50")
            return {
                "policy": "deny-by-default",
                "requests": requests,
                "audit": [dict(row) for row in rows],
            }

    def request(self, action: BrokerAction, ttl: int) -> dict[str, object]:
        if type(ttl) is not int or not 1 <= ttl <= 300:
            raise GraphContractError("APPROVAL_TTL_INVALID", "Set expiry from 1 to 300 seconds")
        identifier = uuid4().hex
        now = int(time())
        digest = action_digest(action)
        with closing(self._connect()) as db, db:
            db.execute(
                "INSERT INTO requests VALUES (?, ?, ?, 'pending', NULL)",
                (identifier, digest, now + ttl),
            )
            self._audit(db, identifier, "requested", now)
        return {
            "request_id": identifier,
            "action_digest": digest,
            "expires_at": now + ttl,
            "action": action,
        }

    @staticmethod
    def _audit(db: sqlite3.Connection, identifier: str, decision: str, now: int) -> None:
        db.execute(
            "INSERT INTO audit (request_id, decision, at) VALUES (?, ?, ?)",
            (identifier, decision, now),
        )

    def approve(self, identifier: str, action: BrokerAction) -> str:
        token = secrets.token_urlsafe(32)
        self._transition(identifier, "approve", action_digest(action), token)
        return token

    def consume(self, identifier: str, token: str, action: BrokerAction) -> None:
        self._transition(identifier, "consume", action_digest(action), token)

    def check(self, identifier: str, token: str, action: BrokerAction) -> None:
        self._transition(identifier, "check", action_digest(action), token)

    def revoke(self, identifier: str) -> None:
        self._transition(identifier, "revoke", None, None)

    def _transition(
        self, identifier: str, operation: str, digest: str | None, token: str | None
    ) -> None:
        if re.fullmatch(r"[0-9a-f]{32}", identifier) is None:
            raise GraphContractError("APPROVAL_ID_INVALID", "Expected a local request ID")
        fingerprint = (
            hashlib.sha256(token.encode("ascii")).hexdigest()
            if token is not None and re.fullmatch(r"[A-Za-z0-9_-]{43}", token)
            else None
        )
        with closing(self._connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            now = int(time())
            row = db.execute("SELECT * FROM requests WHERE id = ?", (identifier,)).fetchone()
            code = self._denial(row, operation, digest, fingerprint, now)
            if code is None and operation == "check":
                self._audit(db, identifier, "checked", now)
            elif code is None:
                status = {"approve": "approved", "consume": "consumed", "revoke": "revoked"}[
                    operation
                ]
                db.execute(
                    "UPDATE requests SET status = ?, token_digest = ? WHERE id = ?",
                    (status, fingerprint if operation == "approve" else None, identifier),
                )
                self._audit(db, identifier, status, now)
            else:
                self._audit(db, identifier, code, now)
        if code is not None:
            raise GraphContractError(code, "Approval denied by the local capability broker")

    @staticmethod
    def _denial(
        row: sqlite3.Row | None,
        operation: str,
        digest: str | None,
        fingerprint: str | None,
        now: int,
    ) -> str | None:
        if row is None:
            return "APPROVAL_MISSING"
        status = row["status"]
        if status == "revoked":
            return "APPROVAL_REVOKED"
        if status == "consumed":
            return "APPROVAL_REPLAY"
        if operation == "revoke":
            return None
        if now >= row["expires_at"]:
            return "APPROVAL_EXPIRED"
        if digest != row["action_digest"]:
            return "APPROVAL_ACTION_MISMATCH"
        if operation == "approve":
            return None if status == "pending" else "APPROVAL_STATE_INVALID"
        stored = row["token_digest"]
        if (
            status != "approved"
            or fingerprint is None
            or not isinstance(stored, str)
            or not secrets.compare_digest(fingerprint, stored)
        ):
            return "APPROVAL_REQUIRED"
        return None
