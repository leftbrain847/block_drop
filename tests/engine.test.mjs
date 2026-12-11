import { test } from 'node:test';
import assert from 'node:assert';
import { CONFIG, SHAPES, cellsOf, clearRows, createGame, dropInterval, emptyBoard, fits, hardDrop, makeRng, move, rotate, step } from '../src/engine.mjs';

const game = (seed = 7) => createGame({ rng: makeRng(seed) });

test('every shape has four cells and four distinct-in-box rotations', () => {
  for (let i = 0; i < SHAPES.length; i++) {
    for (let r = 0; r < 4; r++) {
      const c = cellsOf(i, r);
      assert.equal(c.length, 4);
      assert.equal(new Set(c.map(String)).size, 4);
      assert.ok(c.every(([x, y]) => x >= 0 && y >= 0 && x < SHAPES[i].box && y < SHAPES[i].box));
    }
    assert.deepStrictEqual(cellsOf(i, 4), cellsOf(i, 0));
  }
});

test('a new game spawns a piece inside the board, top row', () => {
  const g = game();
  assert.equal(g.over, false);
  assert.ok(fits(g, g.piece.shape, g.piece.rot, g.piece.x, g.piece.y));
  const ys = cellsOf(g.piece.shape, 0).map(([, y]) => g.piece.y + y);
  assert.equal(Math.min(...ys), 0);
});

test('walls stop sideways moves', () => {
  const g = game();
  let n = 0;
  while (move(g, -1)) n++;
  assert.ok(n < CONFIG.cols);
  assert.equal(move(g, -1), false);
  const minX = Math.min(...cellsOf(g.piece.shape, g.piece.rot).map(([x]) => g.piece.x + x));
  assert.equal(minX, 0);
});

test('rotation kicks off a wall instead of failing', () => {
  const g = game();
  g.piece = { shape: 0, rot: 1, x: 0, y: 2 }; // bar standing up
  while (move(g, -1));
  assert.ok(rotate(g, 1));
  assert.ok(fits(g, g.piece.shape, g.piece.rot, g.piece.x, g.piece.y));
});

test('hard drop lands the piece on the floor, scores and spawns the next', () => {
  const g = game();
  const next = g.next;
  const rows = hardDrop(g);
  assert.ok(rows > 0);
  assert.equal(g.score, rows * CONFIG.hardDropPoints);
  assert.ok(g.board[CONFIG.rows - 1].some((c) => c !== 0));
  assert.equal(g.piece.shape, next);
});

test('a full row clears, scores by level and counts a line', () => {
  const g = game();
  g.board[CONFIG.rows - 1] = Array(CONFIG.cols).fill(1);
  g.board[CONFIG.rows - 1][0] = 0;
  g.board[CONFIG.rows - 2][3] = 2;
  g.piece = { shape: 0, rot: 1, x: -2, y: 0 }; // vertical bar fills column 0
  assert.ok(fits(g, 0, 1, -2, 0));
  const before = g.score;
  const rows = hardDrop(g);
  assert.equal(g.lines, 1);
  assert.equal(g.score - before, rows * CONFIG.hardDropPoints + CONFIG.clearPoints[1] * CONFIG.startLevel);
  assert.equal(g.board[CONFIG.rows - 1][3], 2, 'rows above shift down');
});

test('clearRows removes only full rows', () => {
  const g = { cfg: CONFIG, board: emptyBoard() };
  g.board[5] = Array(CONFIG.cols).fill(3);
  g.board[9] = Array(CONFIG.cols).fill(3);
  g.board[8][0] = 4;
  assert.equal(clearRows(g), 2);
  assert.equal(g.board[9][0], 4);
  assert.equal(g.board.length, CONFIG.rows);
});

test('stacking to the top ends the game', () => {
  const g = game();
  let guard = 0;
  while (!g.over && guard++ < 500) hardDrop(g);
  assert.ok(g.over);
  assert.equal(hardDrop(g), 0);
  assert.equal(move(g, 1), false);
});

test('gravity step moves down, then locks', () => {
  const g = game();
  const y = g.piece.y;
  assert.ok(step(g));
  assert.equal(g.piece.y, y + 1);
  assert.equal(g.score, 0, 'gravity does not score');
  step(g, { byPlayer: true });
  assert.equal(g.score, CONFIG.softDropPoints);
});

test('speed rises with level and has a floor', () => {
  assert.equal(dropInterval(CONFIG.startLevel), CONFIG.baseDropMs);
  assert.ok(dropInterval(CONFIG.startLevel + 1) < CONFIG.baseDropMs);
  assert.equal(dropInterval(999), CONFIG.minDropMs);
});

test('same seed, same game', () => {
  const a = game(42); const b = game(42);
  for (let i = 0; i < 20; i++) { hardDrop(a); hardDrop(b); }
  assert.deepStrictEqual(a.board, b.board);
});
