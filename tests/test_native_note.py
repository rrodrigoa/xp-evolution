from pathlib import Path
from types import SimpleNamespace

import pytest

from xp_libs_evolver.broker import CapabilityBroker
from xp_libs_evolver.graph import GraphContractError
from xp_libs_evolver.native_note import commit_note, note_action, open_note


@pytest.mark.parametrize("raw", [b"x" * 4097, b"\xff", "invisible\u202e".encode()])
def test_native_note_rejects_out_of_policy_existing_content(tmp_path, raw):
    path = tmp_path / "temporary-note.txt"
    path.write_bytes(raw)
    with pytest.raises(GraphContractError) as denied:
        open_note(tmp_path)
    assert denied.value.code == "NATIVE_NOTE_INVALID"
    assert path.read_bytes() == raw


def test_native_note_rejects_unsupported_os_and_redirected_lock(tmp_path, monkeypatch):
    with monkeypatch.context() as patch:
        patch.setattr("xp_libs_evolver.native_note.os", SimpleNamespace(name="unknown"))
        with pytest.raises(GraphContractError) as denied:
            open_note(tmp_path)
        assert denied.value.code == "NATIVE_UNSUPPORTED"
    with monkeypatch.context() as patch:
        patch.setattr(Path, "is_symlink", lambda p: p == tmp_path)
        with pytest.raises(GraphContractError) as redirected:
            open_note(tmp_path)
        assert redirected.value.code == "NATIVE_SCOPE_DENIED"
    note = open_note(tmp_path)
    action = note_action(note["digest"], "new contents")
    identifier = CapabilityBroker(tmp_path).request(action, 30)["request_id"]
    original = Path.is_symlink
    monkeypatch.setattr(
        Path, "is_symlink", lambda p: p.name == "native-note-lock.sqlite3" or original(p)
    )
    with pytest.raises(GraphContractError) as failed:
        commit_note(tmp_path, identifier, action)
    assert failed.value.code == "NATIVE_SCOPE_DENIED"
    assert Path(note["path"]).read_text() == note["text"]
