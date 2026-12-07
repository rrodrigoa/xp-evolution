"""Text-mode ASCII renderer for the Tetris game.

All rendering is pure: it reads a Board, Piece, or ghost Piece and returns
strings. No I/O and no mutation of game state. The target platform is the
win32 command-line console; output is ANSI-colored when color=True and plain
text otherwise.
"""

from __future__ import annotations

from typing import List, Optional
import re

from .game import Board, Piece, SHAPES, COLORS, WIDTH, HEIGHT

BLOCK = "\u2588\u2588"
GHOST = "\u2591\u2591"
EMPTY = "  "
BORDER = "\u2500"
TL = "\u250c"
TR = "\u2510"
BL = "\u2514"
BR = "\u2518"
VLINE = "\u2502"

RESET = "\x1b[0m"
BOLD = "\x1b[1m"
DIM = "\x1b[2m"


def _ansi_color(hex_color: str) -> str:
    hex_color = hex_color.lstrip("#")
    r = int(hex_color[0:2], 16)
    g = int(hex_color[2:4], 16)
    b = int(hex_color[4:6], 16)
    return f"\x1b[38;2;{r};{g};{b}m"


class Renderer:
    def __init__(self, color: bool = True):
        self.color = color

    def _style(self, hex_color: str, text: str) -> str:
        if not self.color:
            return text
        return f"{_ansi_color(hex_color)}{text}{RESET}"

    def _bold(self, text: str) -> str:
        if not self.color:
            return text
        return f"{BOLD}{text}{RESET}"

    def _dim(self, text: str) -> str:
        if not self.color:
            return text
        return f"{DIM}{text}{RESET}"

    def _block(self, shape_name: str) -> str:
        hex_color = COLORS.get(shape_name, "#ffffff")
        return self._style(hex_color, BLOCK)

    def _ghost_cell(self) -> str:
        return self._dim(GHOST)

    def _preview_lines(self, shape_name: str) -> List[str]:
        cells = SHAPES[shape_name]
        height = max(r for (r, c) in cells) + 1
        width = max(c for (r, c) in cells) + 1
        lines: List[str] = []
        for y in range(height):
            chars = []
            for x in range(width):
                if (y, x) in cells:
                    chars.append(self._block(shape_name))
                else:
                    chars.append(EMPTY)
            lines.append("".join(chars))
        return lines

    def render_board(self, board: Board, piece: Optional[Piece] = None,
                     ghost: Optional[Piece] = None) -> str:
        grid = board.grid
        cell_map = {}
        if ghost is not None:
            for (row, col) in ghost.cells:
                if 0 <= row < board.height and 0 <= col < board.width:
                    cell_map[(row, col)] = "ghost"
        if piece is not None:
            for (row, col) in piece.cells:
                if 0 <= row < board.height and 0 <= col < board.width:
                    cell_map[(row, col)] = "piece"
        inner = board.width * 2
        top = TL + BORDER * inner + TR
        bottom = BL + BORDER * inner + BR
        rows: List[str] = [top]
        for y in range(board.height):
            chars: List[str] = [VLINE]
            for x in range(board.width):
                key = (y, x)
                state = cell_map.get(key)
                if state == "piece" and piece is not None:
                    chars.append(self._block(piece.name))
                elif state == "ghost":
                    chars.append(self._ghost_cell())
                else:
                    cell_name = grid[y][x]
                    if cell_name is not None:
                        chars.append(self._block(cell_name))
                    else:
                        chars.append(EMPTY)
            chars.append(VLINE)
            rows.append("".join(chars))
        rows.append(bottom)
        return "\n".join(rows)

    def render_title(self) -> str:
        inner = 34
        border = TL + BORDER * inner + TR
        bottom = BL + BORDER * inner + BR
        inner_lines = [
            "T E T R I S",
            "a polished text-mode game",
            "",
            "Arrows move / Space hard drop",
            "x/z rotate  p pause  r restart",
            "",
            "press ENTER to play",
        ]
        lines = [border]
        for line in inner_lines:
            text = line.center(inner)
            if line == "T E T R I S":
                text = self._bold(text)
            lines.append(VLINE + text + VLINE)
        lines.append(bottom)
        return "\n".join(lines)

    def render_paused(self) -> str:
        return self._bold("  -- PAUSED --  press p to resume")

    def render_game_over(self, score: int, level: int, lines: int) -> str:
        body = [f"GAME OVER   SCORE {score}   LEVEL {level}   LINES {lines}",
                "Press r to restart or q to quit"]
        return self._bold("\n".join(body))

    def render_hud(self, score: int, level: int, lines: int,
                   next_piece: str) -> str:
        next_lines = self._preview_lines(next_piece) if next_piece in SHAPES else []
        rows = [
            " " + "SCORE".center(16),
            " " + f"{score}".center(16),
            " " + "LEVEL".center(16),
            " " + f"{level}".center(16),
            " " + "LINES".center(16),
            " " + f"{lines}".center(16),
            " " + "NEXT".center(16),
        ]
        for line in next_lines:
            visible = len(re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", line))
            left = max(0, (16 - visible) // 2)
            rows.append(" " + " " * left + line + " " * max(0, 16 - visible - left))
        border = TL + BORDER * 18 + TR
        bottom = BL + BORDER * 18 + BR
        inner = [border]
        for row in rows:
            visible = len(re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", row))
            inner.append(VLINE + row + " " * max(0, 18 - visible) + VLINE)
        inner.append(bottom)
        return "\n".join(inner)

    def render_full_screen(self, board: Board, piece: Optional[Piece],
                           ghost: Optional[Piece], score: int, level: int,
                           lines: int, next_piece: str, paused: bool,
                           game_over: bool) -> str:
        board_art = self.render_board(board, piece, ghost)
        hud = self.render_hud(score, level, lines, next_piece)
        board_rows = board_art.split("\n")
        hud_rows = hud.split("\n")
        width = max(len(board_rows), len(hud_rows))
        merged = []
        for i in range(width):
            b = board_rows[i] if i < len(board_rows) else ""
            h = hud_rows[i] if i < len(hud_rows) else ""
            merged.append(b + "  " + h)
        out = "\n".join(merged)
        if game_over:
            out = out + "\n" + self.render_game_over(score, level, lines)
        elif paused:
            out = out + "\n" + self.render_paused()
        return out
