# Build and design

- **Sprint_template page, not app_builder (2026-12-11).** The repo was created from sprint_template, and a solo offline game needs no server, so it ships as one self-contained page (`scripts/build.mjs` inlines `src/`). No dependencies. Moving to app_builder later (friends link, Play) is a separate decision.
- **Original look, no third-party IP.** Name "Block Drop"; 9×16 board (not the familiar 10×20); muted low-chroma tones with the falling piece in plain ink; no ghost piece or hold; own scoring table and level curve (`CONFIG` in `src/engine.mjs`). Never use another game's name, logo, colours, music or terms.
- **Pure rules module.** `src/engine.mjs` has no DOM so `node --test` covers the rules; `src/ui.mjs` only draws and handles input.
