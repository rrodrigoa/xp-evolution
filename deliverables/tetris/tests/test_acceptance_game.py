"""Independent game-state acceptance; expected effects follow the game rules."""
import unittest
from tetris.game import Game, gravity_interval
from tetris.pieces import Piece

def state(g):
    return ([row[:] for row in g.board.grid],g.current.name,g.current.row,g.current.col,g.current.rotation,g.next_piece,g.score,g.level,g.lines_cleared)

class GameAcceptance(unittest.TestCase):
    def test_initial_state(self):
        g=Game(seed=42)
        self.assertEqual((g.score,g.level,g.lines_cleared),(0,1,0))
        self.assertFalse(g.game_over);self.assertFalse(g.paused)
        self.assertFalse(g.board.collides(g.current));self.assertEqual(len(g.current.cells),4)

    def test_seven_bag_has_every_piece_once_per_bag(self):
        g=Game(seed=42);sequence=[g.current.name,g.next_piece]+[g._draw_piece() for _ in range(26)]
        for start in range(0,28,7):self.assertEqual(set(sequence[start:start+7]),set('IOTJLSZ'))

    def test_seed_reproduces_sequence(self):
        a,b=Game(seed=123),Game(seed=123)
        self.assertEqual([a._draw_piece() for _ in range(30)],[b._draw_piece() for _ in range(30)])

    def test_movement_stops_at_both_walls(self):
        g=Game(seed=42)
        for _ in range(30):g.move_left()
        self.assertEqual(min(c for r,c in g.current.cells),0);self.assertFalse(g.move_left())
        for _ in range(30):g.move_right()
        self.assertEqual(max(c for r,c in g.current.cells),9);self.assertFalse(g.move_right())

    def test_blocked_rotation_restores_original_position_and_shape(self):
        g=Game();g.current=Piece('T',5,4)
        g.board.grid=[['I']*10 for _ in range(20)]
        for r,c in g.current.cells:g.board.grid[r][c]=None
        before=state(g);self.assertFalse(g.rotate_cw());self.assertEqual(state(g),before)

    def test_soft_drop_moves_one_cell_and_scores_one(self):
        g=Game(seed=42);before=g.current.row;g.soft_drop()
        self.assertEqual(g.current.row,before+1);self.assertEqual(g.score,1)

    def test_gravity_moves_without_scoring(self):
        g=Game(seed=42);before=g.current.row;g.gravity_step()
        self.assertEqual(g.current.row,before+1);self.assertEqual(g.score,0)

    def test_ghost_is_the_lowest_collision_free_location_without_mutation(self):
        g=Game(seed=42);g.board.grid[17][4]='T';before=state(g)
        ghost=g.ghost_piece();self.assertFalse(g.board.collides(ghost));ghost.move(1,0)
        self.assertTrue(g.board.collides(ghost));self.assertEqual(state(g),before)

    def test_hard_drop_locks_at_ghost_and_spawns_preview(self):
        g=Game(seed=42);ghost=g.ghost_piece();expected=set(ghost.cells);distance=ghost.row-g.current.row;next_name=g.next_piece
        g.hard_drop()
        self.assertEqual({(r,c) for r,row in enumerate(g.board.grid) for c,v in enumerate(row) if v},expected)
        self.assertEqual(g.current.name,next_name);self.assertEqual(g.score,distance*2)

    def test_lock_on_floor_spawns_a_new_piece(self):
        g=Game(seed=42);g.current=g.ghost_piece();next_name=g.next_piece;g.gravity_step()
        self.assertEqual(sum(bool(v) for row in g.board.grid for v in row),4);self.assertEqual(g.current.name,next_name)

    def test_single_clear_levels_up_and_scores_using_old_level(self):
        g=Game();g.current=Piece('I',19,3);g.board.grid[19]=['O']*10
        for r,c in g.current.cells:g.board.grid[r][c]=None
        g.lines_cleared=9;g.gravity_step()
        self.assertEqual((g.lines_cleared,g.level,g.score),(10,2,100));self.assertTrue(g.board.is_empty())

    def test_quad_clear_preserves_total_and_scores_800(self):
        g=Game();g.current=Piece('I',16,4,1)
        for r in range(16,20):g.board.grid[r]=['O']*10;g.board.grid[r][4]=None
        g.gravity_step()
        self.assertEqual((g.lines_cleared,g.score),(4,800));self.assertTrue(g.board.is_empty())

    def test_pause_blocks_every_gameplay_command(self):
        g=Game(seed=42);g.toggle_pause();before=state(g)
        for method in ('move_left','move_right','rotate_cw','rotate_ccw','soft_drop','hard_drop','gravity_step'):getattr(g,method)()
        self.assertEqual(state(g),before);g.toggle_pause();self.assertFalse(g.paused)

    def test_spawn_collision_game_over_and_restart(self):
        g=Game(seed=42);g.board.grid[0]=['I']*10;g._spawn_next();self.assertTrue(g.game_over)
        before=state(g);g.hard_drop();g.move_left();self.assertEqual(state(g),before)
        g.restart();self.assertFalse(g.game_over);self.assertTrue(g.board.is_empty());self.assertEqual((g.score,g.level,g.lines_cleared),(0,1,0))

    def test_gravity_is_positive_bounded_and_increases_with_level(self):
        intervals=[gravity_interval(level) for level in range(1,101)]
        self.assertTrue(all(0.04<=v<=1 for v in intervals));self.assertLess(intervals[9],intervals[0]);self.assertEqual(intervals,sorted(intervals,reverse=True))
