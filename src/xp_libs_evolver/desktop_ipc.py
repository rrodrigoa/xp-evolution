"""One-request authenticated pipe for a trusted local desktop sidecar."""

import asyncio
import json
import os
import re
import secrets
import sqlite3
import subprocess  # noqa: S404 -- the doctor starts its own trusted interpreter
import sys
from pathlib import Path
from typing import BinaryIO
from uuid import uuid4

from xp_libs_evolver import __version__
from xp_libs_evolver.broker import CapabilityBroker, ResearchAction
from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.library import ExperienceCatalog
from xp_libs_evolver.native_note import commit_note, note_action, open_note, review_note
from xp_libs_evolver.planning import plan_goal
from xp_libs_evolver.promotion import RevisionPointer, default_search_suite, select_revision
from xp_libs_evolver.research import fetch_source
from xp_libs_evolver.runs import run_adaptive_demo
from xp_libs_evolver.workbench import OPERATIONS, dispatch_workbench

PROTOCOL = "evolutions.desktop.v1"
MAX_FRAME = 65_536
_AUTH_ENVIRONMENT = "XP_EVOLUTIONS_IPC_TOKEN"
_TOKEN = re.compile(r"[0-9a-f]{64}")
_ID = re.compile(r"[0-9a-f]{32}")


def _fields(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate IPC key")
        result[key] = value
    return result


def _dispatch(method: object, params: object, workspace: Path | None) -> dict[str, object]:
    if workspace is not None and isinstance(method, str) and method in OPERATIONS:
        return dispatch_workbench(method, params, workspace)
    if method == "ping" and params == {}:
        return {"status": "ready", "version": __version__}
    if method == "run_comparison" and params == {}:
        return asyncio.run(run_adaptive_demo())
    if method == "evaluate_candidates" and params == {}:
        selection = asyncio.run(select_revision(default_search_suite()))
        trials = selection["search"]["trials"]
        return {
            "verdict": selection["verdict"],
            "baseline": selection["baseline_digest"],
            "candidate": selection["candidate_digest"],
            "scores": [{"name": t["variant"], "passed": t["quality"]} for t in trials],
        }
    if workspace is not None and method in (
        "stage_candidate",
        "revoke_candidate",
        "revision_status",
        "rollback",
    ):
        plan = plan_goal("Compare sources", show_mutations=True)
        candidate = plan["mutation"]
        catalog = ExperienceCatalog(workspace)
        if method == "stage_candidate" and params == {}:
            catalog.add("graph", candidate["candidate"])
            state = catalog.export(candidate["candidate_digest"])["state"]
            return {"status": state, "digest": candidate["candidate_digest"]}
        if method == "revoke_candidate" and params == {"digest": candidate["candidate_digest"]}:
            state = catalog.retire(candidate["candidate_digest"])
            return {"status": state, "digest": candidate["candidate_digest"]}
        pointer = RevisionPointer(workspace, plan["workflow_digest"])
        if method == "revision_status" and params == {}:
            return {"active": pointer.active()}
        if (
            method == "rollback"
            and isinstance(params, dict)
            and set(params) == {"expected"}
            and isinstance(params["expected"], str)
        ):
            return {"active": pointer.swap(params["expected"], None), "status": "rolled_back"}
    if workspace is not None and method in ("research_preview", "research_approved"):
        return _research(method, params, workspace)
    if workspace is not None and method == "note_open" and params == {}:
        return dict(open_note(workspace))
    if workspace is not None and method in ("note_preview", "note_review", "note_approved"):
        return _note(method, params, workspace)
    raise GraphContractError("IPC_METHOD_DENIED", "Unknown or invalid IPC method")


def _research(method: str, params: object, workspace: Path) -> dict[str, object]:
    keys = {"url", "domain"} if method == "research_preview" else {"url", "domain", "request_id"}
    if (
        not isinstance(params, dict)
        or set(params) != keys
        or not all(isinstance(v, str) for v in params.values())
    ):
        raise GraphContractError("IPC_METHOD_DENIED", "Expected exact research approval fields")
    action: ResearchAction = {
        "action": "desktop.research",
        "url": params["url"],
        "domain": params["domain"],
    }
    broker = CapabilityBroker(workspace)
    if method == "research_preview":
        return broker.request(action, 120)
    identifier = params["request_id"]
    token = broker.approve(identifier, action)
    broker.consume(identifier, token, action)
    return fetch_source(action["url"], action["domain"])


def _note(method: str, params: object, workspace: Path) -> dict[str, object]:
    expected = {"before_digest", "after"}
    if method == "note_approved":
        expected.add("request_id")
    if not isinstance(params, dict) or set(params) != expected:
        raise GraphContractError("IPC_METHOD_DENIED", "Expected exact note approval fields")
    action = note_action(params["before_digest"], params["after"])
    if method == "note_review":
        return dict(review_note(workspace, action))
    if method == "note_preview":
        review_note(workspace, action)
        return CapabilityBroker(workspace).request(action, 120)
    if not isinstance(params["request_id"], str):
        raise GraphContractError("IPC_METHOD_DENIED", "Expected a request ID")
    return dict(commit_note(workspace, params["request_id"], action))


def serve(source: BinaryIO, target: BinaryIO, secret: str, workspace: Path | None = None) -> None:
    identifier: object = None
    response: dict[str, object]
    try:
        raw = source.readline(MAX_FRAME + 1)
        if not raw.endswith(b"\n") or len(raw) > MAX_FRAME:
            raise GraphContractError("IPC_FRAME_INVALID", "Expected a bounded JSON line")
        request = json.loads(raw.decode("utf-8"), object_pairs_hook=_fields)
        if (
            not isinstance(request, dict)
            or set(request) != {"id", "protocol", "token", "method", "params"}
            or not isinstance(request["id"], str)
            or _ID.fullmatch(request["id"]) is None
        ):
            raise GraphContractError("IPC_FRAME_INVALID", "Invalid IPC envelope")
        identifier = request["id"]
        token = request["token"]
        if (
            _TOKEN.fullmatch(secret) is None
            or not isinstance(token, str)
            or _TOKEN.fullmatch(token) is None
            or not secrets.compare_digest(token, secret)
        ):
            raise GraphContractError("IPC_AUTH_DENIED", "Invalid process token")
        if request["protocol"] != PROTOCOL:
            raise GraphContractError("IPC_VERSION_UNSUPPORTED", "Incompatible IPC protocol")
        result = _dispatch(request["method"], request["params"], workspace)
        response = {"ok": True, "result": result}
    except GraphContractError as exc:
        response = {"ok": False, "error": exc.code}
    except (ValueError, RecursionError):
        response = {"ok": False, "error": "IPC_FRAME_INVALID"}
    except (OSError, sqlite3.Error):
        response = {"ok": False, "error": "IPC_OPERATION_FAILED"}
    envelope = {"id": identifier, "protocol": PROTOCOL, **response}
    encoded = json.dumps(envelope, ensure_ascii=True, allow_nan=False).encode() + b"\n"
    if len(encoded) > MAX_FRAME:
        encoded = (
            json.dumps(
                {"id": identifier, "protocol": PROTOCOL, "ok": False, "error": "IPC_FRAME_INVALID"}
            ).encode()
            + b"\n"
        )
    target.write(encoded)
    target.flush()


def desktop_doctor() -> dict[str, object]:
    nonce = uuid4().hex
    token = secrets.token_hex(32)
    env = {key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR") if key in os.environ}
    env[_AUTH_ENVIRONMENT] = token
    frame = (
        json.dumps(
            {"id": nonce, "protocol": PROTOCOL, "token": token, "method": "ping", "params": {}}
        ).encode()
        + b"\n"
    )
    try:
        child = subprocess.run(  # noqa: S603 -- executable is the active trusted Python interpreter
            [sys.executable, "-I", "-m", "xp_libs_evolver.desktop_ipc"],
            input=frame,
            env=env,
            capture_output=True,
            timeout=5,
            check=True,
        )
        if len(child.stdout) > MAX_FRAME:
            raise ValueError("Oversize response")
        response = json.loads(child.stdout)
        if response != {
            "id": nonce,
            "protocol": PROTOCOL,
            "ok": True,
            "result": {"status": "ready", "version": __version__},
        }:
            raise ValueError("Unexpected response")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        raise GraphContractError(
            "IPC_UNAVAILABLE", "Could not verify the local Python sidecar"
        ) from exc
    return {"protocol": PROTOCOL, "transport": "stdio", "status": "ready", "version": __version__}


def main() -> None:
    workspace = os.environ.pop("XP_EVOLUTIONS_IPC_WORKSPACE", None)
    serve(
        sys.stdin.buffer,
        sys.stdout.buffer,
        os.environ.pop(_AUTH_ENVIRONMENT, ""),
        Path(workspace) if workspace is not None else None,
    )


if __name__ == "__main__":
    main()
