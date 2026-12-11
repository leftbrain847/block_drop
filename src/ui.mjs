// Block Drop page: draws the board, handles the dial, swipes, buttons and keys, and the settings sheet.
// Rules live in engine.mjs, swipe reading in gesture.mjs, the dial in dial.mjs, settings in settings.mjs.
import { CONFIG, cellsOf, createGame, dropInterval, hardDrop, move, rotate, step } from './engine.mjs';
import { createSwipe } from './gesture.mjs';
import { DIAL, direction, knob, release, repeatMs } from './dial.mjs';
import { SETTINGS, option, parseSettings } from './settings.mjs';

export const UI = {
  maxCell: 34, // px, largest cell on big screens
  gap: 2, // px between cells
  cellRadius: 0.2, // corner radius as a share of the cell
  repeatDelayMs: 170, // hold a button this long before it repeats
  repeatMs: 55, // then repeat this often
  clearFlashMs: 160,
  bestKey: 'block-drop.best',
  noiseTile: 64, // px, the grain texture's repeating tile
  grainAlphaPerStep: 0.022, // grain strength per slider step
  // Matte plastic: soft light from above, no gloss. Shares of white/black over the base colour.
  plastic: { topLight: 0.16, bottomShade: 0.2, rimLight: 0.22, rimShade: 0.18 },
  // Muted, low-chroma tones: one per shape, light then dark theme.
  tones: {
    light: ['#6f7f99', '#b0925f', '#8673a3', '#6f9479', '#ad7666', '#5f8692', '#9a8f6e'],
    dark: ['#7f90ab', '#c09f6c', '#9886b4', '#80a68a', '#bd8676', '#7098a4', '#ab9f7d'],
  },
};

const $ = (id) => document.getElementById(id);
const els = {
  board: $('board'), next: $('next'), score: $('score'), lines: $('lines'), level: $('level'), best: $('best'), hint: $('hint'),
  overlay: $('overlay'), oTitle: $('overlay-title'), oSub: $('overlay-sub'), oBtn: $('overlay-btn'), pause: $('pause'),
  gear: $('gear'), scrim: $('sheet-scrim'), sheetBody: $('sheet-body'), done: $('sheet-done'), stage: document.querySelector('.stage'),
  dial: $('dial'), knob: $('knob'),
};
const darkMq = matchMedia('(prefers-color-scheme: dark)');
// The host page may force a theme with data-theme on <html>; otherwise follow the system.
const isDark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && darkMq.matches); };
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function store(op, key, value) {
  try { return op === 'get' ? localStorage.getItem(key) : localStorage.setItem(key, value); } catch { return null; /* storage blocked: lasts this visit */ }
}

let settings = parseSettings(store('get', SETTINGS.key));
let game = createGame({ startLevel: settings.startLevel });
let paused = false;
let started = false;
let sheetOpen = false;
let last = 0;
let acc = 0;
let flashUntil = 0;
let cell = 24;
let best = Number(store('get', UI.bestKey)) || 0;
const swipe = createSwipe({ cellPx: settings.swipe });

// ---------- Matte plastic blocks: each tone drawn once per size, then stamped ----------

let sprites = new Map();
let noise = null;

function noiseTile() {
  if (noise) return noise;
  const n = UI.noiseTile;
  noise = document.createElement('canvas');
  noise.width = n;
  noise.height = n;
  const ctx = noise.getContext('2d');
  const img = ctx.createImageData(n, n);
  let s = 0x9e3779b9;
  for (let i = 0; i < img.data.length; i += 4) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    const v = (s >>> 24) > 127 ? 255 : 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = (s >>> 8) & 255;
  }
  ctx.putImageData(img, 0, 0);
  return noise;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function sprite(color, size) {
  const dpr = window.devicePixelRatio || 1;
  const key = `${color}|${size}|${dpr}|${settings.finish}|${settings.grain}`;
  let c = sprites.get(key);
  if (c) return c;
  const px = Math.max(1, Math.round(size * dpr));
  c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d');
  const g = (UI.gap / 2) * dpr;
  const s = px - 2 * g;
  const r = s * UI.cellRadius;
  roundRect(ctx, g, g, s, s, r);
  ctx.fillStyle = color;
  ctx.fill();
  if (settings.finish === 'matte') {
    const P = UI.plastic;
    ctx.save();
    roundRect(ctx, g, g, s, s, r);
    ctx.clip();
    const light = ctx.createLinearGradient(0, g, 0, g + s);
    light.addColorStop(0, `rgba(255,255,255,${P.topLight})`);
    light.addColorStop(0.45, 'rgba(255,255,255,0)');
    light.addColorStop(1, `rgba(0,0,0,${P.bottomShade})`);
    ctx.fillStyle = light;
    ctx.fillRect(g, g, s, s);
    if (settings.grain > 0) {
      ctx.globalAlpha = settings.grain * UI.grainAlphaPerStep;
      ctx.fillStyle = ctx.createPattern(noiseTile(), 'repeat');
      ctx.fillRect(g, g, s, s);
      ctx.globalAlpha = 1;
    }
    // Moulded edge: a soft lit rim on top, a shaded one underneath.
    const lw = Math.max(1, dpr);
    ctx.lineWidth = lw * 2;
    ctx.strokeStyle = `rgba(255,255,255,${P.rimLight})`;
    roundRect(ctx, g, g + lw, s, s, r);
    ctx.stroke();
    ctx.strokeStyle = `rgba(0,0,0,${P.rimShade})`;
    roundRect(ctx, g, g - lw, s, s, r);
    ctx.stroke();
    ctx.restore();
  }
  sprites.set(key, c);
  return c;
}

function well(ctx, x, y, size, color) {
  const g = UI.gap / 2;
  const s = size - UI.gap;
  ctx.fillStyle = color;
  roundRect(ctx, x + g, y + g, s, s, s * UI.cellRadius);
  ctx.fill();
}

// ---------- Layout and drawing ----------

function layout() {
  const stage = els.stage.getBoundingClientRect();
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
      if (v) ctx.drawImage(sprite(tones[v - 1], cell), x * cell, y * cell, cell, cell);
      else well(ctx, x * cell, y * cell, cell, grid);
    }
  }
  if (!game.over) {
    const p = game.piece;
    const img = sprite(tones[p.shape], cell);
    for (const [x, y] of cellsOf(p.shape, p.rot)) {
      if (p.y + y >= 0) ctx.drawImage(img, (p.x + x) * cell, (p.y + y) * cell, cell, cell);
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
  const img = sprite(tones[game.next], s);
  for (const [x, y] of cells) ctx.drawImage(img, ox + x * s, oy + y * s, s, s);
}

// ---------- Play ----------

function showOverlay(title, sub, btn) {
  els.oTitle.textContent = title;
  els.oSub.textContent = sub;
  els.oBtn.textContent = btn;
  els.overlay.hidden = false;
}

function after(cleared) {
  if (cleared) flashUntil = performance.now() + UI.clearFlashMs;
  if (game.over) {
    if (game.score > best) { best = game.score; store('set', UI.bestKey, String(best)); }
    showOverlay('Game over', `Score ${game.score} · ${game.lines} lines`, 'Play again');
  }
  draw();
}

const live = () => started && !paused && !sheetOpen && !game.over;

function act(a) {
  if (!live()) return;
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
  if (game.over || !started) game = createGame({ startLevel: settings.startLevel });
  started = true;
  paused = false;
  els.pause.textContent = 'Pause';
  els.overlay.hidden = true;
  acc = 0;
  last = performance.now();
  draw();
}

function loop(now) {
  if (live()) {
    acc += now - last;
    const every = dropInterval(game.level, CONFIG, option('pace', settings.pace).value);
    while (acc >= every && !game.over) {
      acc -= every;
      if (!step(game)) after(game.lastClear);
    }
    draw();
  } else if (now < flashUntil + 50) draw();
  last = now;
  requestAnimationFrame(loop);
}

// ---------- Settings sheet (segmented rows and sliders, applied live) ----------

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const HINTS = {
  dial: 'Push to move · flick down to drop · tap to turn',
  swipe: 'Drag to move · flick down to drop · tap to turn',
  buttons: 'Hold an arrow to repeat',
};

function apply() {
  store('set', SETTINGS.key, JSON.stringify(settings));
  const b = document.body.classList;
  b.toggle('pad-on', settings.controls === 'buttons');
  b.toggle('dial-on', settings.controls === 'dial');
  b.toggle('side-left', settings.side === 'left');
  els.hint.textContent = HINTS[settings.controls];
  swipe.setCell(settings.swipe);
  sprites = new Map();
  if (!started) game = createGame({ startLevel: settings.startLevel });
  layout();
}

function segRow(key) {
  const c = SETTINGS.choices[key];
  const row = el('div', 'set-row');
  const label = el('h3', 'set-label', c.heading);
  label.id = `set-${key}`;
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-labelledby', label.id);
  const blurb = el('p', 'set-blurb');
  const buttons = c.options.map((o) => {
    const b = el('button', 'seg-opt', o.label);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => choose(o.id));
    return b;
  });
  const paint = () => c.options.forEach((o, i) => {
    const on = settings[key] === o.id;
    buttons[i].classList.toggle('on', on);
    buttons[i].setAttribute('aria-checked', String(on));
    buttons[i].tabIndex = on ? 0 : -1;
    if (on) blurb.textContent = o.note;
  });
  function choose(id) { settings = { ...settings, [key]: id }; paint(); apply(); }
  seg.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const i = c.options.findIndex((o) => o.id === settings[key]);
    const j = Math.min(c.options.length - 1, Math.max(0, i + d));
    choose(c.options[j].id);
    buttons[j].focus();
  });
  seg.append(...buttons);
  paint();
  row.append(label, seg, blurb);
  return row;
}

function sliderRow(key) {
  const s = SETTINGS.sliders[key];
  const row = el('div', 'set-row');
  const head = el('div', 'set-head');
  const label = el('label', 'set-label', s.heading);
  label.htmlFor = `set-${key}`;
  const value = el('span', 'set-value', `${settings[key]}${s.unit}`);
  const range = el('input', 'set-range');
  Object.assign(range, { type: 'range', id: `set-${key}`, min: s.min, max: s.max, step: s.step, value: settings[key] });
  range.addEventListener('input', () => {
    settings = { ...settings, [key]: Number(range.value) };
    value.textContent = `${settings[key]}${s.unit}`;
    apply();
  });
  head.append(label, value);
  row.append(head, range, el('p', 'set-blurb', s.note));
  return row;
}

function buildSheet() {
  els.sheetBody.replaceChildren(
    segRow('controls'), segRow('side'), sliderRow('swipe'),
    segRow('pace'), sliderRow('startLevel'),
    segRow('finish'), sliderRow('grain'),
  );
}

function openSheet() {
  sheetOpen = true;
  els.scrim.hidden = false;
  els.done.focus();
}
function closeSheet() {
  sheetOpen = false;
  els.scrim.hidden = true;
  last = performance.now();
  els.gear.focus();
}

// ---------- Input ----------

els.oBtn.addEventListener('click', () => (paused ? setPaused(false) : start()));
els.pause.addEventListener('click', () => (started ? setPaused(!paused) : start()));
els.gear.addEventListener('click', openSheet);
els.done.addEventListener('click', closeSheet);
els.scrim.addEventListener('pointerdown', (e) => { if (e.target === els.scrim) closeSheet(); });

// Buttons: tap once, or hold to repeat (except turn and drop).
for (const b of document.querySelectorAll('.pad button')) {
  const a = b.dataset.act;
  let t = 0;
  const stop = () => { clearTimeout(t); clearInterval(t); t = 0; };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (t) return; // already held by another finger: one repeat per button
    act(a);
    if (a === 'rotate' || a === 'drop') return;
    t = setTimeout(() => { t = setInterval(() => act(a), UI.repeatMs); }, UI.repeatDelayMs);
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
}

// Swipes on the whole stage (dial and swipe modes). A swipe belongs to the piece it started on: once that piece lands,
// the rest is ignored, so a flick can never drop the next piece too. In button mode a tap on the board turns the piece.
let swipePiece = -1;
let swipeId = null;
els.stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.overlay') || swipeId !== null) return;
  if (settings.controls === 'buttons') { if (e.target === els.board) act('rotate'); return; }
  swipeId = e.pointerId;
  els.stage.setPointerCapture(e.pointerId);
  swipePiece = game.spawned;
  swipe.down(e.clientX, e.clientY, e.timeStamp);
});
const runSwipe = (actions) => { for (const a of actions) if (game.spawned === swipePiece) act(a); };
els.stage.addEventListener('pointermove', (e) => { if (e.pointerId === swipeId) runSwipe(swipe.move(e.clientX, e.clientY, e.timeStamp)); });
els.stage.addEventListener('pointerup', (e) => { if (e.pointerId === swipeId) { swipeId = null; runSwipe(swipe.up(e.clientX, e.clientY, e.timeStamp)); } });
els.stage.addEventListener('pointercancel', (e) => { if (e.pointerId === swipeId) { swipeId = null; swipe.cancel(); } });

// The dial: the knob follows the thumb; a push acts at once (down waits a beat, so a quick flick can drop instead),
// then repeats while held, faster near the rim. Like a swipe, a hold ends with its piece.
const D = { id: null, cx: 0, cy: 0, t0: 0, k: { x: 0, y: 0 }, dir: null, pushedAt: null, acted: false, timer: 0, piece: -1 };
function dialStop() { clearTimeout(D.timer); D.timer = 0; }
function dialTick() {
  if (game.spawned !== D.piece || !D.dir || D.dir === 'up') return;
  act(D.dir);
  D.acted = true;
  D.timer = setTimeout(dialTick, repeatMs(D.k));
}
function dialMove(x, y, now) {
  D.k = knob(x - D.cx, y - D.cy);
  els.knob.style.transform = `translate(${D.k.x}px, ${D.k.y}px)`;
  const dir = direction(D.k);
  if (dir === D.dir) return;
  dialStop();
  D.dir = dir;
  if (!dir) return;
  if (D.pushedAt === null) D.pushedAt = now;
  if (dir === 'left' || dir === 'right') dialTick();
  else if (dir === 'down') D.timer = setTimeout(dialTick, DIAL.firstRepeatMs);
}
els.dial.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (D.id !== null) return;
  // Pushes count from where the thumb lands, not the dial's centre, so a tap anywhere on it turns.
  Object.assign(D, { id: e.pointerId, cx: e.clientX, cy: e.clientY, t0: e.timeStamp, dir: null, pushedAt: null, acted: false, piece: game.spawned });
  els.dial.setPointerCapture(e.pointerId);
  els.dial.classList.add('held');
  dialMove(e.clientX, e.clientY, e.timeStamp);
});
els.dial.addEventListener('pointermove', (e) => { if (e.pointerId === D.id) dialMove(e.clientX, e.clientY, e.timeStamp); });
function dialEnd(e, cancelled) {
  if (e.pointerId !== D.id) return;
  dialStop();
  const a = cancelled ? null : release({ heldMs: e.timeStamp - D.t0, pushedAt: D.pushedAt, dir: D.dir, acted: D.acted, now: e.timeStamp });
  if (a && game.spawned === D.piece) act(a);
  D.id = null;
  D.dir = null;
  els.dial.classList.remove('held');
  els.knob.style.transform = '';
}
els.dial.addEventListener('pointerup', (e) => dialEnd(e, false));
els.dial.addEventListener('pointercancel', (e) => dialEnd(e, true));

const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'rotate', ArrowDown: 'down', ' ': 'drop', x: 'rotate' };
addEventListener('keydown', (e) => {
  if (sheetOpen) { if (e.key === 'Escape') closeSheet(); return; }
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { e.preventDefault(); setPaused(!paused); return; }
  if (e.key === 'Enter' && (!started || game.over)) { e.preventDefault(); start(); return; }
  const a = KEYS[e.key];
  if (!a) return;
  e.preventDefault();
  act(a);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
addEventListener('resize', layout);
const retheme = () => { sprites = new Map(); draw(); };
darkMq.addEventListener('change', retheme);
new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

buildSheet();
showOverlay('Block Drop', 'Fill a row to clear it.', 'Start');
apply();
requestAnimationFrame((t) => { last = t; loop(t); });
