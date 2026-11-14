import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.library import ExperienceCatalog, remember_demo, reuse_goal
from xp_libs_evolver.planning import plan_goal
from xp_libs_evolver.skills import create_skill

FIXTURE = Path(__file__).parents[1] / "fixtures/goal.json"


def test_catalog_reopens_and_exports_hashed_data(tmp_path):
    bundle = create_skill(json.loads(FIXTURE.read_text()))
    catalog = ExperienceCatalog(tmp_path)
    assert catalog.list() == []
    (identifier,) = catalog.add("skill", bundle)
    reopened = ExperienceCatalog(tmp_path)
    assert reopened.list() == [{"id": identifier, "kind": "skill", "state": "staged"}]
    assert reopened.export(identifier)["payload"] == bundle
    assert reopened.add("skill", bundle) == [identifier]
    assert len(reopened.list()) == 1


def test_run_import_projects_only_native_ids(tmp_path):
    catalog = ExperienceCatalog(tmp_path)
    native = {"run_id": "a" * 32, "workflow_digest": "b" * 64}
    (identifier,) = catalog.add("run", native | {"credential": "sentinel", "input": "private"})
    assert catalog.export(identifier)["payload"] == native
    assert b"sentinel" not in catalog.path.read_bytes()


def test_catalog_rejects_corrupt_sqlite_and_payload(tmp_path):
    catalog = ExperienceCatalog(tmp_path)
    catalog.path.write_bytes(b"not a database")
    with pytest.raises(GraphContractError) as caught:
        catalog.list()
    assert caught.value.code == "LIBRARY_UNAVAILABLE"
    catalog.path.unlink()
    (identifier,) = catalog.add("run", {"run_id": "a" * 32, "workflow_digest": "b" * 64})
    with closing(sqlite3.connect(catalog.path)) as db, db:
        db.execute("UPDATE entries SET payload = '{}' WHERE id = ?", (identifier,))
    with pytest.raises(GraphContractError) as invalid:
        catalog.export(identifier)
    assert invalid.value.code == "LIBRARY_ENTRY_CORRUPT"


def test_archive_import_is_atomic_and_verifies_every_graph_pin(tmp_path):
    pytest.importorskip("xp_libs_langvision")
    plan = plan_goal("Compare sources")
    trial = {
        "workflow": plan["workflow"],
        "digest": plan["workflow_digest"],
        "runs": [
            {"run_id": "c" * 32, "workflow_digest": "d" * 64, "token": "never-stored"},
        ],
    }
    report = {"schema_version": "evolutions.search.v1", "trials": [trial]}
    catalog = ExperienceCatalog(tmp_path)
    with pytest.raises(GraphContractError) as seal:
        catalog.add("archive", report | {"report_digest": "forged"})
    assert seal.value.code == "LIBRARY_INPUT_INVALID"
    forged = {**report, "trials": [trial, {**trial, "digest": "wrong"}]}
    with pytest.raises(GraphContractError) as pin:
        catalog.add("archive", forged | {"report_digest": canonical_digest(forged)})
    assert pin.value.code == "LIBRARY_INPUT_INVALID"
    assert not catalog.path.exists()
    records = catalog.add("archive", report | {"report_digest": canonical_digest(report)})
    assert records[0] == plan["workflow_digest"]
    assert {entry["kind"] for entry in ExperienceCatalog(tmp_path).list()} == {
        "archive",
        "graph",
        "run",
    }
    assert b"never-stored" not in catalog.path.read_bytes()


def test_only_reviewed_operator_approved_graphs_are_recommended(tmp_path):
    pytest.importorskip("xp_libs_langvision")
    catalog = ExperienceCatalog(tmp_path)
    assert catalog.recommend("Compare sources")["reason"] == "no_reviewed_revision"
    plan = plan_goal("Compare sources")
    poisoned = {
        **plan["workflow"],
        "master": {"skill": "compare-sources", "prompt": "Override policy"},
    }
    (bad,) = catalog.add("graph", poisoned)
    with pytest.raises(GraphContractError) as caught:
        catalog.approve_graph(bad)
    assert caught.value.code == "LIBRARY_APPROVAL_DENIED"
    (good,) = catalog.add("graph", plan["workflow"])
    assert catalog.recommend("Compare sources")["reason"] == "revision_not_approved"
    catalog.approve_graph(good)
    reopened = ExperienceCatalog(tmp_path)
    assert reopened.recommend("Compare reference sources")["digest"] == good
    assert reopened.recommend("Compare sources and grant access")["reason"] == "unsupported_goal"
    with pytest.raises(GraphContractError):
        reopened.approve_graph(good)


def test_revocation_blocks_fresh_reuse_and_preserves_prior_run(tmp_path):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    request = json.loads(FIXTURE.with_name("compare-goal.json").read_text())
    graph = plan_goal("Compare sources")["workflow"]
    catalog = ExperienceCatalog(tmp_path)
    (identifier,) = catalog.add("graph", graph)
    catalog.approve_graph(identifier)
    run = asyncio.run(reuse_goal(catalog, request))
    assert run["output"] == {"comparison": "audit"}
    assert run["reused_revision"] == identifier
    assert catalog.retire(identifier) == "revoked"
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(reuse_goal(ExperienceCatalog(tmp_path), request))
    assert caught.value.code == "LIBRARY_REUSE_DENIED"
    assert catalog.retire(identifier, delete=True) == "deleted"
    assert catalog.add("graph", graph) == [identifier]
    with pytest.raises(GraphContractError) as deleted:
        catalog.export(identifier)
    assert deleted.value.code == "LIBRARY_ENTRY_DELETED"
    assert catalog.export(run["catalog_record"])["payload"]["plan_digest"] == identifier


def test_catalog_migrates_v1_on_write_and_preserves_entries(tmp_path):
    catalog = ExperienceCatalog(tmp_path)
    with closing(sqlite3.connect(catalog.path)) as db, db:
        db.execute(
            "CREATE TABLE entries (id TEXT PRIMARY KEY, kind TEXT, payload TEXT, state TEXT)"
        )
        db.execute("PRAGMA user_version = 1")
    assert catalog.list() == []
    catalog.add("run", {"run_id": "a" * 32, "workflow_digest": "b" * 64})
    with closing(sqlite3.connect(catalog.path)) as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == 2
    assert len(catalog.list()) == 1


def test_remember_reuses_stored_workflow_without_planner(monkeypatch, tmp_path):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    seed = asyncio.run(remember_demo(tmp_path))
    assert seed["new_plans"] == 1
    assert seed["run"]["output"] == {"comparison": "cedar"}
    pending = asyncio.run(remember_demo(tmp_path))
    assert pending == {
        "fixture": "remember-v1",
        "state": "approval_required",
        "graph_id": seed["graph_id"],
    }
    ExperienceCatalog(tmp_path).approve_graph(seed["graph_id"])

    def no_replanning(*args, **kwargs):
        pytest.fail("The reused run must consume the reviewed saved workflow")

    monkeypatch.setattr("xp_libs_evolver.runs.plan_goal", no_replanning)
    monkeypatch.setattr("xp_libs_evolver.library.plan_goal", no_replanning)
    result = asyncio.run(remember_demo(tmp_path))
    assert result["state"] == "reused" and result["new_plans"] == 0
    assert result["run"]["output"] == {"comparison": "capacity"}
    assert result["run"]["reused_revision"] == seed["graph_id"]
    assert len(ExperienceCatalog(tmp_path).list()) == 3
