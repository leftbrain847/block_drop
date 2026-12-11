# Block Drop

A calm, minimal falling-block puzzle game: one self-contained page, playable on phone (buttons) or desktop (keys).

## Run
```
node scripts/build.mjs        # writes dist/block-drop.html; open it in a browser
```
No dependencies (Node 22+). Phone: the dial (push to move, flick down to drop, tap to turn) or swipes on the board; buttons are a setting (gear). Keys: ← → move, ↑ turn, ↓ down, space drop, P pause.

## Test
```
node --test
```

## Deployed
- Live: none (no hosted link yet; the day's build is a Claude artifact; public sprint site after the index refresh)
- Day snapshot: `snapshots/2026-12-10 - Block Drop.html` (public) (frozen; never edited)
- Living version: `live/Block Drop.html` (updated by every later change)

## Ship a sprint day
Set `project` in `sprint.config.json`, then freeze the day's page:
```
node scripts/snapshot.mjs <page.html>            # private
node scripts/snapshot.mjs <page.html> --public   # opts in to the public sprint site
```
Commit `snapshots/` to `main` (via PR). The index's nightly refresh logs the day automatically; public pages still have to pass its UAT and secret scan.

After the day, changes refresh the living version instead (never a new snapshot):
```
node scripts/snapshot.mjs <page.html> --live    # live/<Project>.html; the homepage tile opens it
```
