"""Positive, negative, safe file writes and deterministic simulation proof."""

import json
from pathlib import Path

import pytest

from xp_libs_evolver import apply_proposal, canonical_digest
from xp_libs_evolver.poc import demo_proposal, fixture_score, run_demo, save_demo


def test_demo_works_offline_and_is_deterministic():
    result = run_demo()
    assert result == run_demo()
    assert result["manifest"]["langvision_executed"] is False
    assert result["manifest"]["model_calls"] == 0
    assert result["evaluation"]["candidate_selected"]
    assert result["evaluation"]["candidate"]["synthetic"] is True
    assert (
        result["evaluation"]["baseline"]["correct"] < result["evaluation"]["candidate"]["correct"]
    )


def test_mutation_roundtrip():
    result = run_demo()
    original = result["graph_before"]
    proposal = demo_proposal(original)
    assert proposal["base_digest"] == canonical_digest(original)
    assert apply_proposal(original, proposal) == result["graph_after"]
    assert fixture_score(original) == result["evaluation"]["baseline"]


def test_saves_demo_artifacts_without_overwriting(tmp_path: Path):
    target = tmp_path / "fresh"
    result = run_demo()
    files = save_demo(target, result)
    assert len(files) == 5
    assert json.loads((target / "run-manifest.json").read_text())["network_calls"] == 0
    with pytest.raises(FileExistsError, match="overwrite"):
        save_demo(target, result)


def test_refuse_output_dir_symlink(tmp_path: Path):
    target = tmp_path / "real"
    target.mkdir()
    link = tmp_path / "link"
    try:
        link.symlink_to(target, target_is_directory=True)
    except (OSError, NotImplementedError):
        pytest.skip("Symlink creation not allowed on platform")
    with pytest.raises(FileExistsError, match="symbolic"):
        save_demo(link, run_demo())


def test_atomic_demo_file_cleanup_on_write_failure(tmp_path: Path, monkeypatch):
    real_open = Path.open

    def fail_second_output(self, *args, **kwargs):
        if self.name == "graph-after.json":
            raise OSError("simulated write failure")
        return real_open(self, *args, **kwargs)

    monkeypatch.setattr(Path, "open", fail_second_output)
    out = tmp_path / "atomic"
    with pytest.raises(OSError, match="simulated"):
        save_demo(out, run_demo())
    assert not (out / "graph-before.json").exists()
