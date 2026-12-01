[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/lindaay1/ember-isle-survival/rank.svg)](https://make.fun/c/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/lindaay1/ember-isle-survival/reward.svg)](https://make.fun/c/best-survival-game-20261130-2200)

# Ember Isle: Last Light

A complete survival game in a desktop browser, built for the make.fun
"Make the best survival game" bounty. You are Mara, a lighthouse keeper
wrecked on a volcanic island. Gather by day, build a fire, keep the ash
hounds at bay — and light the signal pyre to be rescued at dawn.

All art is drawn in code and all sounds are synthesised with WebAudio.
No assets are loaded from anywhere: the game plays fully offline from
static files.

## How to play

Open `game/index.html` (or serve `game/` with `node serve.ts` and open
http://localhost:8080).

| Key / mouse | Action |
|---|---|
| `WASD` / arrows | Move |
| Click | Gather a tree, rock, bush or tide pool — or swing at a hound |
| `E` | Gather the nearest resource |
| `Space` | Attack toward the mouse |
| `B` then `1–5` | Build menu: campfire, torch, spear, shelter, signal pyre |
| `Q` | Eat a berry (or cooked fish if no berries) |
| `C` | Cook raw fish at a lit campfire |
| `F` | Light the signal pyre |
| `E` near a shelter at night | Sleep till dawn (+25 HP) |
| `R` | Restart after the end |

## Surviving

- **Day** (100 s) is for gathering: wood from palms, stone from rocks,
  berries from bushes, raw fish from tide pools.
- **Night** (55 s) brings ash hounds and the cold. Stay near firelight
  or your warmth drains — and when it is gone, your health follows.
- **Hunger** drains always. Berries help, cooked fish helps much more.
- **Build** in order: a campfire to cook and to hold the hounds off, a
  shelter to sleep the night away, then the signal pyre (8 wood + 4 stone).
- **Win** by lighting the pyre and surviving until dawn. **Lose** by
  starving, freezing, or being torn down in the dark.

## For the entry

- `main.ts` hands the game in: it copies `game/` and `screenshots/` to
  `/output` and writes `/output/dossier.json` with the vendored
  `vendor/makefun-game.ts`.
- `node capture.mjs` retakes the 4 screenshots from the game's own code
  (`?shot=start|gather|night|pyre`, fixed seed 7, deterministic autopilot).
- `node playtest.mjs` plays the game in headless Chromium: 12 checks,
  title → play → gather → build → night hounds → eat → die → restart.
- `MAKEFUN_OUTPUT_DIR=out node main.ts` stages the entry locally; run it
  twice and the two outputs are byte-identical.
