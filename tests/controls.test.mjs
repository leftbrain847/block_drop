import { test } from 'node:test';
import assert from 'node:assert';
import { DIAL, direction, knob, release, repeatMs } from '../src/dial.mjs';
import { createSwipe } from '../src/gesture.mjs';
import { SETTINGS, clampSlider, defaults, option, parseSettings } from '../src/settings.mjs';
import { CONFIG, createGame, dropInterval, hardDrop, makeRng } from '../src/engine.mjs';

const R = DIAL.radiusPx;

test('dial: knob stays inside the circle', () => {
  assert.deepStrictEqual(knob(10, 0), { x: 10, y: 0 });
  const k = knob(300, 0);
  assert.equal(k.x, R);
  assert.ok(Math.hypot(...Object.values(knob(200, 200))) <= R + 1e-9);
});

test('dial: directions past the push point only', () => {
  assert.equal(direction({ x: R * 0.3, y: 0 }), null);
  assert.equal(direction({ x: R, y: 0 }), 'right');
  assert.equal(direction({ x: -R, y: 5 }), 'left');
  assert.equal(direction({ x: 3, y: R }), 'down');
  assert.equal(direction({ x: 0, y: -R }), 'up');
});

test('dial: repeats faster near the rim', () => {
  assert.equal(repeatMs({ x: R, y: 0 }), DIAL.repeatFastMs);
  assert.equal(repeatMs({ x: DIAL.pushShare * R, y: 0 }), DIAL.repeatSlowMs);
});

test('dial: tap turns, quick flick down drops, flick up turns, slow hold does nothing on release', () => {
  assert.equal(release({ heldMs: 100, pushedAt: null, dir: null, acted: false, now: 100 }), 'rotate');
  assert.equal(release({ heldMs: 900, pushedAt: null, dir: null, acted: false, now: 900 }), null);
  assert.equal(release({ heldMs: 150, pushedAt: 50, dir: 'down', acted: false, now: 150 }), 'drop');
  assert.equal(release({ heldMs: 600, pushedAt: 50, dir: 'down', acted: true, now: 600 }), null, 'a held ease-down never drops');
  assert.equal(release({ heldMs: 120, pushedAt: 40, dir: 'up', acted: false, now: 120 }), 'rotate');
  assert.equal(release({ heldMs: 120, pushedAt: 40, dir: 'right', acted: true, now: 120 }), null);
});

test('swipe: tap turns', () => {
  const s = createSwipe({ cellPx: 20 });
  s.down(0, 0, 0);
  assert.deepStrictEqual(s.up(3, 2, 120), ['rotate']);
});

test('swipe: drag sideways moves one column per cell of travel, both ways', () => {
  const s = createSwipe({ cellPx: 20 });
  s.down(100, 100, 0);
  const out = [...s.move(130, 102, 50), ...s.move(165, 103, 100), ...s.move(125, 103, 200)];
  assert.deepStrictEqual(out, ['right', 'right', 'right', 'left']); // 160 back to 125 is one full column
  assert.deepStrictEqual(s.up(125, 103, 400), []);
});

test('swipe: slow drag down eases; fast flick down drops without easing', () => {
  const slow = createSwipe({ cellPx: 20 });
  slow.down(0, 0, 0);
  const eased = [];
  for (let t = 1; t <= 10; t++) eased.push(...slow.move(0, t * 8, t * 50));
  assert.ok(eased.length >= 3 && eased.every((a) => a === 'down'));
  assert.deepStrictEqual(slow.up(0, 80, 520), []);

  const fast = createSwipe({ cellPx: 20 });
  fast.down(0, 0, 0);
  const moved = [...fast.move(0, 30, 16), ...fast.move(0, 70, 32), ...fast.move(0, 110, 48)];
  assert.deepStrictEqual(moved, []);
  assert.deepStrictEqual(fast.up(0, 130, 60), ['drop']);
});

test('swipe: flick up turns', () => {
  const s = createSwipe({ cellPx: 20 });
  s.down(0, 100, 0);
  s.move(0, 70, 20);
  assert.deepStrictEqual(s.up(0, 40, 40), ['rotate']);
});

test('settings: defaults, bad values fall back one by one, sliders clamp and snap', () => {
  const d = defaults();
  assert.equal(d.controls, 'dial');
  assert.deepStrictEqual(parseSettings(null), d);
  assert.deepStrictEqual(parseSettings('not json'), d);
  const p = parseSettings(JSON.stringify({ controls: 'swipe', pace: 'warp', startLevel: 99, swipe: 23, grain: 'x' }));
  assert.equal(p.controls, 'swipe');
  assert.equal(p.pace, d.pace);
  assert.equal(p.startLevel, SETTINGS.sliders.startLevel.max);
  assert.equal(p.swipe, 24);
  assert.equal(p.grain, d.grain);
  assert.equal(clampSlider('startLevel', -4), 1);
});

test('settings: difficulty scales the fall speed; start level starts the game there', () => {
  const calm = option('pace', 'calm').value;
  assert.ok(dropInterval(1, CONFIG, calm) > dropInterval(1, CONFIG, 1));
  assert.ok(dropInterval(1, CONFIG, option('pace', 'fierce').value) < dropInterval(1, CONFIG, 1));
  const g = createGame({ rng: makeRng(1), startLevel: 4 });
  assert.equal(g.level, 4);
  assert.ok(dropInterval(g.level) < dropInterval(1));
  assert.equal(option('pace', 'nonsense').id, SETTINGS.choices.pace.default);
});

test('a top-out lock never reports a stale line clear', () => {
  const g = createGame({ rng: makeRng(3) });
  g.lastClear = 2;
  g.piece = { ...g.piece, y: -3 };
  g.board[0] = g.board[0].map(() => 1); g.board[0][0] = 0;
  g.board[1] = g.board[1].map(() => 1); g.board[1][0] = 0;
  for (let i = 0; i < 20 && !g.over; i++) { hardDrop(g); }
  assert.ok(g.over);
  assert.equal(g.lastClear, 0);
});
