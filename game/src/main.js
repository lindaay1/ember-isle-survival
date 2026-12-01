// Ember Isle: Last Light — game loop and input.
// main.js wires the world simulation, the renderer and the input together. It
// owns the screens (title / play / over / win), the build menu and the
// ?shot= staging used for the entry's screenshots.
import { VIEW, BUILD_ORDER } from './config.js';
import {
  makeWorld,
  update,
  movePlayer,
  harvest,
  swingAt,
  nearestNode,
  nearestStructure,
  tryPlace,
  cookAll,
  eat,
  lightPyre,
  sleepNow,
  toast,
} from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { draw, camera } from './render.js';
import { stageShot } from './shots.js';

const SOUNDS = {
  chop: 'chop', splash: 'splash', pickup: 'pickup', craft: 'craft',
  hurt: 'hurt', swing: 'swing', houndHit: 'houndHit', growl: 'growl',
  cook: 'cook', dawn: 'dawn', win: 'win', lose: 'lose', click: 'click',
};

export function createGame(canvas, options) {
  const opts = options || {};
  const ctx = canvas.getContext('2d');
  const input = createInput(canvas);
  const audio = createAudio();
  const game = {
    canvas,
    state: null,
    ui: { buildOpen: false, buildSel: 0, showHelp: true, mouse: input.mouse },
    seed: opts.seed || ((Date.now() % 100000) | 0),
    shotDone: false,
    last: 0,
  };

  game.reset = (seed) => {
    game.state = makeWorld(seed === undefined ? game.seed : seed);
    game.ui.buildOpen = false;
    game.ui.buildSel = 0;
    game.ui.showHelp = true;
  };

  game.stepWorld = (dt) => {
    const state = game.state;
    update(state, dt);
    for (const ev of state.events) {
      const fn = audio[SOUNDS[ev.type] || ev.type];
      if (typeof fn === 'function') fn.call(audio);
    }
    state.events.length = 0;
  };

  game.renderOnce = () => {
    draw(ctx, game.state, game.ui);
  };

  game.worldFromScreen = (sx, sy) => {
    const cam = camera(game.state);
    return { x: sx + cam.x, y: sy + cam.y };
  };

  function drainEvents() {
    const state = game.state;
    for (const ev of state.events) {
      const fn = audio[SOUNDS[ev.type] || ev.type];
      if (typeof fn === 'function') fn.call(audio);
    }
    state.events.length = 0;
  }

  function startPlay() {
    game.state.screen = 'play';
    audio.unlock();
    audio.dawn();
  }

  function restart() {
    game.seed = (Date.now() % 100000) | 0;
    game.reset(game.seed);
    game.state.screen = 'play';
  }

  function handleTitle() {
    if (input.consume('Enter') || input.consume('NumpadEnter') || input.consumeClick()) startPlay();
  }

  function handleEnd() {
    if (input.consume('KeyR') || input.consume('Enter')) restart();
  }

  function handlePlay(dt) {
    const state = game.state;
    const p = state.player;
    // Movement.
    let dx = 0;
    let dy = 0;
    if (input.down('KeyW') || input.down('ArrowUp')) dy -= 1;
    if (input.down('KeyS') || input.down('ArrowDown')) dy += 1;
    if (input.down('KeyA') || input.down('ArrowLeft')) dx -= 1;
    if (input.down('KeyD') || input.down('ArrowRight')) dx += 1;
    if (dx !== 0 || dy !== 0) movePlayer(state, dx, dy, dt);
    else p.moving = false;
    // Build menu.
    if (input.consume('KeyB')) {
      game.ui.buildOpen = !game.ui.buildOpen;
      audio.click();
    }
    if (input.consume('Escape')) game.ui.buildOpen = false;
    for (let i = 0; i < BUILD_ORDER.length; i += 1) {
      if (input.consume(`Digit${i + 1}`)) {
        game.ui.buildSel = i;
        game.ui.buildOpen = true;
      }
    }
    // Eating and cooking.
    if (input.consume('KeyQ')) {
      if (!eat(state, 'berry') && state.inv.berry <= 0) {
        if (state.inv.cooked > 0) eat(state, 'cooked');
        else if (state.inv.fish > 0) eat(state, 'fish');
      }
    }
    if (input.consume('KeyC')) cookAll(state);
    if (input.consume('KeyF')) lightPyre(state);
    if (input.consume('KeyE')) {
      const shelter = nearestStructure(state, p.x, p.y, 110, 'shelter');
      if (shelter && state.screen === 'play') {
        if (!sleepNow(state)) {
          const node = nearestNode(state, p.x, p.y, 130);
          if (node) harvest(state, node);
        }
      } else {
        const node = nearestNode(state, p.x, p.y, 130);
        if (node) harvest(state, node);
      }
    }
    if (input.consume('Space')) swingAt(state, p.x + Math.cos(p.face) * 60, p.y + Math.sin(p.face) * 60);
    // Mouse.
    const click = input.consumeClick();
    if (click) {
      audio.unlock();
      const w = game.worldFromScreen(click.x, click.y);
      if (game.ui.buildOpen && game.ui.buildSel >= 0) {
        const kind = BUILD_ORDER[game.ui.buildSel];
        const err = tryPlace(state, kind, w.x, w.y);
        if (err) toast(state, err);
        else game.ui.buildOpen = false;
      } else {
        const node = nearestNode(state, w.x, w.y, 46);
        if (node && Math.hypot(node.x - p.x, node.y - p.y) <= 110) harvest(state, node);
        else swingAt(state, w.x, w.y);
      }
    }
  }

  function frame(now) {
    if (game.shotDone) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - game.last) / 1000 || 0.016));
    game.last = now;
    const state = game.state;
    if (state.screen === 'title') {
      state.time += dt;
      handleTitle();
    } else if (state.screen === 'play') {
      handlePlay(dt);
      game.stepWorld(dt);
    } else {
      state.time += dt;
      handleEnd();
    }
    drainEvents();
    draw(ctx, state, game.ui);
    requestAnimationFrame(frame);
  }

  game.start = () => {
    game.reset(game.seed);
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    const seed = Number(params.get('seed') || 7);
    if (shot) {
      // Screenshot mode: stage one deterministic scene, render it once.
      try {
        stageShot(game, shot, seed);
        game.renderOnce();
        game.shotDone = true;
        window.__shotReady = true;
      } catch (err) {
        window.__shotError = String(err && err.stack || err);
      }
      return;
    }
    game.last = performance.now();
    requestAnimationFrame(frame);
  };

  return game;
}

// Boot when loaded as the page's module.
const canvas = document.getElementById('game');
if (canvas) {
  canvas.width = VIEW.w;
  canvas.height = VIEW.h;
  const game = createGame(canvas);
  window.__game = game;
  game.start();
}
