// Swipe controls: turns one finger's path into game actions. Pure (no DOM), so it is tested on its own.
// Drag sideways: one column per `cellPx`. Drag down: one row per `cellPx`. Flick down: drop. Tap or flick up: turn.

export const GESTURE = {
  lockPx: 10, // movement before the drag picks an axis
  tapMaxPx: 10, // a touch that moves less than this...
  tapMaxMs: 280, // ...and lifts within this is a tap
  flickPxPerMs: 0.9, // release speed that counts as a flick
  flickMinPx: 36, // and the least distance a flick must cover
  sampleMs: 90, // the window the release speed is measured over
};

export function createSwipe({ cellPx = 24, cfg = GESTURE } = {}) {
  let start = null; // { x, y, t }
  let anchor = null; // where the next column or row is counted from
  let axis = null; // 'x' | 'y' | null
  let samples = [];
  let fastDown = false; // a quick downward drag is held back as a possible flick, not eased row by row

  const speedY = (t) => {
    const recent = samples.filter((s) => t - s.t <= cfg.sampleMs);
    if (recent.length < 2) return 0;
    const a = recent[0];
    const b = recent[recent.length - 1];
    return b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0;
  };

  return {
    setCell(px) { cellPx = px; },
    down(x, y, t) {
      start = { x, y, t };
      anchor = { x, y };
      axis = null;
      samples = [{ x, y, t }];
      fastDown = false;
      return [];
    },
    move(x, y, t) {
      if (!start) return [];
      samples.push({ x, y, t });
      const dx = x - start.x;
      const dy = y - start.y;
      if (!axis) {
        if (Math.hypot(dx, dy) < cfg.lockPx) return [];
        axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
      const out = [];
      if (axis === 'x') {
        const steps = Math.trunc((x - anchor.x) / cellPx);
        for (let i = 0; i < Math.abs(steps); i++) out.push(steps > 0 ? 'right' : 'left');
        anchor.x += steps * cellPx;
      } else {
        const v = speedY(t);
        if (v >= cfg.flickPxPerMs) fastDown = true;
        else if (fastDown && v < cfg.flickPxPerMs / 2) { fastDown = false; anchor.y = y; } // slowed down: ease again from here
        if (fastDown) return out;
        const steps = Math.trunc((y - anchor.y) / cellPx);
        if (steps > 0) {
          for (let i = 0; i < steps; i++) out.push('down');
          anchor.y += steps * cellPx;
        }
      }
      return out;
    },
    up(x, y, t) {
      if (!start) return [];
      samples.push({ x, y, t });
      const dx = x - start.x;
      const dy = y - start.y;
      const v = speedY(t);
      const s = start;
      start = null;
      if (!axis && Math.hypot(dx, dy) < cfg.tapMaxPx && t - s.t <= cfg.tapMaxMs) return ['rotate'];
      if (axis === 'y') {
        if (dy >= cfg.flickMinPx && v >= cfg.flickPxPerMs) return ['drop'];
        if (dy <= -cfg.flickMinPx) return ['rotate'];
      }
      return [];
    },
    cancel() { start = null; },
  };
}
