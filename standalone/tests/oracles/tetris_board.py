"""Independent board rules oracle; expected rows are computed without candidate helpers."""
import unittest
from tetris.board import Board
from tetris.pieces import Piece

class BoardAcceptance(unittest.TestCase):
    def test_default_dimensions_and_empty_state(self):
        b=Board();self.assertEqual((b.width,b.height),(10,20));self.assertEqual(b.grid,[[None]*10 for _ in range(20)])

    def test_clear_single_bottom_row_preserves_above(self):
        b=Board();b.grid[18][2]='T';b.grid[19]=['I']*10
        self.assertEqual(b.clear_lines(),1);self.assertEqual(b.grid[19][2],'T');self.assertEqual(len(b.grid),20)

    def test_clear_two_three_and_four_adjacent_rows(self):
        for count in (2,3,4):
            with self.subTest(count=count):
                b=Board();b.grid[19-count][4]='T'
                for row in range(20-count,20):b.grid[row]=['I']*10
                self.assertEqual(b.clear_lines(),count);self.assertEqual(len(b.grid),20);self.assertEqual(b.grid[19][4],'T')
                self.assertEqual(sum(cell is not None for row in b.grid for cell in row),1)

    def test_nonadjacent_rows_clear_simultaneously(self):
        b=Board()
        for row in range(20):b.grid[row][row%10]='T'
        for row in (3,12,19):b.grid[row]=['I']*10
        expected=[[None]*10 for _ in range(3)]+[row[:] for row in b.grid if not all(cell is not None for cell in row)]
        self.assertEqual(b.clear_lines(),3);self.assertEqual(b.grid,expected)

    def test_no_full_row_leaves_board_unchanged(self):
        b=Board();b.grid[19][0]='O';before=[row[:] for row in b.grid]
        self.assertEqual(b.clear_lines(),0);self.assertEqual(b.grid,before)

    def test_collision_matches_independent_cell_rule(self):
        b=Board();b.grid[12][5]='T'
        for name in 'IOTJLSZ':
            for rotation in range(4):
                for row,col in ((0,-3),(0,0),(0,8),(18,4),(12,4),(-2,4)):
                    p=Piece(name,row,col,rotation)
                    expected=any(c<0 or c>=10 or r>=20 or (r>=0 and b.grid[r][c] is not None) for r,c in p.cells)
                    with self.subTest(name=name,rotation=rotation,row=row,col=col):self.assertEqual(b.collides(p),expected)

    def test_place_writes_four_cells_and_reset_clears(self):
        b=Board();p=Piece('T',5,3);b.place(p)
        self.assertEqual({(r,c) for r,row in enumerate(b.grid) for c,v in enumerate(row) if v is not None},set(p.cells))
        b.reset();self.assertTrue(b.is_empty())

    def test_scoring_for_every_line_count_and_level(self):
        b=Board()
        for level in (1,2,10):
            for lines,base in {0:0,1:100,2:300,3:500,4:800}.items():self.assertEqual(b.score_for_lines(lines,level),base*level)

if __name__=='__main__':unittest.main(verbosity=2)
