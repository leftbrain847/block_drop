// Block Drop page: draws the board and wires input. Rules live in engine.mjs.
import { CONFIG, cellsOf, createGame, dropInterval, hardDrop, move, rotate, step } from './engine.mjs';

export const UI = {
  maxCell: 34, // px, largest cell on big screens
  gap: 2, // px between cells
  cellRadius: 0.22, // corner radius as a share of the cell
  repeatDelayMs: 170, // hold a button this long before it repeats
  repeatMs: 55, // then repeat this often
  clearFlashMs: 160,
  bestKey: 'block-drop.best',
  // Muted, low-chroma tones: one per shape, light then dark theme.
  tones: {
    light: ['#7c8aa0', '#b39b72', '#8f7fa6', '#7f9d86', '#b08377', '#6f8f99', '#a39a7f'],
    dark: ['#8d9bb2', '#c4ad86', '#a293b8', '#92b099', '#c29689', '#82a3ad', '#b6ad92'],
  },
};

const $ = (id) => document.getElementById(id);
const els = {
  board: $('board'), next: $('next'), score: $('score'), lines: $('lines'), level: $('level'), best: $('best'),
  overlay: $('overlay'), oTitle: $('overlay-title'), oSub: $('overlay-sub'), oBtn: $('overlay-btn'), pause: $('pause'),
};
const darkMq = matchMedia('(prefers-color-scheme: dark)');
// The host page may force a theme with data-theme on <html>; otherwise follow the system.
const isDark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && darkMq.matches); };
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let game = createGame();
let paused = false;
let started = false;
let last = 0;
let acc = 0;
let flashUntil = 0;
let cell = 24;
let best = Number(readBest()) || 0;

function readBest() {
  try { return localStorage.getItem(UI.bestKey); } catch { return 0; }
}
function saveBest() {
  try { localStorage.setItem(UI.bestKey, String(best)); } catch { /* storage blocked: best lasts this visit only */ }
}

function layout() {
  const stage = document.querySelector('.stage').getBoundingClientRect();
  const byW = (stage.width - 2) / CONFIG.cols;
  const byH = (stage.height - 2) / CONFIG.rows;
  cell = Math.max(12, Math.floor(Math.min(UI.maxCell, byW, byH)));
  const w = cell * CONFIG.cols;
  const h = cell * CONFIG.rows;
  const dpr = window.devicePixelRatio || 1;
  els.board.width = w * dpr;
  els.board.height = h * dpr;
  els.board.style.width = `${w}px`;
  els.board.style.height = `${h}px`;
  els.board.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = 32;
  els.next.width = n * dpr;
  els.next.height = n * dpr;
  els.next.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

function block(ctx, x, y, size, color) {
  const g = UI.gap / 2;
  const s = size - UI.gap;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + g, y + g, s, s, s * UI.cellRadius);
  ctx.fill();
}

function draw() {
  const ctx = els.board.getContext('2d');
  const tones = isDark() ? UI.tones.dark : UI.tones.light;
  const w = cell * CONFIG.cols;
  const h = cell * CONFIG.rows;
  ctx.clearRect(0, 0, w, h);
  const grid = css('--grid');
  for (let y = 0; y < CONFIG.rows; y++) {
    for (let x = 0; x < CONFIG.cols; x++) {
      const v = game.board[y][x];
      block(ctx, x * cell, y * cell, cell, v ? tones[v - 1] : grid);
    }
  }
  if (!game.over) {
    const p = game.piece;
    for (const [x, y] of cellsOf(p.shape, p.rot)) {
      if (p.y + y >= 0) block(ctx, (p.x + x) * cell, (p.y + y) * cell, cell, css('--accent'));
    }
  }
  if (performance.now() < flashUntil) {
    ctx.fillStyle = css('--panel');
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  drawNext(tones);
  els.score.textContent = game.score;
  els.lines.textContent = game.lines;
  els.level.textContent = game.level;
  els.best.textContent = Math.max(best, game.score);
}

function drawNext(tones) {
  const ctx = els.next.getContext('2d');
  const n = 32;
  ctx.clearRect(0, 0, n, n);
  const cells = cellsOf(game.next, 0);
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const cw = Math.max(...xs) - Math.min(...xs) + 1;
  const ch = Math.max(...ys) - Math.min(...ys) + 1;
  const s = Math.floor(n / Math.max(4, cw, ch));
  const ox = (n - cw * s) / 2 - Math.min(...xs) * s;
  const oy = (n - ch * s) / 2 - Math.min(...ys) * s;
  for (const [x, y] of cells) block(ctx, ox + x * s, oy + y * s, s, tones[game.next]);
}

function showOverlay(title, sub, btn) {
  els.oTitle.textContent = title;
  els.oSub.textContent = sub;
  els.oBtn.textContent = btn;
  els.overlay.hidden = false;
}

function after(cleared) {
  if (cleared) flashUntil = performance.now() + UI.clearFlashMs;
  if (game.over) {
    if (game.score > best) { best = game.score; saveBest(); }
    showOverlay('Game over', `Score ${game.score} · ${game.lines} lines`, 'Play again');
  }
  draw();
}

function act(a) {
  if (!started || paused || game.over) return;
  if (a === 'left') move(game, -1);
  else if (a === 'right') move(game, 1);
  else if (a === 'rotate') rotate(game, 1);
  else if (a === 'down') { if (!step(game, { byPlayer: true })) { acc = 0; return after(game.lastClear); } }
  else if (a === 'drop') { hardDrop(game); acc = 0; return after(game.lastClear); }
  draw();
}

function setPaused(v) {
  if (!started || game.over) return;
  paused = v;
  els.pause.textContent = v ? 'Resume' : 'Pause';
  if (v) showOverlay('Paused', '', 'Resume');
  else { els.overlay.hidden = true; last = performance.now(); }
}

function start() {
  if (game.over) game = createGame();
  started = true;
  paused = false;
  els.pause.textContent = 'Pause';
  els.overlay.hidden = true;
  acc = 0;
  last = performance.now();
  draw();
}

function loop(now) {
  if (started && !paused && !game.over) {
    acc += now - last;
    const every = dropInterval(game.level);
    while (acc >= every && !game.over) {
      acc -= every;
      if (!step(game)) after(game.lastClear);
    }
    draw();
  } else if (now < flashUntil + 50) draw();
  last = now;
  requestAnimationFrame(loop);
}

els.oBtn.addEventListener('click', () => (paused ? setPaused(false) : start()));
els.pause.addEventListener('click', () => (started ? setPaused(!paused) : start()));

// Buttons: tap once, or hold to repeat (except rotate and drop).
for (const b of document.querySelectorAll('.pad button')) {
  const a = b.dataset.act;
  let t = 0;
  const stop = () => { clearTimeout(t); clearInterval(t); t = 0; };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    act(a);
    if (a === 'rotate' || a === 'drop') return;
    t = setTimeout(() => { t = setInterval(() => act(a), UI.repeatMs); }, UI.repeatDelayMs);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
}
els.board.addEventListener('pointerdown', () => act('rotate'));

const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'rotate', ArrowDown: 'down', ' ': 'drop', x: 'rotate' };
addEventListener('keydown', (e) => {
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { setPaused(!paused); return; }
  if (e.key === 'Enter' && (!started || game.over)) { start(); return; }
  const a = KEYS[e.key];
  if (!a) return;
  e.preventDefault();
  act(a);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
addEventListener('resize', layout);
darkMq.addEventListener('change', draw);
new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

showOverlay('Block Drop', 'Fill a row to clear it.', 'Start');
layout();
requestAnimationFrame((t) => { last = t; loop(t); });
