"""Text-mode rendering for the Tetris game.

Produces a colored, box-drawn board with a HUD (score/level/lines), a next-piece
preview, and title/game-over screens. ANSI colors are used when the terminal
supports them; otherwise a plain fallback is used. Styles are never embedded in
plain-renderer text.
"""

from __future__ import annotations

import sys

from .pieces import COLORS, RESET, GLYPH

# Box-drawing characters (safe in most modern terminals).
TL, TR, BL, BR = "\u250c", "\u2510", "\u2514", "\u2518"
H, V = "\u2500", "\u2502"

# ANSI styles.
BOLD = "\x1b[1m"
DIM = "\x1b[2m"
CYAN = "\x1b[36m"
YELLOW = "\x1b[33m"
GREEN = "\x1b[32m"
MAGENTA = "\x1b[35m"
WHITE = "\x1b[97m"

# Ghost-cell glyph (light shade), doubled to match the 2-char cell width.
GHOST_GLYPH = "\u2591" * 2


def supports_color():
    if not hasattr(sys.stdout, "isatty"):
        return False
    return sys.stdout.isatty()


class Renderer:
    def __init__(self, use_color=None):
        self.use_color = supports_color() if use_color is None else use_color

    def _c(self, color, text):
        if not self.use_color:
            return text
        return f"{color}{text}{RESET}"

    def _cell(self, name):
        if name is None:
            return " "
        return self._c(COLORS[name], GLYPH)

    def _border(self, width):
        return self._c(CYAN, TL + H * width + TR)

    def _bottom(self, width):
        return self._c(CYAN, BL + H * width + BR)

    def _row(self, cells, width):
        body = "".join(cells)
        return self._c(CYAN, V) + body + self._c(CYAN, V)

    def render_board(self, board, piece=None, ghost=None):
        """Render the 10x20 board with the active piece and ghost."""
        width = board.width
        height = board.height
        # Build a display grid: filled cells + ghost + active piece.
        display = [[None for _ in range(width)] for _ in range(height)]
        for r in range(height):
            for c in range(width):
                if board.grid[r][c] is not None:
                    display[r][c] = board.grid[r][c]
        if ghost is not None:
            for (r, c) in ghost.cells:
                if 0 <= r < height and 0 <= c < width and display[r][c] is None:
                    display[r][c] = "ghost"
        if piece is not None:
            for (r, c) in piece.cells:
                if 0 <= r < height and 0 <= c < width:
                    display[r][c] = piece.name

        lines = [self._border(width * 2)]
        for r in range(height):
            cells = []
            for c in range(width):
                cell = display[r][c]
                if cell == "ghost":
                    cells.append(self._c(DIM, GHOST_GLYPH))
                elif cell is None:
                    cells.append("  ")
                else:
                    cells.append(self._c(COLORS[cell], GLYPH * 2))
            lines.append(self._row(cells, width))
        lines.append(self._bottom(width * 2))
        return "\n".join(lines)

    def render_next(self, piece_name):
        """Render the next-piece preview."""
        if piece_name is None:
            return self._c(DIM, "(none)")
        from .pieces import _PIECES, _DIMS
        cells = _PIECES[piece_name][0]
        rows, cols = _DIMS[piece_name][0]
        grid = [[" " for _ in range(cols)] for _ in range(rows)]
        for (r, c) in cells:
            grid[r][c] = self._c(COLORS[piece_name], GLYPH)
        body = "\n".join("".join(row) for row in grid)
        return self._c(CYAN, "NEXT") + "\n" + body

    def render_hud(self, score, level, lines_cleared, lines_to_next):
        return "\n".join([
            self._c(YELLOW, "SCORE") + "  " + self._c(WHITE, f"{score:>8}"),
            self._c(YELLOW, "LEVEL") + "  " + self._c(WHITE, f"{level:>8}"),
            self._c(YELLOW, "LINES") + "  " + self._c(WHITE, f"{lines_cleared:>8}"),
            self._c(YELLOW, "NEXT") + "  " + self._c(DIM, f"{lines_to_next:>8}"),
        ])

    def render_title(self):
        title = self._c(BOLD + MAGENTA, "T E T R I S")
        subtitle = self._c(CYAN, "a text-mode classic")
        controls = [
            "",
            self._c(WHITE, "Controls:"),
            self._c(DIM, "  Left/Right  move"),
            self._c(DIM, "  Up / X      rotate clockwise"),
            self._c(DIM, "  Z           rotate counter-clockwise"),
            self._c(DIM, "  Down        soft drop"),
            self._c(DIM, "  Space       hard drop"),
            self._c(DIM, "  P           pause"),
            self._c(DIM, "  R           restart"),
            self._c(DIM, "  Q           quit"),
            "",
            self._c(GREEN, "Press any key to start..."),
        ]
        return "\n".join(["", "", title, subtitle, *controls])

    def render_game_over(self, score, level, lines_cleared):
        return "\n".join([
            "",
            self._c(BOLD + MAGENTA, "GAME OVER"),
            "",
            self._c(WHITE, f"Score:  {score}"),
            self._c(WHITE, f"Level:  {level}"),
            self._c(WHITE, f"Lines:  {lines_cleared}"),
            "",
            self._c(GREEN, "Press R to restart or Q to quit"),
        ])

    def render_paused(self):
        return "\n".join([
            "",
            self._c(BOLD + YELLOW, "PAUSED"),
            self._c(DIM, "Press P to resume"),
        ])
