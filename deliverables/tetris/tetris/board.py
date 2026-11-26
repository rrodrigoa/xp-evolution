"""Board state, collision detection, line clearing and scoring."""

from __future__ import annotations

from .pieces import Piece

WIDTH = 10
HEIGHT = 20

# Standard scoring (points per line, multiplied by level).
LINE_SCORES = {1: 100, 2: 300, 3: 500, 4: 800}


class Board:
    def __init__(self, width=WIDTH, height=HEIGHT):
        self.width = width
        self.height = height
        self.grid = [[None for _ in range(width)] for _ in range(height)]

    def reset(self):
        self.grid = [[None for _ in range(self.width)] for _ in range(self.height)]

    def is_empty(self):
        return all(cell is None for row in self.grid for cell in row)

    def collides(self, piece):
        """Return True if the piece's cells overlap the board edge or a filled cell."""
        for (r, c) in piece.cells:
            if c < 0 or c >= self.width or r >= self.height:
                return True
            if r >= 0 and self.grid[r][c] is not None:
                return True
        return False

    def place(self, piece):
        """Write the piece into the grid. Assumes no collision."""
        for (r, c) in piece.cells:
            if 0 <= r < self.height and 0 <= c < self.width:
                self.grid[r][c] = piece.name

    def clear_lines(self):
        """Remove full lines and return the number of lines cleared.

        Builds surviving rows first (preserving their order) and prepends
        the correct number of new independent empty rows.
        """
        full = set(i for i, row in enumerate(self.grid) if all(cell is not None for cell in row))
        if not full:
            return 0
        surviving = [list(row) for i, row in enumerate(self.grid) if i not in full]
        new_rows = [[None for _ in range(self.width)] for _ in range(len(full))]
        self.grid = new_rows + surviving
        return len(full)

    def is_game_over(self):
        """Return True if any cell in the top row is filled."""
        return any(cell is not None for cell in self.grid[0])

    def height_of_column(self, col):
        for r in range(self.height):
            if self.grid[r][col] is not None:
                return self.height - r
        return 0

    def max_height(self):
        return max((self.height_of_column(c) for c in range(self.width)), default=0)

    def score_for_lines(self, lines, level):
        """Return points awarded for clearing `lines` lines at `level`."""
        if lines <= 0:
            return 0
        base = LINE_SCORES.get(lines, 0)
        return base * level

    def __repr__(self):
        return f"Board({self.width}x{self.height}, max_height={self.max_height()})"
