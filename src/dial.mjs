// The dial: a circle with a knob under the thumb (after football_game's steering dial). Pure, so it is tested alone.
// Push the knob left or right to move (held, it repeats, faster near the rim); push down to ease down;
// flick down and let go to drop; tap the dial or flick up to turn.

export const DIAL = {
  radiusPx: 44, // the circle the knob travels in
  grabRadiusPx: 80, // a touch this close to the centre takes the dial
  deadZonePx: 6, // knob travel that means nothing
  pushShare: 0.45, // share of the radius the knob must travel to act
  repeatSlowMs: 190, // repeat interval just past the push point
  repeatFastMs: 60, // repeat interval at the rim
  firstRepeatMs: 170, // pause before the first repeat
  tapMaxMs: 260, // a touch that never pushes and lifts this soon is a tap
  flickMaxMs: 240, // a push to the rim and release this soon is a flick
};

// Knob position for a thumb at (dx, dy) from the centre: clamped to the circle.
export function knob(dx, dy, cfg = DIAL) {
  const d = Math.hypot(dx, dy);
  if (d <= cfg.radiusPx) return { x: dx, y: dy };
  return { x: (dx / d) * cfg.radiusPx, y: (dy / d) * cfg.radiusPx };
}

// Which way the knob is pushed, or null inside the push point. Screen y grows downward.
export function direction(k, cfg = DIAL) {
  const d = Math.hypot(k.x, k.y);
  if (d < Math.max(cfg.deadZonePx, cfg.pushShare * cfg.radiusPx)) return null;
  if (Math.abs(k.x) >= Math.abs(k.y)) return k.x > 0 ? 'right' : 'left';
  return k.y > 0 ? 'down' : 'up';
}

// How often a held push repeats: slower just past the push point, fastest at the rim.
export function repeatMs(k, cfg = DIAL) {
  const push = cfg.pushShare * cfg.radiusPx;
  const t = Math.min(1, Math.max(0, (Math.hypot(k.x, k.y) - push) / (cfg.radiusPx - push)));
  return Math.round(cfg.repeatSlowMs + (cfg.repeatFastMs - cfg.repeatSlowMs) * t);
}

// What letting go does: 'rotate' for a tap or a flick up, 'drop' for a flick down, else nothing.
// pushedAt: when the knob first passed the push point (null if never); heldMs: time from touch to release;
// dir: the push direction at release; acted: whether a held push already moved the piece.
export function release({ heldMs, pushedAt, dir, acted, now }, cfg = DIAL) {
  if (pushedAt === null) return heldMs <= cfg.tapMaxMs ? 'rotate' : null;
  const quick = now - pushedAt <= cfg.flickMaxMs;
  if (dir === 'up' && quick) return 'rotate';
  if (dir === 'down' && quick && !acted) return 'drop';
  return null;
}
