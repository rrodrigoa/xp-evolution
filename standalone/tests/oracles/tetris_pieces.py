"""Independent geometry oracle for the generated tetris.pieces candidate API."""
import unittest
from tetris.pieces import Piece, all_pieces

def normalize(cells):
    top=min(r for r,c in cells);left=min(c for r,c in cells)
    return frozenset((r-top,c-left) for r,c in cells)

def clockwise(cells):
    height=max(r for r,c in cells)+1
    return normalize([(c,height-1-r) for r,c in cells])

class GeometryAcceptance(unittest.TestCase):
    def test_exact_seven_tetrominoes(self):
        self.assertEqual(set(all_pieces()),set('IOTJLSZ'))

    def test_each_rotation_has_four_distinct_cells(self):
        for name in all_pieces():
            for rotation in range(4):
                with self.subTest(name=name,rotation=rotation):
                    self.assertEqual(len(set(Piece(name,rotation=rotation).cells)),4)

    def test_cells_are_edge_connected(self):
        for name in all_pieces():
            for rotation in range(4):
                cells=set(Piece(name,rotation=rotation).cells);seen={next(iter(cells))}
                for _ in range(4):
                    seen|={b for a in seen for b in cells if abs(a[0]-b[0])+abs(a[1]-b[1])==1}
                with self.subTest(name=name,rotation=rotation):self.assertEqual(seen,cells)

    def test_clockwise_rotation_preserves_each_piece_geometry(self):
        for name in all_pieces():
            for rotation in range(4):
                with self.subTest(name=name,rotation=rotation):
                    before=normalize(Piece(name,rotation=rotation).cells)
                    after=normalize(Piece(name,rotation=(rotation+1)%4).cells)
                    self.assertEqual(after,clockwise(before))

    def test_t_always_has_three_way_center(self):
        for rotation in range(4):
            cells=set(Piece('T',rotation=rotation).cells)
            with self.subTest(rotation=rotation):
                self.assertEqual(max(sum(abs(r-a)+abs(c-b)==1 for a,b in cells) for r,c in cells),3)

    def test_translation_does_not_change_shape(self):
        for name in all_pieces():
            for rotation in range(4):
                self.assertEqual(normalize(Piece(name,7,5,rotation).cells),normalize(Piece(name,rotation=rotation).cells))

    def test_dimensions_match_occupied_span(self):
        for name in all_pieces():
            for rotation in range(4):
                p=Piece(name,rotation=rotation);cells=normalize(p.cells)
                self.assertEqual(p.dims,(max(r for r,c in cells)+1,max(c for r,c in cells)+1))

    def test_invalid_piece_rejected(self):
        with self.assertRaises(ValueError):Piece('BAD')

if __name__=='__main__':unittest.main(verbosity=2)
