// Screenshot scenes for Ember Isle: Last Light.
// Each scene plays the real rules forward from a fresh world with a fixed
// seed, steered by a small autopilot, so the frame is what a short game
// really looks like — and the same seed always gives the same frame.
// The game is staged synchronously at load (?shot=start|gather|night|pyre),
// then rendered once; the capture script waits for window.__shotReady.
import { DAY_SECONDS, NIGHT_SECONDS, HOUND } from './config.js';
import {
  update,
  movePlayer,
  harvest,
  nearestNode,
  tryPlace,
  lightPyre,
  toast,
} from './world.js';

const STEP = 1 / 60;

function grant(state, wood, stone, berry, fish) {
  state.inv.wood += wood;
  state.inv.stone += stone;
  state.inv.berry += berry;
  state.inv.fish += fish;
}

function walkTo(game, tx, ty, maxSeconds) {
  const state = game.state;
  const steps = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const d = Math.hypot(tx - state.player.x, ty - state.player.y);
    if (d < 12) break;
    movePlayer(state, tx - state.player.x, ty - state.player.y, STEP);
    game.stepWorld(STEP);
    if (state.screen !== 'play') break;
  }
}

function advance(game, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    game.stepWorld(STEP);
    if (game.state.screen !== 'play') break;
  }
}

// Gather with a simple autopilot: walk to the nearest node of the kind the
// inventory still needs, harvest it, repeat until the targets are met.
function autopilotGather(game, seconds) {
  const state = game.state;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (state.inv.wood >= 4 && state.inv.stone >= 2 && state.inv.berry >= 2) break;
    const want = state.inv.wood < 4 ? 'palm' : state.inv.stone < 2 ? 'rock' : state.inv.berry < 2 ? 'bush' : 'pool';
    const node = nearestNode(state, state.player.x, state.player.y, 900, [want])
      || nearestNode(state, state.player.x, state.player.y, 900);
    if (!node) break;
    const d = Math.hypot(node.x - state.player.x, node.y - state.player.y);
    if (d <= 70) harvest(state, node);
    else movePlayer(state, node.x - state.player.x, node.y - state.player.y, STEP);
    game.stepWorld(STEP);
    if (state.screen !== 'play') break;
  }
}

function spawnHoundAt(state, x, y) {
  state.hounds.push({ x, y, hp: HOUND.hp, biteT: 0, flee: false, growlT: 5 });
}

export function stageShot(game, name, seed) {
  game.reset(seed);
  const state = game.state;
  state.screen = 'play';
  if (name !== 'gather' && name !== 'night' && name !== 'pyre') {
    // Title scene: a quiet morning on the island, keeper at camp.
    state.screen = 'title';
    for (let i = 0; i < 6 / STEP; i += 1) update(state, STEP);
    return;
  }
  if (name === 'gather') {
    autopilotGather(game, 30);
    // End the scene mid-swing at a palm, pouch already filling.
    const palm = nearestNode(state, state.player.x, state.player.y, 320, ['palm']);
    if (palm) {
      walkTo(game, palm.x - 50, palm.y + 10, 6);
      const d = Math.hypot(palm.x - state.player.x, palm.y - state.player.y);
      if (d <= 96) harvest(state, palm);
    }
    return;
  }
  if (name === 'night') {
    grant(state, 12, 8, 4, 2);
    const cx = state.player.x + 60;
    const cy = state.player.y + 40;
    const err = tryPlace(state, 'campfire', cx, cy);
    if (err) toast(state, err);
    walkTo(game, cx - 70, cy + 30, 5);
    state.dayTime = DAY_SECONDS + 12;
    spawnHoundAt(state, state.player.x - 260, state.player.y - 120);
    spawnHoundAt(state, state.player.x + 280, state.player.y + 90);
    spawnHoundAt(state, state.player.x + 120, state.player.y - 300);
    advance(game, 8);
    return;
  }
  // pyre: the signal fire blazing deep at night, hounds closing in.
  grant(state, 30, 20, 6, 4);
  tryPlace(state, 'torch', 0, 0);
  tryPlace(state, 'spear', 0, 0);
  const fx = state.player.x + 70;
  const fy = state.player.y + 30;
  tryPlace(state, 'campfire', fx, fy);
  const px = state.player.x - 90;
  const py = state.player.y + 70;
  tryPlace(state, 'pyre', px, py);
  walkTo(game, px + 60, py - 10, 5);
  lightPyre(state);
  // The scene skips the shelter step, so set the objective to the finale.
  state.stage = 4;
  state.dayTime = DAY_SECONDS + NIGHT_SECONDS - 14;
  spawnHoundAt(state, state.player.x - 300, state.player.y - 160);
  spawnHoundAt(state, state.player.x + 320, state.player.y + 120);
  spawnHoundAt(state, state.player.x + 140, state.player.y - 320);
  spawnHoundAt(state, state.player.x - 160, state.player.y + 300);
  advance(game, 6);
}
