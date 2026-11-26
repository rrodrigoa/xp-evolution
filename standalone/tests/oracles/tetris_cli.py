"""Portable input/clock/cleanup checks; Windows play is also tested with real ConPTY."""
import contextlib
import io
import re
import sys
import types
import unittest
from unittest.mock import patch
from tetris import cli
from tetris.game import Game
from tetris.render import Renderer

class CliAcceptance(unittest.TestCase):
    def windows_key(self, *values):
        keys=iter(values);fake=types.SimpleNamespace(kbhit=lambda:True,getch=lambda:next(keys))
        with patch.dict(sys.modules,{'msvcrt':fake}):return cli._read_key_windows(0.1)

    def test_windows_space_maps_to_the_hard_drop_command(self):
        self.assertEqual(self.windows_key(b' '),'space')

    def test_windows_arrows_and_letters(self):
        for raw,key in ((b'H','up'),(b'P','down'),(b'K','left'),(b'M','right')):
            self.assertEqual(self.windows_key(b'\xe0',raw),key)
        self.assertEqual(self.windows_key(b'X'),'x')

    def test_cursor_restores_even_when_input_interrupts(self):
        output=io.StringIO()
        def interrupted(timeout):raise KeyboardInterrupt()
        with contextlib.redirect_stdout(output),self.assertRaises(KeyboardInterrupt):cli.run_game(Game(seed=42),Renderer(False),interrupted)
        self.assertTrue(output.getvalue().endswith(cli.SHOW_CURSOR))

    def test_rendered_game_fits_an_80_by_30_terminal_in_every_state(self):
        for paused,over in ((False,False),(True,False),(False,True)):
            g=Game(seed=42);g.paused=paused;g.game_over=over;output=io.StringIO()
            with contextlib.redirect_stdout(output):cli._draw(g,Renderer(False))
            lines=re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]','',output.getvalue()).splitlines()
            with self.subTest(paused=paused,over=over):
                self.assertLessEqual(len(lines),30);self.assertTrue(all(len(line)<=80 for line in lines))

    def test_resume_does_not_apply_elapsed_paused_time_as_gravity(self):
        clock=[0.0];events=iter([('p',0.1),(None,20.0),('p',20.1),(None,20.11),('q',20.12)])
        def read(timeout):key,clock[0]=next(events);return key
        g=Game(seed=42);initial=g.current.row
        with patch.object(cli.time,'time',lambda:clock[0]),patch.object(cli.time,'monotonic',lambda:clock[0]),contextlib.redirect_stdout(io.StringIO()):
            cli.run_game(g,Renderer(False),read,max_frames=10)
        self.assertEqual(g.current.row,initial)
