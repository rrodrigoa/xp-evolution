"""Read-only Windows project grants with pinned, non-reparse file handles."""

import ctypes as c
import os
import re
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from ctypes import wintypes as w
from functools import lru_cache
from pathlib import Path
from typing import Any

from xp_libs_evolver.graph import GraphContractError

_DIRECTORY = 0x10
_DENIED_ATTRIBUTES = 0x2 | 0x4 | 0x4000 | 0x1000 | 0x400
_TEXT_TYPES = {".py", ".pyi", ".md", ".txt", ".toml", ".json", ".yaml", ".yml", ".ini", ".cfg"}
_RESERVED = re.compile(r"(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)", re.I)
_PRIVATE = re.compile(
    r"(^|[._ -])(secret[s]?|credential[s]?|token[s]?|password[s]?)([._ -]|$)", re.I
)
_EXCLUDED = {"appdata", "node_modules", "__pycache__", "windows", "programdata"}
_MAX_BYTES = 32_768


def _denied() -> GraphContractError:
    return GraphContractError("FILES_DENIED", "Select a regular file or folder inside the grant")


def _component(name: str) -> bool:
    return (
        bool(name)
        and not name.startswith(".")
        and not name.endswith((".", " "))
        and not any(ord(ch) < 32 or ch in '<>:"/\\|?*' for ch in name)
        and name.casefold() not in _EXCLUDED
        and not _RESERVED.match(name)
        and not _PRIVATE.search(name)
    )


class _Info(c.Structure):
    _fields_ = [
        ("attributes", w.DWORD),
        ("created", w.FILETIME),
        ("access", w.FILETIME),
        ("written", w.FILETIME),
        ("volume", w.DWORD),
        ("size_high", w.DWORD),
        ("size_low", w.DWORD),
        ("links", w.DWORD),
        ("index_high", w.DWORD),
        ("index_low", w.DWORD),
    ]

    def identity(self) -> str:
        return f"{self.volume:08x}:{self.index_high:08x}{self.index_low:08x}"


@lru_cache(maxsize=1)
def _kernel() -> Any:
    if os.name != "nt":
        raise GraphContractError("FILES_UNSUPPORTED", "Folder inspection requires Windows")
    dll = c.WinDLL("kernel32", use_last_error=True)
    signatures = {
        "CreateFileW": (
            w.HANDLE,
            [w.LPCWSTR, w.DWORD, w.DWORD, c.c_void_p, w.DWORD, w.DWORD, w.HANDLE],
        ),
        "GetFileInformationByHandle": (w.BOOL, [w.HANDLE, c.POINTER(_Info)]),
        "GetFinalPathNameByHandleW": (w.DWORD, [w.HANDLE, w.LPWSTR, w.DWORD, w.DWORD]),
        "GetDriveTypeW": (w.UINT, [w.LPCWSTR]),
        "GetVolumeInformationByHandleW": (
            w.BOOL,
            [w.HANDLE, w.LPWSTR, w.DWORD, c.c_void_p, c.c_void_p, c.c_void_p, w.LPWSTR, w.DWORD],
        ),
        "ReadFile": (w.BOOL, [w.HANDLE, c.c_void_p, w.DWORD, c.POINTER(w.DWORD), c.c_void_p]),
        "CloseHandle": (w.BOOL, [w.HANDLE]),
    }
    for name, (result, arguments) in signatures.items():
        function = getattr(dll, name)
        function.restype, function.argtypes = result, arguments
    return dll


@contextmanager
def _open(path: Path, *, directory: bool) -> Iterator[tuple[int, _Info]]:
    kernel = _kernel()
    # Share read only. Keep every ancestor open until inspection is finished.
    handle = kernel.CreateFileW(str(path), 0x80000000, 1, None, 3, 0x02200000, None)
    if handle is None or handle == c.c_void_p(-1).value:
        raise _denied()
    try:
        info = _Info()
        if not kernel.GetFileInformationByHandle(handle, c.byref(info)):
            raise _denied()
        if info.attributes & _DENIED_ATTRIBUTES or bool(info.attributes & _DIRECTORY) != directory:
            raise _denied()
        target = c.create_unicode_buffer(512)
        count = kernel.GetFinalPathNameByHandleW(handle, target, len(target), 0)
        if not 0 < count < len(target) or target.value[4:].casefold() != str(path).casefold():
            raise _denied()
        yield handle, info
    finally:
        kernel.CloseHandle(handle)


def _root(value: str) -> Path:
    _kernel()
    cleaned = value.replace("/", "\\")
    if len(cleaned) > 220 or not re.fullmatch(r"[A-Za-z]:\\.+", cleaned):
        raise _denied()
    if not all(_component(part) for part in cleaned[3:].split("\\")):
        raise _denied()
    path = Path(cleaned)
    home = Path.home()
    if path == home or path in home.parents or _kernel().GetDriveTypeW(path.anchor) != 3:
        raise _denied()
    return path


@contextmanager
def _pinned(root: Path) -> Iterator[_Info]:
    with ExitStack() as stack:
        # The volume root is often marked hidden/system. Inspect the filesystem
        # via its first child, then pin each named ancestor on that volume.
        for folder in reversed(root.parents[:-1]):
            stack.enter_context(_open(folder, directory=True))
        handle, info = stack.enter_context(_open(root, directory=True))
        filesystem = c.create_unicode_buffer(32)
        if (
            not _kernel().GetVolumeInformationByHandleW(
                handle, None, 0, None, None, None, filesystem, len(filesystem)
            )
            or filesystem.value != "NTFS"
        ):
            raise _denied()
        yield info


def grant(path: str) -> tuple[str, str]:
    root = _root(path)
    with _pinned(root) as info:
        return str(root), info.identity()


def inspect(root_path: str, identity: str, relative: str, *, file: bool) -> dict[str, object]:
    root = _root(root_path)
    parts = relative.split("/") if relative else []
    if len(parts) > 12 or not all(_component(part) for part in parts):
        raise _denied()
    if len(str(root.joinpath(*parts))) > 240:
        raise _denied()
    with _pinned(root) as root_info, ExitStack() as stack:
        if root_info.identity() != identity:
            raise _denied()
        target = root
        for part in parts[:-1] if file else parts:
            target /= part
            _, info = stack.enter_context(_open(target, directory=True))
            if info.volume != root_info.volume:
                raise _denied()
        if file:
            if not parts or Path(parts[-1]).suffix.lower() not in _TEXT_TYPES:
                raise _denied()
            target /= parts[-1]
            handle, info = stack.enter_context(_open(target, directory=False))
            if info.links != 1 or info.volume != root_info.volume:
                raise _denied()
            return {"text": _read(handle, info), "path": relative}
        return _list(target, relative)


def _read(handle: int, info: _Info) -> str:
    if info.size_high or info.size_low > _MAX_BYTES:
        raise GraphContractError("FILES_SIZE", "Preview limit is 32 KiB")
    data = c.create_string_buffer(_MAX_BYTES + 1)
    count = w.DWORD()
    if not _kernel().ReadFile(handle, data, len(data), c.byref(count), None):
        raise _denied()
    if count.value > _MAX_BYTES:
        raise GraphContractError("FILES_SIZE", "Preview limit is 32 KiB")
    try:
        text = data.raw[: count.value].decode("utf-8-sig")
        if any(not ch.isprintable() and ch not in "\r\n\t" for ch in text):
            raise ValueError
        return text
    except ValueError as exc:
        raise GraphContractError("FILES_TEXT", "Preview requires UTF-8 text") from exc


def _list(path: Path, relative: str) -> dict[str, object]:
    items: list[dict[str, object]] = []
    truncated = False
    with os.scandir(path) as entries:
        for count, entry in enumerate(entries):
            if count >= 500 or len(items) >= 100:
                truncated = True
                break
            if not _component(entry.name):
                continue
            details = entry.stat(follow_symlinks=False)
            if details.st_file_attributes & _DENIED_ATTRIBUTES:
                continue
            directory = bool(details.st_file_attributes & _DIRECTORY)
            if directory or Path(entry.name).suffix.lower() in _TEXT_TYPES:
                items.append({"name": entry.name, "directory": directory})
    return {
        "items": sorted(items, key=lambda item: str(item["name"]).casefold()),
        "path": relative,
        "truncated": truncated,
    }
