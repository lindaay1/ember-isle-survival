// Ember Isle — play the real game in headless Chromium and assert it works.
// Serves game/, starts it with Enter, walks, gathers, opens the build menu,
// builds a campfire, forces night to meet a hound, dies, and restarts.
// Run: node playtest.mjs
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, 'game');
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const HTTP_PORT = 8094;
const DEBUG_PORT = 9224;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      let path = decodeURIComponent(url.pathname);
      if (path === '/') path = '/index.html';
      const file = join(root, path);
      if (!file.startsWith(root) || !existsSync(file)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    server.listen(HTTP_PORT, () => resolve(server));
  });
}

async function waitForDebugger() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      if (res.ok) return;
    } catch {
      // Not up yet.
    }
    await sleep(500);
  }
  throw new Error('Chromium DevTools did not come up');
}

let msgId = 0;
const pending = new Map();
const failures = [];

function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
}

function send(ws, method, params) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}

async function evaluate(ws, expression) {
  const res = await send(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error(`evaluate failed: ${JSON.stringify(res.exceptionDetails)}`);
  return res.result.value;
}

async function key(ws, type, code, key) {
  await send(ws, 'Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
}

async function tapKey(ws, code, k) {
  await key(ws, 'keyDown', code, k);
  await sleep(60);
  await key(ws, 'keyUp', code, k);
}

async function holdKeys(ws, codes, ms) {
  for (const [code, k] of codes) await key(ws, 'keyDown', code, k);
  await sleep(ms);
  for (const [code, k] of codes) await key(ws, 'keyUp', code, k);
}

async function click(ws, x, y) {
  await send(ws, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await send(ws, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function main() {
  const server = await serve();
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--window-size=1280,720', '--force-device-scale-factor=1', '--hide-scrollbars',
    'about:blank',
  ], { stdio: 'ignore' });
  try {
    await waitForDebugger();
    const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    const consoleErrors = [];
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id).resolve(msg.result);
        pending.delete(msg.id);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(msg.params.exceptionDetails?.exception?.description || 'exception');
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
      }
    };
    await send(ws, 'Page.enable');
    await send(ws, 'Runtime.enable');
    await send(ws, 'Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await send(ws, 'Page.navigate', { url: `http://127.0.0.1:${HTTP_PORT}/` });
    await sleep(1500);

    check('game object exists', await evaluate(ws, '!!window.__game'));
    check('title screen shows', (await evaluate(ws, 'window.__game.state.screen')) === 'title');
    await tapKey(ws, 'Enter', 'Enter');
    await sleep(400);
    check('Enter starts play', (await evaluate(ws, 'window.__game.state.screen')) === 'play');

    // Walk toward the nearest palm and gather it with E.
    const before = await evaluate(ws, '({x: window.__game.state.player.x, y: window.__game.state.player.y, wood: window.__game.state.inv.wood})');
    const target = await evaluate(ws, `(() => { const s = window.__game.state; let best=null, bd=1e9; for (const n of s.nodes) { if (n.kind!=='palm'||n.amount<=0) continue; const d=Math.hypot(n.x-s.player.x,n.y-s.player.y); if(d<bd){bd=d;best=n;} } return {x: best.x, y: best.y}; })()`);
    const dx = target.x - before.x;
    const dy = target.y - before.y;
    const keys = [];
    if (dy < -10) keys.push(['KeyW', 'w']);
    if (dy > 10) keys.push(['KeyS', 's']);
    if (dx < -10) keys.push(['KeyA', 'a']);
    if (dx > 10) keys.push(['KeyD', 'd']);
    const dist = Math.hypot(dx, dy);
    await holdKeys(ws, keys, Math.min(9000, (dist / 178) * 1000 + 400));
    await sleep(300);
    await tapKey(ws, 'KeyE', 'e');
    await sleep(300);
    await tapKey(ws, 'KeyE', 'e');
    await sleep(300);
    const after = await evaluate(ws, '({wood: window.__game.state.inv.wood, stone: window.__game.state.inv.stone, berry: window.__game.state.inv.berry, gathered: window.__game.state.gathered})');
    const total = after.wood + after.stone + after.berry;
    check('gathering yields resources', total >= 2 && after.gathered >= 2, `wood=${after.wood} stone=${after.stone} berry=${after.berry} gathered=${after.gathered}`);

    // Build menu + campfire.
    await evaluate(ws, 'window.__game.state.inv.wood = 10; window.__game.state.inv.stone = 10;');
    await tapKey(ws, 'KeyB', 'b');
    await sleep(200);
    check('build menu opens', await evaluate(ws, 'window.__game.ui.buildOpen') === true);
    await tapKey(ws, 'Digit1', '1');
    await sleep(200);
    const spot = await evaluate(ws, `(() => { const g = window.__game; const p = g.state.player; return {x: 640, y: 360}; })()`);
    await click(ws, spot.x + 90, spot.y + 40);
    await sleep(300);
    const built = await evaluate(ws, 'window.__game.state.structures.length');
    check('campfire builds on click', built === 1, `structures=${built}`);
    check('objective advances', await evaluate(ws, 'window.__game.state.stage') === 1);

    // Night: force the clock, hounds must arrive.
    await evaluate(ws, 'window.__game.state.dayTime = 102; window.__game.state.spawnT = 0.5;');
    await sleep(4000);
    const night = await evaluate(ws, '({hounds: window.__game.state.hounds.length, dayTime: window.__game.state.dayTime})');
    check('hounds spawn at night', night.hounds >= 1, `hounds=${night.hounds}`);

    // Eating restores hunger.
    await evaluate(ws, 'window.__game.state.inv.berry = 3; window.__game.state.player.hunger = 40;');
    await tapKey(ws, 'KeyQ', 'q');
    await sleep(200);
    const hunger = await evaluate(ws, 'window.__game.state.player.hunger');
    check('eating a berry restores hunger', hunger > 40, `hunger=${Math.round(hunger)}`);

    // Death and restart.
    await evaluate(ws, 'window.__game.state.player.hp = 1; window.__game.state.player.hunger = 0;');
    await sleep(1500);
    check('starving ends the game', (await evaluate(ws, 'window.__game.state.screen')) === 'over');
    await tapKey(ws, 'KeyR', 'r');
    await sleep(400);
    const restarted = await evaluate(ws, '({screen: window.__game.state.screen, hp: window.__game.state.player.hp})');
    check('R restarts fresh', restarted.screen === 'play' && restarted.hp === 100, JSON.stringify(restarted));

    check('no console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
  }
  console.log(failures.length === 0 ? 'PLAYTEST: ALL PASSED' : `PLAYTEST: ${failures.length} FAILED`);
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
