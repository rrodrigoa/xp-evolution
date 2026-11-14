import asyncio
import json
import sys

import pytest

from xp_libs_evolver.cli import main
from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.promotion import RevisionPointer, default_search_suite, select_revision


def test_independent_holdout_rejects_search_winner():
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    result = asyncio.run(select_revision(default_search_suite()))
    assert result["search"]["winner"] == "casefolded"
    assert result["validation"]["improved"] is True
    assert result["holdout"]["baseline"] == 2
    assert result["holdout"]["candidate"] == 1
    assert result["verdict"] == "rejected_holdout"


def test_holdout_data_cannot_leak_into_search(monkeypatch):
    async def forbidden(*args):
        pytest.fail("Overlapping data must be rejected before candidate search")

    monkeypatch.setattr("xp_libs_evolver.promotion.search_candidates", forbidden)
    suite = {
        "schema_version": "evolutions.eval-suite.v1",
        "cases": [
            {
                "id": "different-id",
                "inputs": {"first": "Atlas Mars", "second": "Atlas mars"},
                "expected": "label omitted from matching",
            },
        ],
    }
    with pytest.raises(GraphContractError) as caught:
        asyncio.run(select_revision(suite))
    assert caught.value.code == "EVAL_SPLIT_OVERLAP"


def test_promotion_pointer_guards_cas_and_retains_rollback(tmp_path):
    baseline = "sha256:" + "0" * 64
    candidate = "sha256:" + "1" * 64
    pointer = RevisionPointer(tmp_path, baseline)
    assert pointer.active() == baseline
    assert pointer.swap(baseline, candidate) == candidate
    assert RevisionPointer(tmp_path, baseline).active() == candidate
    with pytest.raises(GraphContractError) as caught:
        pointer.swap(baseline, None)
    assert caught.value.code == "REVISION_STALE"
    assert pointer.active() == candidate
    assert pointer.swap(candidate, None) == baseline


def test_evolution_demo_exports_native_trials_and_keeps_active_pin(monkeypatch, capsys, tmp_path):
    pytest.importorskip("xp_libs_langvision.runtime.engine")
    monkeypatch.setattr(
        sys,
        "argv",
        ["xp-evolver", "demo", "evolve", "--engine", "langvision", "--out", str(tmp_path)],
    )
    main()
    result = json.loads(capsys.readouterr().out)
    assert result == json.loads((tmp_path / "evolution-run.json").read_text())
    assert result["selection"]["verdict"] == "rejected_holdout"
    assert result["active_digest"] == result["selection"]["baseline_digest"]
    assert '"entry": "normalize"' in result["diff"]
    assert all(run["run_id"] for t in result["selection"]["search"]["trials"] for run in t["runs"])
