import test from 'node:test';import assert from 'node:assert/strict';
import {boardRows,solidCells,scoreValue} from './tetris-terminal-parser.mjs';
test('terminal score parser reads inline or stacked HUD values and rejects missing or nonzero reset evidence',()=>{assert.equal(scoreValue(['SCORE 0']),0);assert.equal(scoreValue(['│     SCORE      │','│       0        │']),0);assert.equal(scoreValue(['SCORE: 1,234']),1234);assert.equal(scoreValue(['│     SCORE      │','│       9        │']),9);assert.equal(scoreValue(['SCORE','LEVEL 0']),null);assert.equal(scoreValue(['BOARD 0','HIGHSCORE 0']),null);});
test('terminal oracle reads actual row/column coordinates and excludes preview glyphs',()=>{
 const rows=['│  ████              │','│    ████            │',...Array(18).fill('│                    │'),'NEXT','███'];
 assert.equal(boardRows(rows).length,20);
 assert.deepEqual(solidCells(rows),[{r:0,c:1},{r:0,c:2},{r:1,c:2},{r:1,c:3}]);
 assert.ok(solidCells(rows).every(p=>Number.isInteger(p.r)&&Number.isInteger(p.c)));
});
