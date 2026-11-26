import test from 'node:test';import assert from 'node:assert/strict';
import {boardRows,solidCells} from './tetris-terminal-parser.mjs';
test('terminal oracle reads actual row/column coordinates and excludes preview glyphs',()=>{
 const rows=['│  ████              │','│    ████            │',...Array(18).fill('│                    │'),'NEXT','███'];
 assert.equal(boardRows(rows).length,20);
 assert.deepEqual(solidCells(rows),[{r:0,c:1},{r:0,c:2},{r:1,c:2},{r:1,c:3}]);
 assert.ok(solidCells(rows).every(p=>Number.isInteger(p.r)&&Number.isInteger(p.c)));
});
