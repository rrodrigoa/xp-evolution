"""Core game logic for the text-mode Tetris game.

Implements the classic rules: seven one-sided tetrominoes, gravity-based
dropping, line clearing, scoring, level-up every 10 lines, a 7-bag randomizer,
soft/hard drop, ghost piece and pause/restart/quit commands.
"""

from __future__ import annotations

import random

from .board import Board
from .pieces import Piece, all_pieces

# Gravity interval (seconds) per level. Level 1 is the slowest; each level
# shortens the interval. This is a custom casual curve, not an official guideline.
BASE_INTERVAL = 0.8
MIN_INTERVAL = 0.05
LEVEL_LINES = 10

# Points awarded per line cleared, multiplied by level (standard scoring).
LINE_SCORES = {1: 100, 2: 300, 3: 500, 4: 800}


def gravity_interval(level):
    """Return the seconds between gravity steps for the given level."""
    interval = BASE_INTERVAL * (0.85 ** (level - 1))
    return max(MIN_INTERVAL, interval)


class Game:
    def __init__(self, seed=None):
        self.rng = random.Random(seed)
        self.board = Board()
        self.score = 0
        self.level = 1
        self.lines_cleared = 0
        self.game_over = False
        self.paused = False
        self._bag = []
        self.current = None
        self.next_piece = None
        self._spawn()

    # -- bag randomizer ---------------------------------------------------
    def _refill_bag(self):
        self._bag = all_pieces()
        self.rng.shuffle(self._bag)

    def _draw_piece(self):
        if not self._bag:
            self._refill_bag()
        return self._bag.pop()

    # -- spawning ----------------------------------------------------------
    def _spawn(self):
        name = self._draw_piece()
        self.current = Piece(name, row=0, col=3, rotation=0)
        if self.next_piece is not None:
            self.next_piece = self._draw_piece()
        else:
            self.next_piece = self._draw_piece()
        if self.board.collides(self.current):
            self.game_over = True

    def _spawn_next(self):
        name = self.next_piece
        self.next_piece = self._draw_piece()
        self.current = Piece(name, row=0, col=3, rotation=0)
        if self.board.collides(self.current):
            self.game_over = True

    # -- commands ----------------------------------------------------------
    def move_left(self):
        if self.game_over or self.paused:
            return False
        self.current.move(0, -1)
        if self.board.collides(self.current):
            self.current.move(0, 1)
            return False
        return True

    def move_right(self):
        if self.game_over or self.paused:
            return False
        self.current.move(0, 1)
        if self.board.collides(self.current):
            self.current.move(0, -1)
            return False
        return True

    def rotate_cw(self):
        if self.game_over or self.paused:
            return False
        old_rot = self.current.rotation
        self.current.rotate_cw()
        if self.board.collides(self.current):
            # Try a simple wall kick: shift left/right by 1.
            kicked = False
            for dc in (-1, 1, -2, 2):
                self.current.move(0, dc)
                if not self.board.collides(self.current):
                    kicked = True
                    break
                self.current.move(0, -dc)
            if not kicked:
                self.current.rotation = old_rot
                return False
        return True

    def rotate_ccw(self):
        if self.game_over or self.paused:
            return False
        old_rot = self.current.rotation
        self.current.rotate_ccw()
        if self.board.collides(self.current):
            kicked = False
            for dc in (-1, 1, -2, 2):
                self.current.move(0, dc)
                if not self.board.collides(self.current):
                    kicked = True
                    break
                self.current.move(0, -dc)
            if not kicked:
                self.current.rotation = old_rot
                return False
        return True

    def soft_drop(self):
        if self.game_over or self.paused:
            return False
        self.current.move(1, 0)
        if self.board.collides(self.current):
            self.current.move(-1, 0)
            self._lock()
            return True
        self.score += 1
        return True

    def hard_drop(self):
        if self.game_over or self.paused:
            return False
        dropped = 0
        while not self.board.collides(self.current.move(1, 0) or self.current):
            dropped += 1
        # move(1,0) mutates; we need to undo the last move.
        self.current.move(-1, 0)
        self.score += dropped * 2
        self._lock()
        return True

    def _lock(self):
        self.board.place(self.current)
        lines = self.board.clear_lines()
        if lines:
            self.score += self.board.score_for_lines(lines, self.level)
            self.lines_cleared += lines
            self.level = 1 + self.lines_cleared // LEVEL_LINES
        self._spawn_next()

    def gravity_step(self):
        """Drop the piece one cell; lock it if it cannot."""
        if self.game_over or self.paused:
            return False
        self.current.move(1, 0)
        if self.board.collides(self.current):
            self.current.move(-1, 0)
            self._lock()
            return True
        return True

    def ghost_row(self):
        """Return the row where the piece would land (ghost position)."""
        if self.game_over or self.paused:
            return self.current.row
        ghost = Piece(self.current.name, self.current.row, self.current.col, self.current.rotation)
        while not self.board.collides(ghost.move(1, 0) or ghost):
            pass
        ghost.move(-1, 0)
        return ghost.row

    def ghost_piece(self):
        row = self.ghost_row()
        return Piece(self.current.name, row, self.current.col, self.current.rotation)

    def toggle_pause(self):
        if not self.game_over:
            self.paused = not self.paused
        return self.paused

    def restart(self):
        self.board.reset()
        self.score = 0
        self.level = 1
        self.lines_cleared = 0
        self.game_over = False
        self.paused = False
        self._bag = []
        self.current = None
        self.next_piece = None
        self._spawn()

    def lines_to_next_level(self):
        return LEVEL_LINES - (self.lines_cleared % LEVEL_LINES)
