"""Text-mode Tetris game package."""

from .game import Board, Game, Piece, all_pieces, gravity_interval

__version__ = "1.0.0"

__all__ = [
    "Board", "Game", "Piece", "all_pieces", "gravity_interval",
]
