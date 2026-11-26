"""Text UI contract: rectangular two-column cells, stable state and plain fallback."""
import re
import unittest
from tetris.board import Board
from tetris.pieces import Piece
from tetris.render import Renderer
ANSI=re.compile(r'\x1b\[[0-?]*[ -/]*[@-~]')

class RenderAcceptance(unittest.TestCase):
    def test_ghost_does_not_shrink_board_rows(self):
        text=Renderer(False).render_board(Board(),Piece('O',0,4),Piece('O',18,4))
        rows=ANSI.sub('',text).splitlines()
        self.assertEqual(len(rows),22)
        for index,row in enumerate(rows):
            with self.subTest(row=index):self.assertEqual(len(row),22)

    def test_plain_fallback_emits_no_ansi_styles(self):
        renderer=Renderer(False)
        for text in (renderer.render_title(),renderer.render_paused(),renderer.render_game_over(0,1,0),renderer.render_hud(0,1,0,10),renderer.render_board(Board())):
            self.assertNotIn('\x1b',text)

    def test_active_piece_is_two_cells_wide_per_block(self):
        rows=Renderer(False).render_board(Board(),Piece('O',0,4)).splitlines()
        self.assertEqual(rows[1],'\u2502'+' '*8+'\u2588'*4+' '*8+'\u2502')
        self.assertEqual(rows[2],rows[1])

    def test_rendering_does_not_mutate_game_state(self):
        b=Board();b.grid[19][0]='I';p=Piece('T',0,3);ghost=Piece('T',17,3)
        before=[row[:] for row in b.grid];cells=p.cells[:]
        Renderer(True).render_board(b,p,ghost)
        self.assertEqual(b.grid,before);self.assertEqual(p.cells,cells)

if __name__=='__main__':unittest.main(verbosity=2)
