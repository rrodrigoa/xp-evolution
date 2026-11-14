import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from xp_libs_evolver.broker import CapabilityBroker, validate_action
from xp_libs_evolver.graph import GraphContractError

FIXTURE = Path(__file__).parents[1] / "fixtures/title-action.json"


@pytest.fixture
def action():
    return validate_action(json.loads(FIXTURE.read_text()))


def _deny(code, operation, *args):
    with pytest.raises(GraphContractError) as caught:
        operation(*args)
    assert caught.value.code == code


def test_empty_workspace_has_no_authority_or_side_effect(tmp_path):
    workspace = tmp_path / "empty"
    assert CapabilityBroker(workspace).inspect() == {
        "policy": "deny-by-default",
        "requests": [],
        "audit": [],
    }
    assert not workspace.exists()


def test_broker_binds_exact_action_and_consumes_once(tmp_path, action):
    broker = CapabilityBroker(tmp_path)
    identifier = broker.request(action, 60)["request_id"]
    changed = {**action, "inputs": {"html": "<title>changed</title>"}}
    _deny("APPROVAL_REQUIRED", broker.consume, identifier, "forged", action)
    _deny("APPROVAL_ACTION_MISMATCH", broker.approve, identifier, changed)
    token = broker.approve(identifier, action)
    _deny("APPROVAL_ACTION_MISMATCH", broker.consume, identifier, token, changed)
    _deny("APPROVAL_STATE_INVALID", broker.approve, identifier, action)
    _deny("APPROVAL_REQUIRED", broker.consume, identifier, "wrong-token", action)
    broker.consume(identifier, token, action)
    _deny("APPROVAL_REPLAY", broker.consume, identifier, token, action)
    audit = json.dumps(broker.inspect())
    assert token not in audit
    assert "<title>" not in audit
    assert "APPROVAL_REPLAY" in audit


def test_broker_expiry_and_revocation_fail_closed(tmp_path, action, monkeypatch):
    broker = CapabilityBroker(tmp_path)
    monkeypatch.setattr("xp_libs_evolver.broker.time", lambda: 100)
    stale = broker.request(action, 1)["request_id"]
    token = broker.approve(stale, action)
    monkeypatch.setattr("xp_libs_evolver.broker.time", lambda: 101)
    _deny("APPROVAL_EXPIRED", broker.consume, stale, token, action)
    _deny("APPROVAL_EXPIRED", broker.approve, stale, action)
    identifier = broker.request(action, 60)["request_id"]
    token = broker.approve(identifier, action)
    broker.revoke(identifier)
    _deny("APPROVAL_REVOKED", broker.consume, identifier, token, action)
    _deny("APPROVAL_REVOKED", broker.approve, identifier, action)
    _deny("APPROVAL_MISSING", broker.revoke, "a" * 32)
    _deny("APPROVAL_ID_INVALID", broker.revoke, "../malicious")
    _deny("APPROVAL_TTL_INVALID", broker.request, action, 301)


def test_concurrent_approval_consumption_allows_exactly_one(tmp_path, action):
    broker = CapabilityBroker(tmp_path)
    identifier = broker.request(action, 60)["request_id"]
    token = broker.approve(identifier, action)

    def consume():
        try:
            broker.consume(identifier, token, action)
        except GraphContractError as exc:
            return exc.code
        return "consumed"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: consume(), range(2)))
    assert sorted(results) == ["APPROVAL_REPLAY", "consumed"]


@pytest.mark.parametrize(
    "overrides",
    [
        {"action": "host.shell"},
        {"grants": ["root"]},
        {"candidate_digest": "not-pinned"},
        {"inputs": {"html": "\ud800"}},
        {"inputs": {"html": "x" * 16_385}},
    ],
)
def test_broker_rejects_untrusted_authority_or_invalid_inputs(action, overrides):
    _deny("APPROVAL_ACTION_INVALID", validate_action, action | overrides)


def test_broker_denies_malformed_desktop_actions():
    note = {"action": "desktop.edit_note", "before_digest": "sha256:" + "a" * 64}
    _deny("NATIVE_NOTE_INVALID", validate_action, note | {"after": "invisible\u202e"})
    _deny("NATIVE_NOTE_INVALID", validate_action, note | {"after": "é" * 3000})
    _deny("APPROVAL_ACTION_INVALID", validate_action, {"action": "desktop.research", "url": []})
