// Player settings: the gear sheet's choices and sliders. Pure (no DOM); stored as JSON in localStorage.
// Anything missing or unreadable falls back to the default, one setting at a time.

export const SETTINGS = {
  key: 'block-drop.settings.v1',
  choices: {
    controls: {
      heading: 'Controls',
      options: [
        { id: 'dial', label: 'Dial', note: 'Push the knob to move or ease down, flick down to drop, tap it to turn. Swipes on the board work too.' },
        { id: 'swipe', label: 'Swipes', note: 'Drag on the board to move, tap to turn, drag down to ease down, flick down to drop.' },
        { id: 'buttons', label: 'Buttons', note: 'On-screen buttons under the board. Hold an arrow to repeat.' },
      ],
      default: 'dial',
    },
    side: {
      heading: 'Dial side',
      options: [
        { id: 'right', label: 'Right', note: 'Dial under the right thumb, Turn under the left.' },
        { id: 'left', label: 'Left', note: 'Dial under the left thumb, Turn under the right.' },
      ],
      default: 'right',
    },
    pace: {
      heading: 'Difficulty',
      options: [
        { id: 'calm', label: 'Calm', value: 1.5, note: 'Pieces fall at two-thirds speed.' },
        { id: 'steady', label: 'Steady', value: 1, note: 'The standard pace.' },
        { id: 'brisk', label: 'Brisk', value: 0.75, note: 'A third faster from the start.' },
        { id: 'fierce', label: 'Fierce', value: 0.55, note: 'Nearly twice as fast. For warmed-up hands.' },
      ],
      default: 'steady',
    },
    finish: {
      heading: 'Finish',
      options: [
        { id: 'matte', label: 'Matte', note: 'Solid blocks with a soft grain, like moulded plastic.' },
        { id: 'flat', label: 'Flat', note: 'Plain colour, no texture.' },
      ],
      default: 'matte',
    },
  },
  sliders: {
    startLevel: { heading: 'Start level', min: 1, max: 10, step: 1, default: 1, unit: '', note: 'New games begin here. Takes effect on the next game.' },
    swipe: { heading: 'Swipe distance', min: 14, max: 40, step: 2, default: 24, unit: ' px', note: 'How far a finger travels to move one column. Shorter is more sensitive.' },
    grain: { heading: 'Grain', min: 0, max: 10, step: 1, default: 5, unit: '', note: 'How much texture shows on matte blocks.' },
  },
};

export function defaults() {
  const out = {};
  for (const [k, c] of Object.entries(SETTINGS.choices)) out[k] = c.default;
  for (const [k, s] of Object.entries(SETTINGS.sliders)) out[k] = s.default;
  return out;
}

export function clampSlider(key, v) {
  const s = SETTINGS.sliders[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) return s.default;
  const snapped = s.min + Math.round((v - s.min) / s.step) * s.step;
  return Math.min(s.max, Math.max(s.min, snapped));
}

export function parseSettings(raw) {
  const out = defaults();
  if (!raw) return out;
  let v;
  try { v = JSON.parse(raw); } catch { return out; }
  if (!v || typeof v !== 'object') return out;
  for (const [k, c] of Object.entries(SETTINGS.choices)) if (c.options.some((o) => o.id === v[k])) out[k] = v[k];
  for (const k of Object.keys(SETTINGS.sliders)) if (k in v) out[k] = clampSlider(k, v[k]);
  return out;
}

export function option(key, id) {
  const c = SETTINGS.choices[key];
  return c.options.find((o) => o.id === id) ?? c.options.find((o) => o.id === c.default);
}
