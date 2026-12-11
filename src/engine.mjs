// Block Drop rules: pure logic, no DOM. The page and the tests both use this file.
// Every tunable lives in CONFIG; logic reads it instead of literals.

export const CONFIG = {
  cols: 9, // board width in cells
  rows: 16, // board height in cells
  startLevel: 1,
  linesPerLevel: 8, // lines cleared to go up one level
  baseDropMs: 850, // gravity interval at level 1
  dropStepMs: 70, // how much faster each level gets
  minDropMs: 90, // gravity never gets faster than this
  clearPoints: [0, 100, 250, 450, 700], // points for clearing 0..4 rows at once, times the level
  softDropPoints: 1, // per row moved down by the player
  hardDropPoints: 2, // per row fallen on a hard drop
  kicks: [0, -1, 1, -2, 2], // sideways nudges tried when a rotation is blocked
};

// Four-cell shapes, each drawn in a square box. Rotations are computed, not listed.
export const SHAPES = [
  { id: 'bar', box: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  { id: 'square', box: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { id: 'tee', box: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  { id: 'step-r', box: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  { id: 'step-l', box: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  { id: 'hook-l', box: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  { id: 'hook-r', box: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
];

// Cells of a shape at a rotation (0-3, clockwise), relative to the box's top-left corner.
export function cellsOf(shapeIndex, rot) {
  const { box, cells } = SHAPES[shapeIndex];
  const turns = ((rot % 4) + 4) % 4;
  return cells.map(([x, y]) => {
    for (let i = 0; i < turns; i++) [x, y] = [box - 1 - y, x];
    return [x, y];
  });
}

// Small seeded generator so games (and tests) can be replayed.
export function makeRng(seed = Date.now()) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Random shape, rerolled once if it repeats the last one so long droughts and streaks are rarer.
function pickShape(rng, last) {
  let i = Math.floor(rng() * SHAPES.length);
  if (i === last) i = Math.floor(rng() * SHAPES.length);
  return i;
}

export function emptyBoard(cfg = CONFIG) {
  return Array.from({ length: cfg.rows }, () => Array(cfg.cols).fill(0));
}

// startLevel (optional) overrides cfg.startLevel for this game only.
export function createGame({ cfg = CONFIG, rng = makeRng(), startLevel } = {}) {
  if (startLevel !== undefined) cfg = { ...cfg, startLevel };
  const g = { cfg, rng, board: emptyBoard(cfg), score: 0, lines: 0, level: cfg.startLevel, over: false, piece: null, next: pickShape(rng, -1), lastClear: 0, spawned: 0 };
  spawn(g);
  return g;
}

export function fits(g, shape, rot, px, py) {
  return cellsOf(shape, rot).every(([x, y]) => {
    const cx = px + x;
    const cy = py + y;
    if (cx < 0 || cx >= g.cfg.cols || cy >= g.cfg.rows) return false;
    return cy < 0 || g.board[cy][cx] === 0;
  });
}

function spawn(g) {
  const shape = g.next;
  g.next = pickShape(g.rng, shape);
  const { box } = SHAPES[shape];
  const x = Math.floor((g.cfg.cols - box) / 2);
  const top = Math.min(...cellsOf(shape, 0).map(([, y]) => y));
  g.piece = { shape, rot: 0, x, y: -top };
  g.spawned += 1; // lets the page tell one piece from the next (a swipe ends with its piece)
  if (!fits(g, shape, 0, x, g.piece.y)) g.over = true;
}

export function move(g, dx) {
  if (g.over) return false;
  const p = g.piece;
  if (!fits(g, p.shape, p.rot, p.x + dx, p.y)) return false;
  p.x += dx;
  return true;
}

export function rotate(g, dir = 1) {
  if (g.over) return false;
  const p = g.piece;
  const rot = (p.rot + dir + 4) % 4;
  for (const k of g.cfg.kicks) {
    if (fits(g, p.shape, rot, p.x + k, p.y)) {
      p.rot = rot;
      p.x += k;
      return true;
    }
  }
  return false;
}

// One row down. Returns true if the piece moved; otherwise it locks in place.
export function step(g, { byPlayer = false } = {}) {
  if (g.over) return false;
  const p = g.piece;
  if (fits(g, p.shape, p.rot, p.x, p.y + 1)) {
    p.y += 1;
    if (byPlayer) g.score += g.cfg.softDropPoints;
    return true;
  }
  lock(g);
  return false;
}

export function hardDrop(g) {
  if (g.over) return 0;
  const p = g.piece;
  let rows = 0;
  while (fits(g, p.shape, p.rot, p.x, p.y + 1)) {
    p.y += 1;
    rows += 1;
  }
  g.score += rows * g.cfg.hardDropPoints;
  lock(g);
  return rows;
}

function lock(g) {
  const p = g.piece;
  g.lastClear = 0;
  for (const [x, y] of cellsOf(p.shape, p.rot)) {
    const cy = p.y + y;
    if (cy < 0) {
      g.over = true;
      return;
    }
    g.board[cy][p.x + x] = p.shape + 1;
  }
  const cleared = clearRows(g);
  g.lastClear = cleared;
  if (cleared) {
    g.score += g.cfg.clearPoints[Math.min(cleared, g.cfg.clearPoints.length - 1)] * g.level;
    g.lines += cleared;
    g.level = g.cfg.startLevel + Math.floor(g.lines / g.cfg.linesPerLevel);
  }
  spawn(g);
}

export function clearRows(g) {
  const kept = g.board.filter((row) => row.some((c) => c === 0));
  const cleared = g.cfg.rows - kept.length;
  while (kept.length < g.cfg.rows) kept.unshift(Array(g.cfg.cols).fill(0));
  g.board = kept;
  return cleared;
}

// pace scales the whole curve (difficulty): above 1 is slower, below 1 faster. Level 1 is the curve's start.
export function dropInterval(level, cfg = CONFIG, pace = 1) {
  const ms = Math.max(cfg.minDropMs, cfg.baseDropMs - (level - 1) * cfg.dropStepMs);
  return Math.max(cfg.minDropMs, Math.round(ms * pace));
}
