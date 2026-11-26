"""Tetromino definitions for the text-mode Tetris game.

The seven one-sided tetrominoes (I, O, T, J, L, S, Z). Each piece is stored as a
list of rotation states; each state is a list of (row, col) cells relative to the
piece's bounding box origin. Rotation is clockwise.

All rotation states are derived from a single base shape per piece by rotating
the occupied cells clockwise (x, y) -> (y, -x) and normalizing the top/left
offsets to (0, 0). This guarantees that every next state equals a clockwise
rotation of the previous state's occupied cells, preserves four unique
edge-connected cells and correct bounding-box dimensions.
"""

from __future__ import annotations

# ANSI foreground colors (used when the terminal supports color).
COLORS = {
    "I": "\x1b[36m",  # cyan
    "O": "\x1b[33m",  # yellow
    "T": "\x1b[35m",  # magenta
    "J": "\x1b[34m",  # blue
    "L": "\x1b[31m",  # red
    "S": "\x1b[32m",  # green
    "Z": "\x1b[91m",  # bright red
}
RESET = "\x1b[0m"

# Glyphs used to render each piece (filled block).
GLYPH = "\u2588"  # full block

# Base shapes (4 edge-connected cells) per piece.
_BASE = {
    "I": [(0, 0), (0, 1), (0, 2), (0, 3)],
    "O": [(0, 0), (0, 1), (1, 0), (1, 1)],
    "T": [(0, 0), (0, 1), (0, 2), (1, 1)],
    "J": [(0, 0), (0, 1), (0, 2), (1, 0)],
    "L": [(0, 0), (0, 1), (0, 2), (1, 2)],
    "S": [(0, 1), (0, 2), (1, 0), (1, 1)],
    "Z": [(0, 0), (0, 1), (1, 1), (1, 2)],
}


def _rotate_cw(cells):
    """Rotate occupied cells clockwise about the origin, then normalize."""
    rotated = [(c, -r) for (r, c) in cells]
    min_r = min(r for (r, _) in rotated)
    min_c = min(c for (_, c) in rotated)
    return [(r - min_r, c - min_c) for (r, c) in rotated]


def _derive_states(base):
    states = [list(base)]
    for _ in range(3):
        states.append(_rotate_cw(states[-1]))
    return states


# Each piece: list of rotation states (list of (row, col) cells).
_PIECES = {name: _derive_states(base) for name, base in _BASE.items()}

# Bounding-box dimensions per rotation state (rows, cols).
_DIMS = {
    name: [(max(r for (r, _) in state) + 1, max(c for (_, c) in state) + 1) for state in states]
    for name, states in _PIECES.items()
}


class Piece:
    """A tetromino with a position and rotation state."""

    def __init__(self, name, row=0, col=0, rotation=0):
        if name not in _PIECES:
            raise ValueError(f"Unknown piece: {name}")
        self.name = name
        self.row = row
        self.col = col
        self.rotation = rotation % 4

    @property
    def color(self):
        return COLORS[self.name]

    @property
    def cells(self):
        """Absolute (row, col) cells of the piece."""
        return [(self.row + r, self.col + c) for (r, c) in _PIECES[self.name][self.rotation]]

    @property
    def dims(self):
        return _DIMS[self.name][self.rotation]

    def rotate_cw(self):
        self.rotation = (self.rotation + 1) % 4

    def rotate_ccw(self):
        self.rotation = (self.rotation - 1) % 4

    def move(self, dr, dc):
        self.row += dr
        self.col += dc

    def __repr__(self):
        return f"Piece({self.name}, row={self.row}, col={self.col}, rot={self.rotation})"


def all_pieces():
    return list(_PIECES.keys())


def piece_color(name):
    return COLORS[name]


def piece_glyph():
    return GLYPH
