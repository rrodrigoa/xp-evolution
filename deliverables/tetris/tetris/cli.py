"""Command-line entry point for the text-mode Tetris game.

The portable game loop lives in `run_game`; platform-specific keyboard input
lives in `_read_key` (and its per-platform helpers). This keeps the game logic
and rendering separate from the OS-specific key handling.
"""

from __future__ import annotations

import re
import sys
import time

from .game import Game, gravity_interval
from .render import Renderer

# ANSI escape sequences for the terminal.
CLEAR = "\x1b[2J\x1b[H"
HIDE_CURSOR = "\x1b[?25l"
SHOW_CURSOR = "\x1b[?25h"

_ANSI_RE = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")


def _visible_width(text):
    return len(_ANSI_RE.sub("", text))


def _pad(text, width):
    vis = _visible_width(text)
    if vis >= width:
        return text
    return text + " " * (width - vis)


# -- keyboard input ----------------------------------------------------------

def _read_key_windows(timeout):
    """Read a key on Windows using msvcrt (non-blocking with timeout)."""
    import msvcrt

    start = time.monotonic()
    while time.monotonic() - start < timeout:
        if msvcrt.kbhit():
            ch = msvcrt.getch()
            if ch in (b"\x00", b"\xe0"):
                # Extended key: read the second byte.
                ch2 = msvcrt.getch()
                return {
                    b"H": "up",
                    b"P": "down",
                    b"K": "left",
                    b"M": "right",
                }.get(ch2, "other")
            try:
                key = ch.decode("utf-8", "ignore").lower()
            except Exception:
                return "other"
            if key == " ":
                return "space"
            return key
        time.sleep(0.01)
    return None


def _read_key_posix(timeout):
    """Read a key on POSIX using select + termios (non-blocking with timeout)."""
    import select
    import termios
    import tty

    fd = sys.stdin.fileno()
    old = termios.tcgetattr(fd)
    try:
        tty.setcbreak(fd)
        start = time.monotonic()
        while time.monotonic() - start < timeout:
            r, _, _ = select.select([sys.stdin], [], [], 0.01)
            if r:
                ch = sys.stdin.read(1)
                if ch == "\x1b":
                    # Escape sequence: read the next bytes.
                    seq = ""
                    for _ in range(2):
                        r2, _, _ = select.select([sys.stdin], [], [], 0.05)
                        if not r2:
                            break
                        seq += sys.stdin.read(1)
                    if seq in ("[A", "OA"):
                        return "up"
                    if seq in ("[B", "OB"):
                        return "down"
                    if seq in ("[C", "OC"):
                        return "right"
                    if seq in ("[D", "OD"):
                        return "left"
                    return "other"
                if ch == " ":
                    return "space"
                return ch.lower()
        return None
    finally:
        termios.tcsetattr(fd, termios.TCSADRAIN, old)


def _read_key(timeout):
    """Read a single keypress, waiting up to `timeout` seconds.

    Returns the key character (lowercased) or a special token like
    'up', 'down', 'left', 'right', 'space', or None on timeout.
    """
    if sys.platform.startswith("win"):
        return _read_key_windows(timeout)
    return _read_key_posix(timeout)


# -- drawing -----------------------------------------------------------------

def _draw(game, renderer):
    """Render the current frame to stdout.

    The frame is a side-by-side layout: the full 20-row board box on the left,
    and beside it the HUD, next-piece preview, status and readable controls.
    Every frame fits in 30 rows and 80 visible columns (ANSI escapes excluded).
    """
    board_text = renderer.render_board(game.board, game.current, game.ghost_piece())
    board_lines = board_text.splitlines()
    board_width = max((_visible_width(line) for line in board_lines), default=0)

    hud_text = renderer.render_hud(game.score, game.level, game.lines_cleared, game.lines_to_next_level())
    next_text = renderer.render_next(game.next_piece)

    right = [renderer.render_title().split("\n")[2]]  # the big 'T E T R I S' line
    right += hud_text.splitlines()
    right.append("")
    right += next_text.splitlines()
    right.append("")
    if game.paused:
        right += renderer.render_paused().splitlines()
    elif game.game_over:
        right += renderer.render_game_over(game.score, game.level, game.lines_cleared).splitlines()
    right.append("")
    right += [
        "Controls:",
        "  Arrows / AD   move",
        "  Up / X        rotate CW",
        "  Z             rotate CCW",
        "  Down / S      soft drop",
        "  Space         hard drop",
        "  P             pause",
        "  R             restart",
        "  Q             quit",
    ]
    right_width = max((_visible_width(line) for line in right), default=0)

    rows = max(len(board_lines), len(right))
    out_lines = []
    for i in range(rows):
        board_line = board_lines[i] if i < len(board_lines) else ""
        right_line = right[i] if i < len(right) else ""
        out_lines.append(_pad(board_line, board_width) + "  " + right_line)

    # Rewrite one complete frame without a clear-screen flash or a final newline
    # that would scroll a frame occupying the terminal's last row.
    text = "\x1b[H" + "\n".join(line + "\x1b[K" for line in out_lines) + "\x1b[J"
    print(text, end="", flush=True)


# -- game loop ----------------------------------------------------------------

def run_game(game=None, renderer=None, input_reader=None, max_frames=None):
    """Run the portable game loop.

    `input_reader(timeout)` returns a key token or None on timeout.
    `max_frames` is a safety bound for tests (None = unlimited).
    Returns the final game state.
    """
    if game is None:
        game = Game()
    if renderer is None:
        renderer = Renderer()
    if input_reader is None:
        input_reader = _read_key

    print(HIDE_CURSOR, end="")
    try:
        frames = 0
        last_gravity = time.monotonic()
        while True:
            _draw(game, renderer)
            if game.game_over:
                # Wait for R or Q.
                key = input_reader(0.1)
                if key in ("q", "quit"):
                    break
                if key == "r":
                    game.restart()
                    last_gravity = time.monotonic()
                    continue
                frames += 1
                if max_frames is not None and frames >= max_frames:
                    break
                continue

            key = input_reader(0.05)
            if key is not None:
                if key in ("q", "quit"):
                    break
                if key == "r":
                    game.restart()
                    last_gravity = time.monotonic()
                    continue
                if key == "p":
                    was_paused = game.paused
                    game.toggle_pause()
                    # Paused time must not count as gravity time.
                    if not was_paused and game.paused:
                        last_gravity = time.monotonic()
                    elif was_paused and not game.paused:
                        last_gravity = time.monotonic()
                    continue
                if not game.paused:
                    if key in ("left", "a"):
                        game.move_left()
                    elif key in ("right", "d"):
                        game.move_right()
                    elif key in ("up", "x"):
                        game.rotate_cw()
                    elif key == "z":
                        game.rotate_ccw()
                    elif key in ("down", "s"):
                        game.soft_drop()
                    elif key == "space":
                        game.hard_drop()

            # Gravity.
            now = time.monotonic()
            if not game.paused and now - last_gravity >= gravity_interval(game.level):
                game.gravity_step()
                last_gravity = now

            frames += 1
            if max_frames is not None and frames >= max_frames:
                break
    finally:
        print(SHOW_CURSOR, end="")
    return game


def main():
    """Entry point: run the game interactively."""
    game = Game()
    renderer = Renderer()
    print(renderer.render_title())
    input_reader = _read_key
    # Wait for any key to start.
    while input_reader(0.1) is None:
        pass
    run_game(game, renderer, input_reader)


if __name__ == "__main__":
    main()
