// Ember Isle — take the entry's 4 screenshots from the game's own code.
// Serves game/ locally, opens each ?shot= scene in headless Chromium, waits
// for window.__shotReady, and saves a JPEG to screenshots/.
// Run: node capture.mjs
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, 'game');
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8')).shots;
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const HTTP_PORT = 8093;
const DEBUG_PORT = 9223;

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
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

async function main() {
  const server = await serve();
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--window-size=1280,720',
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    'about:blank',
  ], { stdio: 'ignore' });
  const errors = [];
  try {
    await waitForDebugger();
    const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page');
    if (!page) throw new Error('no page target');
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
    // Pin the viewport to exactly 1280x720: headless Chrome's window size
    // does not always equal its viewport, which once cropped the HUD.
    await send(ws, 'Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
    });
    mkdirSync(join(here, 'screenshots'), { recursive: true });
    for (const shot of shots) {
      consoleErrors.length = 0;
      const url = `http://127.0.0.1:${HTTP_PORT}/${shot.url}`;
      await send(ws, 'Page.navigate', { url });
      let ready = false;
      for (let i = 0; i < 100; i += 1) {
        await sleep(200);
        const err = await evaluate(ws, 'window.__shotError || null');
        if (err) throw new Error(`shot ${shot.id} error: ${err}`);
        ready = await evaluate(ws, 'window.__shotReady === true');
        if (ready) break;
      }
      if (!ready) throw new Error(`shot ${shot.id} never became ready`);
      const shotRes = await send(ws, 'Page.captureScreenshot', {
        format: 'jpeg', quality: 85,
        clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1 },
      });
      const out = join(here, 'screenshots', shot.file);
      writeFileSync(out, Buffer.from(shotRes.data, 'base64'));
      const size = statSync(out).size;
      console.log(`${shot.file}: ${size} bytes${size > 262144 ? '  *** OVER 256 KiB ***' : ''}${consoleErrors.length ? `  console errors: ${consoleErrors.join(' | ')}` : ''}`);
    }
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
  }
  if (errors.length) console.error(errors.join('\n'));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
