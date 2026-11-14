"""Local content-addressed catalog for staged graph, skill and run evidence."""

import json
import re
import sqlite3
from collections.abc import Iterator
from contextlib import closing, contextmanager
from pathlib import Path

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.langvision_runtime import validate_workflow
from xp_libs_evolver.planning import REVIEWED_WORKFLOW_DIGESTS, plan_goal
from xp_libs_evolver.runs import run_goal
from xp_libs_evolver.skills import verify_skill

_DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
_GOALS = {
    "compare sources": "Compare sources",
    "compare reference sources": "Compare sources",
    "summarize research notes": "Summarize research notes",
}


def _run_evidence(value: object) -> dict[str, object]:
    if not isinstance(value, dict):
        raise GraphContractError("LIBRARY_INPUT_INVALID", "Expected a native run record")
    identifier, digest = value.get("run_id"), value.get("workflow_digest")
    if (
        not isinstance(identifier, str)
        or re.fullmatch(r"[0-9a-f]{32}", identifier) is None
        or not isinstance(digest, str)
        or re.fullmatch(r"[0-9a-f]{64}", digest) is None
    ):
        raise GraphContractError("LIBRARY_INPUT_INVALID", "Expected native run and workflow IDs")
    record: dict[str, object] = {"run_id": identifier, "workflow_digest": digest}
    revision = value.get("plan_digest")
    if isinstance(revision, str) and _DIGEST.fullmatch(revision):
        record["plan_digest"] = revision
    return record


def _archive_records(value: object) -> list[tuple[str, dict[str, object]]]:
    if not isinstance(value, dict):
        raise GraphContractError("LIBRARY_INPUT_INVALID", "Expected a sealed evolution archive")
    search = (
        value.get("selection", {}).get("search")
        if isinstance(value.get("selection"), dict)
        else value
    )
    if (
        not isinstance(search, dict)
        or search.get("schema_version") != "evolutions.search.v1"
        or search.get("report_digest")
        != canonical_digest({key: item for key, item in search.items() if key != "report_digest"})
        or not isinstance(search.get("trials"), list)
        or not 1 <= len(search["trials"]) <= 3
    ):
        raise GraphContractError("LIBRARY_INPUT_INVALID", "Expected a sealed search archive")
    records: list[tuple[str, dict[str, object]]] = []
    revisions = []
    for trial in search["trials"]:
        if (
            not isinstance(trial, dict)
            or not isinstance(trial.get("workflow"), dict)
            or not isinstance(trial.get("runs"), list)
            or not 1 <= len(trial["runs"]) <= 12
        ):
            raise GraphContractError("LIBRARY_INPUT_INVALID", "Malformed archived trial")
        workflow = validate_workflow(trial["workflow"])
        digest = canonical_digest(workflow)
        if trial.get("digest") != digest:
            raise GraphContractError("LIBRARY_INPUT_INVALID", "Archived workflow digest changed")
        records.append(("graph", workflow))
        revisions.append(digest)
        for item in trial["runs"]:
            if isinstance(item, dict) and "run_id" in item:
                records.append(("run", _run_evidence({**item, "plan_digest": digest})))
    records.append(("archive", {"report_digest": search["report_digest"], "revisions": revisions}))
    return records


class ExperienceCatalog:
    def __init__(self, workspace: Path) -> None:
        self.path = workspace / "library.sqlite3"

    @contextmanager
    def _connect(self, *, write: bool = False) -> Iterator[sqlite3.Connection]:
        if self.path.is_symlink() or self.path.parent.is_symlink():
            raise GraphContractError("LIBRARY_UNAVAILABLE", "Use a direct local catalog path")
        try:
            if write:
                self.path.parent.mkdir(parents=True, exist_ok=True)
            uri = self.path.resolve().as_uri() + ("?mode=rwc" if write else "?mode=ro")
            with closing(sqlite3.connect(uri, uri=True, timeout=2)) as db:
                db.row_factory = sqlite3.Row
                db.execute("PRAGMA trusted_schema = OFF")
                schema = db.execute("PRAGMA user_version").fetchone()[0]
                if schema in (0, 1) and write:
                    db.execute("BEGIN IMMEDIATE")
                    db.execute(
                        "CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, "
                        "kind TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL)"
                    )
                    db.execute(
                        "CREATE TABLE IF NOT EXISTS library_audit (seq INTEGER PRIMARY KEY, "
                        "id TEXT NOT NULL, state TEXT NOT NULL)"
                    )
                    db.execute("PRAGMA user_version = 2")
                    db.commit()
                elif schema not in (1, 2):
                    raise GraphContractError("LIBRARY_UNAVAILABLE", "Unsupported catalog schema")
                yield db
        except (OSError, sqlite3.Error) as exc:
            raise GraphContractError(
                "LIBRARY_UNAVAILABLE", "Could not access the local catalog"
            ) from exc

    def add(self, kind: str, value: object) -> list[str]:
        if kind == "graph" and isinstance(value, dict):
            entries = [(kind, validate_workflow(value))]
        elif kind == "skill":
            entries = [(kind, verify_skill(value))]
        elif kind == "run":
            entries = [(kind, _run_evidence(value))]
        elif kind == "archive":
            entries = _archive_records(value)
        else:
            raise GraphContractError("LIBRARY_INPUT_INVALID", "Unsupported catalog record")
        return self._insert(entries)

    def _insert(self, entries: list[tuple[str, dict[str, object]]]) -> list[str]:
        records = [
            (canonical_digest(item), category, json.dumps(item, ensure_ascii=True, sort_keys=True))
            for category, item in entries
        ]
        with self._connect(write=True) as db:
            db.executemany("INSERT OR IGNORE INTO entries VALUES (?, ?, ?, 'staged')", records)
            db.commit()
        return [record[0] for record in records]

    def list(self) -> list[dict[str, str]]:
        if not self.path.exists():
            return []
        with self._connect() as db:
            return [
                dict(row)
                for row in db.execute(
                    "SELECT id, kind, state FROM entries ORDER BY kind, id LIMIT 200"
                )
            ]

    def export(self, identifier: str) -> dict[str, object]:
        if _DIGEST.fullmatch(identifier) is None or not self.path.exists():
            raise GraphContractError("LIBRARY_ENTRY_MISSING", "Expected an existing content digest")
        with self._connect() as db:
            row = db.execute(
                "SELECT kind, state, payload FROM entries WHERE id = ?", (identifier,)
            ).fetchone()
        if row is None:
            raise GraphContractError("LIBRARY_ENTRY_MISSING", "Catalog entry was not found")
        if row["state"] == "deleted":
            raise GraphContractError("LIBRARY_ENTRY_DELETED", "Only the deletion tombstone remains")
        try:
            payload = json.loads(row["payload"])
            if not isinstance(payload, dict) or canonical_digest(payload) != identifier:
                raise ValueError("Digest mismatch")
        except (ValueError, RecursionError) as exc:
            raise GraphContractError(
                "LIBRARY_ENTRY_CORRUPT", "Catalog entry failed integrity verification"
            ) from exc
        return {"id": identifier, "kind": row["kind"], "state": row["state"], "payload": payload}

    def approve_graph(self, identifier: str) -> None:
        entry = self.export(identifier)
        if entry["kind"] != "graph" or identifier not in REVIEWED_WORKFLOW_DIGESTS.values():
            raise GraphContractError(
                "LIBRARY_APPROVAL_DENIED", "Only reviewed templates can be approved"
            )
        with self._connect(write=True) as db:
            result = db.execute(
                "UPDATE entries SET state = 'approved' WHERE id = ? AND state = 'staged'",
                (identifier,),
            )
            if result.rowcount != 1:
                raise GraphContractError("LIBRARY_APPROVAL_DENIED", "Graph is not staged")
            db.execute(
                "INSERT INTO library_audit (id, state) VALUES (?, 'approved')", (identifier,)
            )
            db.commit()

    def recommend(self, goal: str) -> dict[str, object]:
        canonical = _GOALS.get(" ".join(goal.casefold().split())) if len(goal) <= 512 else None
        if canonical is None:
            return {"status": "unavailable", "reason": "unsupported_goal"}
        identifier = REVIEWED_WORKFLOW_DIGESTS[canonical]
        try:
            entry = self.export(identifier)
        except GraphContractError as exc:
            if exc.code not in ("LIBRARY_ENTRY_MISSING", "LIBRARY_ENTRY_DELETED"):
                raise
            return {"status": "unavailable", "reason": "no_reviewed_revision"}
        if entry["kind"] != "graph" or entry["state"] != "approved":
            return {"status": "unavailable", "reason": "revision_not_approved"}
        return {
            "status": "recommended",
            "goal": canonical,
            "digest": identifier,
            "provenance": "approved_catalog_revision",
            "workflow": entry["payload"],
        }

    def retire(self, identifier: str, *, delete: bool = False) -> str:
        if _DIGEST.fullmatch(identifier) is None or not self.path.is_file():
            raise GraphContractError("LIBRARY_ENTRY_MISSING", "Expected an existing content digest")
        target = "deleted" if delete else "revoked"
        with self._connect(write=True) as db:
            if delete:
                result = db.execute(
                    "UPDATE entries SET state = 'deleted', payload = '{}' "
                    "WHERE id = ? AND state = 'revoked'",
                    (identifier,),
                )
            else:
                result = db.execute(
                    "UPDATE entries SET state = 'revoked' WHERE id = ? "
                    "AND kind IN ('graph', 'skill') AND state IN ('staged', 'approved')",
                    (identifier,),
                )
            if result.rowcount != 1:
                raise GraphContractError(
                    "LIBRARY_REVOCATION_DENIED", "Entry does not support that transition"
                )
            db.execute("INSERT INTO library_audit (id, state) VALUES (?, ?)", (identifier, target))
            db.commit()
        return target


async def reuse_goal(catalog: ExperienceCatalog, request: object) -> dict[str, object]:
    if (
        not isinstance(request, dict)
        or not isinstance(request.get("goal"), str)
        or request.get("adapt")
    ):
        raise GraphContractError(
            "LIBRARY_REUSE_DENIED", "Reuse requires an exact reviewed goal revision"
        )
    selection = catalog.recommend(request["goal"])
    if selection["status"] != "recommended":
        raise GraphContractError(
            "LIBRARY_REUSE_DENIED", "No approved catalog revision is available"
        )
    workflow = selection["workflow"]
    if not isinstance(workflow, dict):
        raise GraphContractError("LIBRARY_REUSE_DENIED", "Expected a reviewed workflow object")
    run = await run_goal({**request, "goal": selection["goal"]}, reviewed_workflow=workflow)
    if run["plan_digest"] != selection["digest"]:
        raise GraphContractError(
            "LIBRARY_REUSE_DENIED", "Runtime revision differs from catalog pin"
        )
    (identifier,) = catalog.add("run", run)
    return {**run, "catalog_record": identifier, "reused_revision": selection["digest"]}


async def remember_demo(workspace: Path) -> dict[str, object]:
    catalog = ExperienceCatalog(workspace)
    entries = catalog.list()
    goal = "Compare sources"
    pin = REVIEWED_WORKFLOW_DIGESTS[goal]
    state = next((entry["state"] for entry in entries if entry["id"] == pin), None)
    request = {
        "schema_version": "evolutions.goal.v1",
        "goal": goal,
        "inputs": {"first": "orchid cedar", "second": "cedar birch"},
    }
    if state == "approved":
        request = {
            **request,
            "goal": "Compare reference sources",
            "inputs": {"first": "latency capacity", "second": "audit capacity"},
        }
        result = await reuse_goal(catalog, request)
        return {"fixture": "remember-v1", "state": "reused", "new_plans": 0, "run": result}
    if state == "staged":
        return {"fixture": "remember-v1", "state": "approval_required", "graph_id": pin}
    if state is not None:
        raise GraphContractError("LIBRARY_REUSE_DENIED", "The demo graph was retired")
    plan = plan_goal(goal)
    if plan["workflow_digest"] != pin:
        raise GraphContractError("LIBRARY_REUSE_DENIED", "Reviewed pin changed")
    run = await run_goal(request, reviewed_workflow=plan["workflow"])
    catalog._insert([("run", _run_evidence(run)), ("graph", plan["workflow"])])
    return {
        "fixture": "remember-v1",
        "state": "approval_required",
        "graph_id": pin,
        "new_plans": 1,
        "run": run,
    }
