"""Text-mode Tetris game.

A classic 10x20 Tetris implementation with seven tetrominoes, standard
commands, gravity-based dropping, line clearing, scoring and a colored
box-drawn text-mode UI.
"""

__version__ = "1.0.0"

from .board import Board
from .pieces import Piece, all_pieces
from .game import Game

__all__ = ["Board", "Piece", "Game", "all_pieces", "__version__"]
