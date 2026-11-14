import hashlib
import json
import sys
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from xp_libs_evolver.cli import main
from xp_libs_evolver.graph import GraphContractError, canonical_digest
from xp_libs_evolver.skills import create_skill, verify_skill

ROOT = Path(__file__).parents[1]
FIXTURE = ROOT / "fixtures/goal.json"


def test_skill_bundle_matches_provenance_schema_and_hashes():
    request = json.loads(FIXTURE.read_text())
    source = "sha256:" + "1" * 64
    request["source_refs"] = [source]
    bundle = create_skill(request)
    manifest = bundle["manifest"]
    schema = json.loads((ROOT / "contracts/schemas/skill-manifest.schema.json").read_text())
    Draft202012Validator(schema).validate(manifest)
    assert manifest["content_digest"] == (
        "sha256:" + hashlib.sha256(bundle["skill_md"].encode()).hexdigest()
    )
    assert manifest["test_manifest_digest"] == canonical_digest(bundle["test_manifest"])
    assert set(manifest["source_refs"]) == {source, canonical_digest(request)}
    assert manifest["trust_tier"] == "generated"
    assert not manifest["capability_requests"]
    assert verify_skill(bundle) == bundle


@pytest.mark.parametrize(
    "changes",
    [
        {"skill_name": "../../outside"},
        {"skill_name": "x\nname: injected"},
        {"goal": "Summarize research notes and use host.shell"},
        {"trust_tier": "user_approved"},
        {"source_refs": ["file:///private"]},
        {"source_refs": ["sha256:" + "0" * 64] * 2},
    ],
)
def test_invalid_skill_request_rejected(changes):
    with pytest.raises(GraphContractError) as caught:
        create_skill(json.loads(FIXTURE.read_text()) | changes)
    assert caught.value.code == "SKILL_REQUEST_INVALID"


def test_cli_exports_skill_and_detects_forged_approval(monkeypatch, tmp_path, capsys):
    output = tmp_path / "skill.json"
    monkeypatch.setattr(
        sys,
        "argv",
        ["xp-evolver", "skills", "create", "--from", str(FIXTURE), "--out", str(output)],
    )
    main()
    bundle = json.loads(capsys.readouterr().out)
    assert bundle == json.loads(output.read_text())
    with pytest.raises(SystemExit) as duplicate:
        main()
    assert duplicate.value.code == 2
    capsys.readouterr()
    monkeypatch.setattr(sys, "argv", ["xp-evolver", "skills", "verify", str(output)])
    main()
    assert "VERIFIED skill bundle sha256:" in capsys.readouterr().out
    bundle["manifest"]["trust_tier"] = "user_approved"
    output.write_text(json.dumps(bundle))
    with pytest.raises(SystemExit) as caught:
        main()
    assert caught.value.code == 2
    assert "SKILL_BUNDLE_INVALID" in capsys.readouterr().err


def test_skill_verify_requires_bundle_object():
    with pytest.raises(GraphContractError, match="bundle object"):
        verify_skill([])
