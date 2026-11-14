"""Read and atomically edit the app-owned temporary note through exact approval."""

import hashlib
import os
import sqlite3
import stat
from contextlib import closing
from pathlib import Path
from tempfile import NamedTemporaryFile

from xp_libs_evolver.broker import CapabilityBroker, NoteAction, validate_note_action
from xp_libs_evolver.graph import GraphContractError

_NAME = "temporary-note.txt"
_INITIAL = b"XP Evolutions temporary note\nStatus: draft\n"


def _path(workspace: Path) -> Path:
    if os.name not in ("nt", "posix"):
        raise GraphContractError(
            "NATIVE_UNSUPPORTED", "The temporary note is unavailable on this OS"
        )
    if workspace.is_symlink() or workspace.is_junction():
        raise GraphContractError("NATIVE_SCOPE_DENIED", "The note workspace cannot be redirected")
    return workspace / _NAME


def _snapshot(path: Path) -> dict[str, str]:
    initial = path.lstat()
    if (
        not stat.S_ISREG(initial.st_mode)
        or initial.st_nlink != 1
        or getattr(initial, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    ):
        raise GraphContractError(
            "NATIVE_SCOPE_DENIED", "Only the app-owned regular note may be read"
        )
    with path.open("rb") as stream:
        current = os.fstat(stream.fileno())
        if (current.st_dev, current.st_ino, current.st_nlink) != (
            initial.st_dev,
            initial.st_ino,
            1,
        ):
            raise GraphContractError("NATIVE_SCOPE_DENIED", "The note changed during file open")
        raw = stream.read(4097)
    try:
        if len(raw) > 4096:
            raise ValueError("Size")
        text = raw.decode("utf-8")
        if any(not ch.isprintable() and ch not in "\n\r\t" for ch in text):
            raise ValueError("Control characters")
    except ValueError as exc:
        raise GraphContractError(
            "NATIVE_NOTE_INVALID", "Expected printable UTF-8 text up to 4 KiB"
        ) from exc
    return {"path": str(path), "text": text, "digest": "sha256:" + hashlib.sha256(raw).hexdigest()}


def open_note(workspace: Path) -> dict[str, str]:
    path = _path(workspace)
    workspace.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("xb") as stream:
            stream.write(_INITIAL)
    except FileExistsError:
        pass
    return _snapshot(path)


def note_action(before_digest: object, after: object) -> NoteAction:
    return validate_note_action(
        {"action": "desktop.edit_note", "before_digest": before_digest, "after": after}
    )


def review_note(workspace: Path, action: NoteAction) -> dict[str, str]:
    before = _snapshot(_path(workspace))
    if before["digest"] != action["before_digest"]:
        raise GraphContractError(
            "NATIVE_NOTE_STALE", "Read the changed note before requesting an edit"
        )
    return before


def commit_note(workspace: Path, identifier: str, action: NoteAction) -> dict[str, str]:
    path = _path(workspace)
    lock = workspace / "native-note-lock.sqlite3"
    if lock.is_symlink() or lock.is_junction():
        raise GraphContractError("NATIVE_SCOPE_DENIED", "The note lock cannot be redirected")
    broker = CapabilityBroker(workspace)
    with closing(sqlite3.connect(lock, timeout=2)) as guard, guard:
        guard.execute("BEGIN IMMEDIATE")
        review_note(workspace, action)
        staged: Path | None = None
        try:
            with NamedTemporaryFile(dir=workspace, prefix="note-", delete=False) as stream:
                staged = Path(stream.name)
                stream.write(action["after"].encode("utf-8"))
                stream.flush()
                os.fsync(stream.fileno())
            token = broker.approve(identifier, action)
            broker.consume(identifier, token, action)
            review_note(workspace, action)
            os.replace(staged, path)
        finally:
            if staged is not None:
                staged.unlink(missing_ok=True)
    return _snapshot(path)
