# TIDEFALL

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/wellinprojxk-blip/tidefall-voxel-island/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard)
[![reward](https://make.fun/badge/make-minecraft-01/wellinprojxk-blip/tidefall-voxel-island/reward.svg)](https://make.fun/bounty/make-minecraft-01)

A voxel island game where the sea is the clock.

Every 96 seconds the ocean breathes: it drains six blocks, laying bare a ring of wet seabed and coral, then floods
the beach again. The eight pearls you need sit on that seabed, so the only time to dig is low tide — and the only
safe place to build is above the high-water line. Mine the pearls, raise a lighthouse ten blocks clear of the
highest tide, climb it and light the beacon before the sea takes your three hearts.

## The twist

The tide is a rule, not scenery. Blocks below the waterline refuse to be mined, so each cycle gives you a window
to sprint out onto the exposed reef, dig, and get back before the water returns. Overbuild into the flood zone and
your own tower will be swallowed while you are standing on it. A good build is one the sea cannot reach.

## Blocks and world

An island of dune sand, wet sand, basalt, palm trunks and fronds, coral, lagoon glass and shells, generated from a
seed and meshed in chunks with flat per-face shading. Pearls are white nodes on the seabed ring; the lighthouse
counts only blocks you place yourself.

## Controls

- **WASD** walk, **Shift** sprint, **Space** jump/swim
- **Mouse** look, **LMB** mine, **RMB** place
- **1–6** choose a block: sand, stone, wood, leaf, coral, glass
- **E** light the beacon at the top of a finished lighthouse
- **M** mute, **R** restart
- **Esc** releases the mouse

## Run it

The game is static files in `game/` and needs no build step or network access. Serve the folder with any static
server:

```
node serve.ts          # http://localhost:8080
```

Open it in desktop Chrome. `?shot=low|high|win|title&seed=7` stages the scenes used for `screenshots/`.

## Hand-in

`node main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` there. Outside
the grader, point it at a local folder:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Screenshots

- `screenshots/1-low.jpg` — low tide, the exposed seabed ring, pearls and coral (cover)
- `screenshots/2-high.jpg` — high tide, the lighthouse standing above the flooded beach
- `screenshots/3-title.jpg` — title screen
- `screenshots/4-win.jpg` — the beacon lit, final score and restart

MIT licensed.
