"""Pure Tetris game logic. No I/O here so it can be tested headless."""

from __future__ import annotations

import random
from typing import List, Optional, Tuple

WIDTH = 10
HEIGHT = 20

# Canonical tetromino shapes in clockwise quarter-turn order (rows x cols).
# Each shape is stored as (row, col) offsets relative to its bounding box.
SHAPES = {
    "I": [(0, 0), (0, 1), (0, 2), (0, 3)],
    "O": [(0, 0), (0, 1), (1, 0), (1, 1)],
    "T": [(0, 0), (0, 1), (0, 2), (1, 1)],
    "S": [(0, 1), (0, 2), (1, 0), (1, 1)],
    "Z": [(0, 0), (0, 1), (1, 1), (1, 2)],
    "J": [(0, 0), (1, 0), (2, 0), (2, 1)],
    "L": [(0, 1), (1, 1), (2, 0), (2, 1)],
}

COLORS = {
    "I": "#00e5ff",
    "O": "#ffea00",
    "T": "#c77dff",
    "S": "#4ade80",
    "Z": "#fb7185",
    "J": "#60a5fa",
    "L": "#fb923c",
}

# Standard line clear scoring (rows * level).
LINE_SCORES = {1: 100, 2: 300, 3: 500, 4: 800}

# Seven-bag: reproducible seeded draw of all 7 tetrominoes.
SEVEN_BAG = ["I", "O", "T", "S", "Z", "J", "L"]


def all_pieces() -> List[str]:
    """Return the names of all seven tetrominoes."""
    return ["I", "O", "T", "S", "Z", "J", "L"]


def _normalize(cells: List[Tuple[int, int]]) -> List[Tuple[int, int]]:
    min_row = min(r for (r, c) in cells)
    min_col = min(c for (r, c) in cells)
    return [(r - min_row, c - min_col) for (r, c) in cells]


def _rotate(cells: List[Tuple[int, int]]) -> List[Tuple[int, int]]:
    """Clockwise quarter turn around the origin, then renormalize."""
    turned = [(c, -r) for (r, c) in cells]
    return _normalize(turned)


def _rotations(name: str) -> List[List[Tuple[int, int]]]:
    seen = set()
    rotations = []
    current = list(SHAPES[name])
    for _ in range(4):
        key = tuple(sorted(current))
        if key in seen:
            break
        seen.add(key)
        rotations.append(list(current))
        current = _rotate(current)
    return rotations


def _piece_dims(cells: List[Tuple[int, int]]) -> Tuple[int, int]:
    height = max(r for (r, c) in cells) + 1
    width = max(c for (r, c) in cells) + 1
    return (height, width)


class Piece:
    """A tetromino with a name and mutable (row, col, rotation) position."""

    def __init__(self, name: str, row: int = 0, col: int = 0, rotation: int = 0):
        if name not in SHAPES:
            raise ValueError(f"unknown tetromino: {name!r}")
        self.name = name
        self.row = row
        self.col = col
        self.rotation = rotation % len(_rotations(name))

    @property
    def cells(self) -> List[Tuple[int, int]]:
        cells = _rotations(self.name)[self.rotation]
        return [(self.row + r, self.col + c) for (r, c) in cells]

    @property
    def dims(self) -> Tuple[int, int]:
        return _piece_dims(_rotations(self.name)[self.rotation])

    def move(self, delta_row: int, delta_col: int) -> None:
        self.row += delta_row
        self.col += delta_col

    def rotate(self, clockwise: bool = True) -> None:
        n = len(_rotations(self.name))
        delta = 1 if clockwise else -1
        self.rotation = (self.rotation + delta) % n

    def copy(self) -> "Piece":
        return Piece(self.name, self.row, self.col, self.rotation)


class Board:
    """A 10x20 grid of absolute cells. Empty cells are None."""

    def __init__(self, width: int = WIDTH, height: int = HEIGHT):
        self.width = width
        self.height = height
        self.grid: List[List[Optional[str]]] = [[None] * width for _ in range(height)]

    def collides(self, piece: Piece) -> bool:
        for (row, col) in piece.cells:
            if col < 0 or col >= self.width or row >= self.height:
                return True
            if row >= 0 and self.grid[row][col] is not None:
                return True
        return False

    def place(self, piece: Piece) -> None:
        for (row, col) in piece.cells:
            if 0 <= row < self.height and 0 <= col < self.width:
                self.grid[row][col] = piece.name

    def clear_lines(self) -> int:
        kept = [row for row in self.grid if any(cell is None for cell in row)]
        cleared = self.height - len(kept)
        if cleared:
            new_rows = [[None] * self.width for _ in range(cleared)]
            self.grid = new_rows + kept
        return cleared

    def reset(self) -> None:
        self.grid = [[None] * self.width for _ in range(self.height)]

    def is_empty(self) -> bool:
        return all(cell is None for row in self.grid for cell in row)

    def score_for_lines(self, count: int, level: int) -> int:
        return LINE_SCORES.get(count, 0) * level


def gravity_interval(level: int) -> float:
    """Return bounded positive non-increasing seconds for the given level."""
    return max(0.05, 0.8 - (max(1, level) - 1) * 0.08)


class Game:
    """Text-mode Tetris game state. All methods are pure (no I/O)."""

    def __init__(self, seed=None):
        self._seed = seed
        self.board = Board()
        self.current: Optional[Piece] = None
        self.score = 0
        self.level = 1
        self.lines_cleared = 0
        self.paused = False
        self.game_over = False
        self._rng = random.Random(seed)
        self._bag: List[str] = []
        self.next_piece: str = self._draw_piece()
        self._spawn_next()

    # --- drawing / spawning -------------------------------------------------

    def _draw_piece(self) -> str:
        """Draw the next tetromino name from a reproducible seven-bag."""
        if not self._bag:
            self._bag = SEVEN_BAG[:]
            self._rng.shuffle(self._bag)
        return self._bag.pop()

    def _spawn_next(self) -> None:
        name = self.next_piece
        self.next_piece = self._draw_piece()
        rotations = _rotations(name)
        # Spawn in the top visible area so it is darted above the board.
        height, width = _piece_dims(rotations[0])
        col = (WIDTH - width) // 2
        row = max(0, -height + 1)
        piece = Piece(name, row, col, 0)
        self.current = piece
        if self.board.collides(piece):
            self.game_over = True
            return

    # --- movement helpers ---------------------------------------------------

    def _can_move(self, piece: Piece, delta_row: int, delta_col: int) -> bool:
        test = piece.copy()
        test.row += delta_row
        test.col += delta_col
        return not self.board.collides(test)

    def _lock_current(self) -> None:
        if self.current is None:
            return
        self.board.place(self.current)
        if any(row < 0 for row, _ in self.current.cells):
            self.game_over = True
            return
        cleared = self.board.clear_lines()
        if cleared:
            self.lines_cleared += cleared
            self.score += self.board.score_for_lines(cleared, self.level)
            self.level = self.lines_cleared // 10 + 1
        self._spawn_next()

    def _gameplay_allowed(self) -> bool:
        return (not self.paused) and (not self.game_over) and (self.current is not None)

    # --- public movement / actions ------------------------------------------

    def move_left(self) -> bool:
        if not self._gameplay_allowed():
            return False
        if self._can_move(self.current, 0, -1):
            self.current.col -= 1
            return True
        return False

    def move_right(self) -> bool:
        if not self._gameplay_allowed():
            return False
        if self._can_move(self.current, 0, 1):
            self.current.col += 1
            return True
        return False

    def _try_rotate(self, clockwise: bool) -> bool:
        if not self._gameplay_allowed():
            return False
        piece = self.current
        old_row, old_col, old_rotation = piece.row, piece.col, piece.rotation
        piece.rotate(clockwise=clockwise)
        for dr, dc in ((0, 0), (0, -1), (0, 1), (-1, 0), (1, 0), (0, -2), (0, 2)):
            piece.row, piece.col = old_row + dr, old_col + dc
            if not self.board.collides(piece):
                return True
        piece.row, piece.col, piece.rotation = old_row, old_col, old_rotation
        return False

    def rotate_cw(self) -> bool:
        return self._try_rotate(True)

    def rotate_ccw(self) -> bool:
        return self._try_rotate(False)

    def soft_drop(self) -> bool:
        if not self._gameplay_allowed():
            return False
        if not self._can_move(self.current, 1, 0):
            self._lock_current()
            return False
        self.current.row += 1
        self.score += 1
        if not self._can_move(self.current, 1, 0):
            self._lock_current()
        return True

    def hard_drop(self) -> int:
        if not self._gameplay_allowed():
            return 0
        piece = self.current
        drop = 0
        while self._can_move(piece, 1, 0):
            piece.row += 1
            drop += 1
        self.score += drop * 2
        self._lock_current()
        return drop

    def gravity_step(self) -> bool:
        if not self._gameplay_allowed():
            return False
        if not self._can_move(self.current, 1, 0):
            self._lock_current()
            return True
        self.current.row += 1
        return False

    def ghost_piece(self):
        """Return a Piece the same as current, moved to the lowest clear row."""
        if self.current is None or self.game_over:
            return None
        ghost = self.current.copy()
        while self._can_move(ghost, 1, 0):
            ghost.row += 1
        return ghost

    def toggle_pause(self) -> bool:
        if self.game_over:
            return False
        self.paused = not self.paused
        return self.paused

    def restart(self) -> None:
        self.__init__(self._seed)

    # --- helpers used by renderers / tests ------------------------------------

    def _draw_shape(self) -> str:
        return self.next_piece

    def get_rotations_for_current(self) -> List[List[Tuple[int, int]]]:
        if self.current is None:
            return []
        return _rotations(self.current.name)

    def gravity_interval_for(self) -> float:
        return gravity_interval(self.level)

    # Convenience alias for renderers/tests.
    def board_cells(self) -> List[List[Optional[str]]]:
        return self.board.grid

    def next_preview(self) -> List[List[Optional[str]]]:
        shape = self.next_piece
        rotations = _rotations(shape)[0]
        width = max(c for (r, c) in rotations) + 1
        height = max(r for (r, c) in rotations) + 1
        grid = [[None] * width for _ in range(height)]
        for (r, c) in rotations:
            grid[r][c] = shape
        return grid

    def active_cells(self) -> List[Tuple[int, int]]:
        if self.current is None:
            return []
        return self.current.cells

    def next_shape_name(self) -> str:
        return self.next_piece

    def gravity_interval_for_level(self, level: Optional[int] = None) -> float:
        return gravity_interval(level if level is not None else self.level)
