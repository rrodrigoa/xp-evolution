# Tetris (text-mode)

A classic 10x20 Tetris built in Python 3. It runs in the terminal as a colored,
box-drawn text UI and is split into portable game logic (`tetris/game.py`,
`tetris/board.py`, `tetris/pieces.py`, `tetris/render.py`) and platform-specific
keyboard input (`tetris/cli.py`).

## Run

```
python -m tetris
```

Press any key to start. Arrow keys / `AD` move, `Up`/`X` rotates clockwise,
`Z` rotates counter-clockwise, `Down`/`S` soft-drops, `Space` hard-drops,
`P` pauses/resumes, `R` restarts, and `Q` quits.

## Controls

| Key | Action |
| --- | --- |
| Left / Right (or A / D) | Move piece |
| Up (or X) | Rotate clockwise |
| Z | Rotate counter-clockwise |
| Down (or S) | Soft drop (+1 point per cell) |
| Space | Hard drop (+2 points per cell) |
| P | Pause / resume |
| R | Restart |
| Q | Quit |

## Scoring

Standard Tetris line scoring, multiplied by level (in points):

- 1 line: 100
- 2 lines: 300
- 3 lines: 500
- 4 lines: 800

Soft drop awards +1 point per cell; hard drop awards +2 points per cell.

## Gravity / speed

The gravity interval is defined per level in `tetris/game.py`:

```
interval = max(0.05, 0.8 * 0.85 ** (level - 1))   # seconds per gravity step
```

i.e. a custom 0.85-per-level exponential curve starting at 0.8s (level 1) and
bounded below at 0.05s. Level increases every 10 cleared lines
(`1 + lines_cleared // 10`).

## Behavior notes

- 7-bag randomizer; next-piece preview shown beside the board; ghost piece
  shows where the piece will land.
- Rotation uses simple wall kicks (shift left/right by 1, then 2 cells), NOT the
  official Super Rotation System. There is no hold piece. These are custom rules
  chosen for a simple text-mode implementation.
- Pause freezes gravity timing; during play or game over, `R` restarts and
  `Q` quits. The title screen starts on any key.

## Tests

```
python -m unittest discover -s tests -v
```

40 acceptance tests under `tests/` cover the board, CLI, game logic, pieces and
rendering.

## Sources

- [Official Tetris overview](https://play.tetris.com/about): seven pieces made
  from four squares, rotating/moving/dropping them, clearing rows and increasing
  difficulty.
- [Official keyboard controls and scoring](https://play.tetris.com/games/): the
  reference for movement, rotations, soft/hard drop and line-clear points. This
  candidate implements the basic scoring subset; it omits T-spin and back-to-back
  bonuses, hold and the official rotation system. Its own controls are listed above.

Note: the speed curve, and the simple wall kicks, are custom gameplay choices
documented here; they are not the official SRS or the official Tetris hold/queue
system.
