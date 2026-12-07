"""Portable keyboard, steady gravity clock, and exception-safe terminal display.

Adapted during operator recovery from the generated CLI. No third-party packages.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import os
import sys
import time

from .game import Game, gravity_interval
from .render import Renderer

SHOW_CURSOR = "\x1b[?25h"
HIDE_CURSOR = "\x1b[?25l"
CLEAR = "\x1b[2J\x1b[H"
HOME = "\x1b[H"
ARROW_KEYS = {b"H": "up", b"P": "down", b"K": "left", b"M": "right"}


def _read_key_windows(timeout=0.05):
    """Resolve the keyboard at call time, also allowing isolated input tests."""
    try:
        import msvcrt as keyboard
    except ImportError:
        return _read_key_posix(timeout)
    deadline = None if timeout is None else time.monotonic() + max(0, timeout)
    while True:
        if keyboard.kbhit():
            ch = keyboard.getch()
            if ch in (b"\x00", b"\xe0"):
                return ARROW_KEYS.get(keyboard.getch())
            if ch == b"\x03":
                raise KeyboardInterrupt
            if ch == b" ":
                return "space"
            if ch in (b"\r", b"\n"):
                return "enter"
            return ch.decode("utf-8", "ignore").lower() or None
        if deadline is not None and time.monotonic() >= deadline:
            return None
        time.sleep(0.005)


def _read_key_posix(timeout=0.05):
    import select
    ready, _, _ = select.select([sys.stdin], [], [], timeout)
    if not ready:
        return None
    ch = sys.stdin.read(1)
    if ch == "\x03":
        raise KeyboardInterrupt
    if ch == "\x1b":
        suffix = ""
        for _ in range(2):
            ready, _, _ = select.select([sys.stdin], [], [], 0.015)
            if not ready:
                break
            suffix += sys.stdin.read(1)
        return {"[A": "up", "[B": "down", "[C": "right", "[D": "left"}.get(suffix)
    return "space" if ch == " " else "enter" if ch in ("\r", "\n") else ch.lower()


@contextmanager
def _terminal_mode():
    """Enable ANSI on a Windows console or raw keys on a POSIX terminal."""
    if os.name == "nt":
        import ctypes
        kernel = ctypes.windll.kernel32
        kernel.GetStdHandle.restype = ctypes.c_void_p
        handle = kernel.GetStdHandle(-11)
        previous = ctypes.c_uint()
        changed = bool(kernel.GetConsoleMode(ctypes.c_void_p(handle), ctypes.byref(previous)))
        if changed:
            kernel.SetConsoleMode(ctypes.c_void_p(handle), previous.value | 4)
        try:
            yield
        finally:
            if changed:
                kernel.SetConsoleMode(ctypes.c_void_p(handle), previous.value)
    else:
        import termios
        import tty
        descriptor = sys.stdin.fileno()
        previous = termios.tcgetattr(descriptor)
        try:
            tty.setcbreak(descriptor)
            yield
        finally:
            termios.tcsetattr(descriptor, termios.TCSADRAIN, previous)


def _puts(text):
    sys.stdout.write(text)
    sys.stdout.flush()


def _draw(game, renderer):
    """Draw a complete rectangular frame, leaving its content within 80x30."""
    frame = renderer.render_full_screen(
        game.board, None if game.game_over else game.current,
        game.ghost_piece(), game.score, game.level, game.lines_cleared,
        game.next_piece, game.paused, game.game_over,
    )
    _puts(frame + "\n")


def run_game(game, renderer, read_key, max_frames=None):
    """Run gameplay directly; startup menu belongs to main, not this test seam."""
    last_gravity = time.monotonic()
    frames = 0
    try:
        _puts(HIDE_CURSOR + CLEAR)
        while max_frames is None or frames < max_frames:
            _puts(HOME)
            _draw(game, renderer)
            _puts("\x1b[J")
            frames += 1
            if max_frames is not None and frames >= max_frames:
                break
            interval = gravity_interval(game.level)
            timeout = 0.05 if game.paused or game.game_over else min(
                0.05, max(0, interval - (time.monotonic() - last_gravity)))
            key = read_key(timeout)
            if key == "q":
                break
            if key == "r":
                game.restart()
                last_gravity = time.monotonic()
                continue
            if key == "p":
                game.toggle_pause()
                last_gravity = time.monotonic()
                continue
            if game.paused or game.game_over:
                continue
            actions = {"left": game.move_left, "right": game.move_right,
                       "up": game.rotate_cw, "x": game.rotate_cw,
                       "z": game.rotate_ccw, "down": game.soft_drop,
                       "space": game.hard_drop}
            if key in actions:
                actions[key]()
                if key in ("space", "down"):
                    last_gravity = time.monotonic()
            if time.monotonic() - last_gravity >= interval:
                game.gravity_step()
                last_gravity = time.monotonic()
        return 0
    finally:
        _puts(SHOW_CURSOR)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Colorful command-line Tetris")
    parser.add_argument("--seed", type=int, help="Repeatable seven-bag sequence")
    parser.add_argument("--no-color", action="store_true", help="Plain block colors")
    args = parser.parse_args(argv)
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        print("Tetris needs an interactive terminal. Open a console and run python -m tetris.", file=sys.stderr)
        return 2
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    renderer = Renderer(not args.no_color)
    try:
        with _terminal_mode():
            _puts(CLEAR + renderer.render_title() + "\n")
            if _read_key_windows(None) == "q":
                return 0
            return run_game(Game(seed=args.seed), renderer, _read_key_windows)
    except KeyboardInterrupt:
        return 130
    finally:
        _puts(SHOW_CURSOR)


if __name__ == "__main__":
    raise SystemExit(main())
