# Terminal Tetris — assisted recovery candidate

Run from this directory in an interactive Windows terminal with Python 3.10 or
newer (no third-party dependencies):

```powershell
python -m tetris
```

Press Enter to start. Use a Unicode font and a terminal at least 80 columns wide
and 30 rows high. `python -m tetris --no-color` disables colored blocks;
`python -m tetris --seed 42` uses a repeatable seven-bag sequence.

| Key | Action |
|---|---|
| Left / Right | Move |
| Down | Soft drop |
| Up or X | Rotate clockwise |
| Z | Rotate counterclockwise |
| Space | Hard drop |
| P | Pause/resume |
| R | Restart |
| Q | Quit |

The game uses the seven I/O/T/S/Z/J/L tetrominoes, a 10×20 board, next-piece
preview, ghost landing position, score, cleared lines and level. Gravity starts
at 0.8 seconds per row, accelerates by 0.08 seconds per level (ten cleared lines),
and has a 0.05-second floor. Line scores are 100/300/500/800 times the level.

This is a separately preserved **operator-assisted** repair of an earlier agent
candidate. It passed 40 independent behavior cases, 529 protected host assertions
and ten real Windows ConPTY play/cleanup checks. `VERIFICATION.json` records the
source execution, exact Python file hashes and evidence locations. The terminal
score parser was corrected to recognize a stacked label/value; absent and
nonzero restart scores still fail. POSIX input support is implemented but was not
tested on a POSIX terminal in this verification.

This candidate is not autonomous, clean-first-pass acceptance of the XP Evolution
pipeline. The ongoing original-prompt agent run uses its own separate workspace;
these repaired files were not inserted into that run.
