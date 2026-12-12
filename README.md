[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/jacky01234567890/lantern-cartographer/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/jacky01234567890/lantern-cartographer/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

# Lantern Cartographer

Five dusk labyrinths. One lantern. A map that only exists where you have walked.

You are the cartographer of the hedge gardens, charting each labyrinth by
lantern light before your oil runs out. The chart in the sidebar starts as
blank parchment and fills in only where you have actually been — so every
wrong turn is ink on the page, and every dead end costs oil. Lay a glowing
thread to mark the way back, sight the gate with your compass when the
hedges all look alike, gather atlas stars and oil flasks from the far
corners, and reach the glowing gate to draw the level into your atlas.

## How to play

- **Walk:** `WASD` / arrow keys (hold to keep walking), click any reachable
  path to stroll there, or swipe on touch screens.
- **Thread (`T`):** toggle laying a glowing rose thread behind you. It shows
  on the maze and on your chart; spools found in the maze extend it.
- **Compass (`C`):** spend a charge to sight the gate — a needle over your
  head points the way and the chart reveals the gate for a few seconds.
- **Oil:** drains with time and sputters away at dead ends. As it falls,
  your lantern light visibly shrinks. Oil flasks refill it; an empty lantern
  ends the run.
- **Pause** `P` / `Esc`, **restart** `R`, **mute** `M`. Sidebar buttons work
  with the mouse too.
- **Scoring:** atlas stars, pickups, speed against par, oil remaining and
  how much of the labyrinth you charted. Each level rates 1–3 stars and
  unlocks the next; best scores persist locally.

The five labyrinths — Hedge Dusk, Bamboo Grove, Autumn Maze, Stone Crypt and
Midnight Garden — grow larger and darker, each with its own palette, oil
pressure and par time. Mazes are generated procedurally (recursive
backtracker with braided loops) from a per-attempt seed, with the gate placed
at the farthest reachable cell.

## Run locally

The game is plain static files with no dependencies and no network requests.
Serve the `game/` folder with any static server, for example:

```sh
cd game
python3 -m http.server 8080
# then open the local address it prints, in a desktop browser
```

(ES modules need a server; opening `index.html` as a file will not load them.)

Screenshot states used for the entry images are staged by the game itself:
append `?shot=cover`, `?shot=tools`, `?shot=deep` or `?shot=win` to the URL
to see a deterministic mid-run, compass, deep-level or level-complete scene.

## Build the entry dossier

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`
using the vendored `vendor/makefun-game.ts`. Running it twice produces a
byte-identical dossier.

## Layout

- `game/index.html` + `game/css/style.css` — page shell.
- `game/js/main.js` — boot, loop, walking queue, progression, shot staging.
- `game/js/game-state.js` — the rules: oil, thread, compass, pickups, scoring.
- `game/js/maze-generator.js` — seeded maze generation, braiding, pathfinding.
- `game/js/levels.js` — the five labyrinths and their palettes.
- `game/js/renderer.js` — hedge/stone tiles, gate, cartographer, lantern light.
- `game/js/minimap.js` — the fog-of-war chart that fills as you walk.
- `game/js/hud.js` — sidebar ledger, menu, pause and results panels.
- `game/js/input.js` — keyboard, mouse and touch intents.
- `game/js/audio.js` — procedural WebAudio: footsteps, chimes, win arpeggio.
- `game/js/rng.js` — deterministic seeded randomness.
- `screenshots/` — four 1280×720 renders of the game.
- `main.ts`, `vendor/makefun-game.ts` — entry program and vendored dossier kit.

## License

MIT — see [LICENSE](LICENSE).
