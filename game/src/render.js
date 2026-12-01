// Ember Isle: Last Light — all drawing.
// Canvas 2D only, every sprite drawn from code: the island, the keeper, the
// hounds, the fires, the day/night light and the HUD. Nothing is loaded from
// a file, so the game plays fully offline.
import { VIEW, WORLD, PLAYER, COSTS, BUILD_ORDER, BUILD_INFO, LIGHT_RADIUS, CYCLE_SECONDS } from './config.js';
import { phaseAt, ellipseFactor, onGrass, daylight, lightAt, objectiveText } from './world.js';

let lightCanvas = null;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(8, 16, 28, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 233, 168, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, bg) {
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = bg || 'rgba(0,0,0,0.55)';
  ctx.fill();
  if (frac > 0.001) {
    rr(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = `${weight || 700} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function shadowText(ctx, str, x, y, size, color, align, weight) {
  ctx.font = `${weight || 700} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function camera(state) {
  const p = state.player;
  return {
    x: Math.max(0, Math.min(WORLD.w - VIEW.w, p.x - VIEW.w / 2)),
    y: Math.max(0, Math.min(WORLD.h - VIEW.h, p.y - VIEW.h / 2)),
  };
}

function toScreen(cam, x, y) {
  return { x: x - cam.x, y: y - cam.y };
}

// ---- terrain ----------------------------------------------------------------

function drawTerrain(ctx, state, cam) {
  // Sea.
  const sea = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  sea.addColorStop(0, '#0b4f66');
  sea.addColorStop(1, '#083a52');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Gentle wave arcs near the shore.
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i += 1) {
    const f = 1.02 + i * 0.035 + Math.sin(state.time * 0.5 + i * 1.7) * 0.006;
    ctx.beginPath();
    ctx.ellipse(WORLD.cx - cam.x, WORLD.cy - cam.y, WORLD.rx * f, WORLD.ry * f, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Sand ring.
  ctx.beginPath();
  ctx.ellipse(WORLD.cx - cam.x, WORLD.cy - cam.y, WORLD.rx, WORLD.ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e8cf9a';
  ctx.fill();
  // Grass heart.
  ctx.beginPath();
  ctx.ellipse(WORLD.cx - cam.x, WORLD.cy - cam.y, WORLD.rx * WORLD.grassEdge, WORLD.ry * WORLD.grassEdge, 0, 0, Math.PI * 2);
  const grass = ctx.createRadialGradient(
    WORLD.cx - cam.x, WORLD.cy - cam.y, 60,
    WORLD.cx - cam.x, WORLD.cy - cam.y, WORLD.rx * WORLD.grassEdge,
  );
  grass.addColorStop(0, '#5da24a');
  grass.addColorStop(1, '#4c8a3d');
  ctx.fillStyle = grass;
  ctx.fill();
  // Broad soft patches of varied ground colour.
  for (const pt of state.patches || []) {
    const s = toScreen(cam, pt.x, pt.y);
    if (s.x < -180 || s.x > VIEW.w + 180 || s.y < -120 || s.y > VIEW.h + 120) continue;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, pt.rx, pt.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Decoration.
  for (const d of state.deco) {
    const s = toScreen(cam, d.x, d.y);
    if (s.x < -20 || s.x > VIEW.w + 20 || s.y < -20 || s.y > VIEW.h + 20) continue;
    if (d.kind === 'tuft') {
      ctx.strokeStyle = 'rgba(30, 90, 30, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - 3, s.y - 7 * d.s);
      ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + 3, s.y - 8 * d.s);
      ctx.moveTo(s.x, s.y); ctx.lineTo(s.x, s.y - 6 * d.s);
      ctx.stroke();
    } else if (d.kind === 'flower') {
      ctx.fillStyle = '#ff8fb0';
      ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(s.x, s.y, 1.4, 0, Math.PI * 2); ctx.fill();
    } else if (d.kind === 'shell') {
      ctx.fillStyle = '#fff0d6';
      ctx.beginPath(); ctx.arc(s.x, s.y, 3.2 * d.s, 0, Math.PI); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(120, 100, 70, 0.7)';
      ctx.beginPath(); ctx.arc(s.x, s.y, 2.4 * d.s, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// ---- nodes and structures ---------------------------------------------------

function drawPalm(ctx, s, node, time) {
  const sway = Math.sin(time * 0.9 + node.sway) * 0.06;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.scale(1.25, 1.25);
  ctx.rotate(sway);
  ctx.strokeStyle = '#7a5230';
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(4, -22, 8, -38); ctx.stroke();
  if (node.amount > 0) {
    ctx.strokeStyle = '#2f7a2e';
    ctx.lineWidth = 5;
    for (let i = 0; i < 6; i += 1) {
      const a = -Math.PI / 2 + (i - 2.5) * 0.5;
      ctx.beginPath();
      ctx.moveTo(8, -38);
      ctx.quadraticCurveTo(8 + Math.cos(a) * 18, -38 + Math.sin(a) * 14, 8 + Math.cos(a) * 30, -38 + Math.sin(a) * 24 + 8);
      ctx.stroke();
    }
    ctx.fillStyle = '#6b4a2a';
    ctx.beginPath(); ctx.arc(4, -32, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(12, -30, 3.4, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = '#3d2b1a';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6, -12); ctx.stroke();
  }
  ctx.restore();
}

function drawRock(ctx, s, node) {
  ctx.fillStyle = node.amount > 0 ? '#9aa1ab' : '#6d7278';
  ctx.beginPath();
  ctx.ellipse(s.x, s.y, 20 * node.size, 14 * node.size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.ellipse(s.x - 6 * node.size, s.y - 5 * node.size, 8 * node.size, 5 * node.size, -0.4, 0, Math.PI * 2);
  ctx.fill();
  if (node.amount > 0) {
    ctx.fillStyle = '#d7dde6';
    ctx.beginPath(); ctx.arc(s.x + 8, s.y - 8, 2.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBush(ctx, s, node) {
  ctx.fillStyle = '#2e6b2f';
  for (const [ox, oy, r] of [[-10, 2, 12], [8, 4, 13], [0, -6, 13]]) {
    ctx.beginPath(); ctx.arc(s.x + ox, s.y + oy, r, 0, Math.PI * 2); ctx.fill();
  }
  if (node.amount > 0) {
    ctx.fillStyle = '#ff5d73';
    for (let i = 0; i < node.berries; i += 1) {
      const a = (i / node.berries) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(a) * 9, s.y + Math.sin(a) * 6 - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPool(ctx, s, node, time) {
  ctx.fillStyle = '#2f8fc4';
  ctx.beginPath(); ctx.ellipse(s.x, s.y, 26, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(s.x, s.y, 20, 11, 0, 0.4 + Math.sin(time * 1.4) * 0.1, Math.PI * 1.4); ctx.stroke();
  if (node.amount > 0) {
    ctx.fillStyle = '#ffcf5d';
    for (let i = 0; i < node.fish; i += 1) {
      const fx = s.x - 10 + i * 10 + Math.sin(time * 2 + i * 2) * 3;
      const fy = s.y + Math.cos(time * 1.6 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(fx - 5, fy); ctx.lineTo(fx + 4, fy - 3); ctx.lineTo(fx + 4, fy + 3); ctx.closePath();
      ctx.fill();
    }
  }
}

function drawFlame(ctx, x, y, size, time, seed) {
  const flick = Math.sin(time * 9 + seed) * 0.14 + Math.sin(time * 23 + seed * 2) * 0.08;
  const h = size * (1 + flick);
  ctx.fillStyle = '#ff7a1e';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.5, y);
  ctx.quadraticCurveTo(x - size * 0.3, y - h * 0.7, x, y - h);
  ctx.quadraticCurveTo(x + size * 0.3, y - h * 0.7, x + size * 0.5, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.26, y);
  ctx.quadraticCurveTo(x - size * 0.14, y - h * 0.45, x, y - h * 0.62);
  ctx.quadraticCurveTo(x + size * 0.14, y - h * 0.45, x + size * 0.26, y);
  ctx.closePath();
  ctx.fill();
}

function drawStructure(ctx, state, cam, s) {
  const p = toScreen(cam, s.x, s.y);
  if (s.kind === 'campfire') {
    ctx.fillStyle = '#7d7468';
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * 15, p.y + Math.sin(a) * 9, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#6b4a2a';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(p.x - 10, p.y + 2); ctx.lineTo(p.x + 10, p.y - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x - 10, p.y - 2); ctx.lineTo(p.x + 10, p.y + 2); ctx.stroke();
    if (s.lit) drawFlame(ctx, p.x, p.y - 2, 20, state.time, 1.3);
  } else if (s.kind === 'shelter') {
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath();
    ctx.moveTo(p.x - 30, p.y + 8); ctx.lineTo(p.x, p.y - 30); ctx.lineTo(p.x + 30, p.y + 8);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a6d3b';
    ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#5d4a26';
    ctx.beginPath(); ctx.moveTo(p.x - 8, p.y + 8); ctx.lineTo(p.x, p.y - 12); ctx.lineTo(p.x + 8, p.y + 8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6b4a2a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(p.x - 34, p.y + 8); ctx.lineTo(p.x + 34, p.y + 8); ctx.stroke();
  } else if (s.kind === 'pyre') {
    ctx.strokeStyle = '#5d4126';
    ctx.lineWidth = 6;
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(p.x - 18, p.y + i * 6);
      ctx.lineTo(p.x + 18, p.y - i * 6);
      ctx.stroke();
    }
    if (s.lit) {
      drawFlame(ctx, p.x, p.y - 8, 42, state.time, 4.1);
      ctx.fillStyle = 'rgba(120,120,120,0.5)';
      for (let i = 0; i < 3; i += 1) {
        const rise = ((state.time * 22 + i * 40) % 90);
        ctx.beginPath();
        ctx.arc(p.x + Math.sin(state.time + i * 2) * 8, p.y - 40 - rise, 7 + rise * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      text(ctx, 'unlit', p.x, p.y - 34, 12, '#ffe9a8', 'center');
    }
  }
}

// ---- creatures ----------------------------------------------------------------

function drawHound(ctx, s, h, time) {
  const bob = Math.sin(time * 10 + h.x) * 1.5;
  ctx.save();
  ctx.translate(s.x, s.y + bob);
  ctx.fillStyle = '#241a20';
  ctx.beginPath(); ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(18, -6, 9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(12, -13); ctx.lineTo(15, -21); ctx.lineTo(19, -13); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(20, -13); ctx.lineTo(23, -21); ctx.lineTo(26, -12); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#241a20';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-18, -2); ctx.quadraticCurveTo(-30, -8, -28, -16); ctx.stroke();
  ctx.strokeStyle = '#3a2a33';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-10, 8); ctx.lineTo(-12, 14); ctx.moveTo(10, 8); ctx.lineTo(12, 14); ctx.stroke();
  ctx.fillStyle = '#ff9a2e';
  ctx.beginPath(); ctx.arc(20, -8, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(15, -9, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, state, cam) {
  const p = state.player;
  const s = toScreen(cam, p.x, p.y);
  const bob = p.moving ? Math.sin(p.walkT * 11) * 2 : 0;
  ctx.save();
  ctx.translate(s.x, s.y + bob);
  if (p.hurtT > 0 && Math.floor(state.time * 12) % 2 === 0) ctx.globalAlpha = 0.55;
  // Ground ring so the keeper is easy to spot at a glance.
  ctx.strokeStyle = 'rgba(255, 233, 168, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 14 - bob, 21, 8, 0, 0, Math.PI * 2); ctx.stroke();
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 14 - bob, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  // Body: bright teal keeper tunic.
  ctx.fillStyle = '#22a08a';
  ctx.beginPath(); ctx.arc(0, 2, 17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0f5a4c';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Belt.
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(-14, 7); ctx.lineTo(14, 7); ctx.stroke();
  // Head + straw hat.
  ctx.fillStyle = '#f2c89b';
  ctx.beginPath(); ctx.arc(0, -15, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4d878';
  ctx.beginPath(); ctx.ellipse(0, -20, 17, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ddb84e';
  ctx.beginPath(); ctx.arc(0, -21, 7.5, Math.PI, 0); ctx.fill();
  // Facing: nose + eyes.
  const fx = Math.cos(p.face);
  const fy = Math.sin(p.face);
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(fx * 5, -16 + fy * 2, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(fx * 5 - fy * 4, -17 - fx * 1, 1.5, 0, Math.PI * 2); ctx.fill();
  // Spear in hand.
  if (p.spear) {
    ctx.strokeStyle = '#8a6d3b';
    ctx.lineWidth = 3;
    const hx = Math.cos(p.face) * 20;
    const hy = Math.sin(p.face) * 20;
    ctx.beginPath(); ctx.moveTo(hx - Math.cos(p.face) * 14, hy - Math.sin(p.face) * 14 + 4); ctx.lineTo(hx + Math.cos(p.face) * 18, hy + Math.sin(p.face) * 18 + 4); ctx.stroke();
    ctx.fillStyle = '#cfd6de';
    ctx.beginPath();
    ctx.moveTo(hx + Math.cos(p.face) * 28, hy + Math.sin(p.face) * 28 + 4);
    ctx.lineTo(hx + Math.cos(p.face) * 16, hy + Math.sin(p.face) * 16 + 1);
    ctx.lineTo(hx + Math.cos(p.face) * 16, hy + Math.sin(p.face) * 16 + 7);
    ctx.closePath(); ctx.fill();
  }
  // Swing arc.
  if (p.swing > 0) {
    const prog = 1 - p.swing / PLAYER.swingSeconds;
    const a0 = p.swingAngle - 1.1 + prog * 1.6;
    ctx.strokeStyle = p.swingKind === 'gather' ? 'rgba(255,233,168,0.9)' : 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 38, a0, a0 + 0.9); ctx.stroke();
  }
  ctx.restore();
  // Torch glow marker (the light itself is drawn in the night pass).
  if (p.torch) {
    ctx.fillStyle = '#ffcf5d';
    ctx.beginPath(); ctx.arc(s.x + 18, s.y - 8, 3.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawParticles(ctx, state, cam) {
  for (const pt of state.particles) {
    const s = toScreen(cam, pt.x, pt.y);
    const a = 1 - pt.t / pt.life;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(s.x, s.y, pt.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floats) {
    const s = toScreen(cam, f.x, f.y);
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.1);
    shadowText(ctx, f.text, s.x, s.y, 15, f.color, 'center');
  }
  ctx.globalAlpha = 1;
}

// ---- day/night light ----------------------------------------------------------

function drawLight(ctx, state, cam) {
  const dl = daylight(state);
  if (dl > 0.97) return;
  if (!lightCanvas) lightCanvas = document.createElement('canvas');
  if (lightCanvas.width !== VIEW.w || lightCanvas.height !== VIEW.h) {
    lightCanvas.width = VIEW.w;
    lightCanvas.height = VIEW.h;
  }
  const lctx = lightCanvas.getContext('2d');
  lctx.clearRect(0, 0, VIEW.w, VIEW.h);
  lctx.globalCompositeOperation = 'source-over';
  const dark = 0.66 * (1 - dl);
  lctx.fillStyle = `rgba(4, 8, 30, ${Math.min(0.66, dark).toFixed(3)})`;
  lctx.fillRect(0, 0, VIEW.w, VIEW.h);
  lctx.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, strength) => {
    const g = lctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = g;
    lctx.beginPath(); lctx.arc(x, y, r, 0, Math.PI * 2); lctx.fill();
  };
  const flick = 1 + Math.sin(state.time * 7) * 0.05;
  const p = toScreen(cam, state.player.x, state.player.y);
  hole(p.x, p.y, (state.player.torch ? LIGHT_RADIUS.torch : LIGHT_RADIUS.player) * flick, 0.95);
  for (const s of state.structures) {
    if (!s.lit) continue;
    const sp = toScreen(cam, s.x, s.y);
    hole(sp.x, sp.y - 6, (s.kind === 'pyre' ? LIGHT_RADIUS.pyre : LIGHT_RADIUS.campfire) * flick, 0.97);
  }
  ctx.drawImage(lightCanvas, 0, 0);
  // Warm dusk wash.
  const ph = phaseAt(state.dayTime);
  if (ph.name === 'day' && ph.t > 0.9) {
    ctx.fillStyle = `rgba(255, 110, 40, ${((ph.t - 0.9) * 1.6).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  if (ph.name === 'night' && ph.t < 0.08) {
    ctx.fillStyle = `rgba(255, 110, 40, ${((0.08 - ph.t) * 1.2).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
}

// ---- HUD ----------------------------------------------------------------------

function drawHud(ctx, state, ui) {
  const p = state.player;
  // Top-left vitals.
  panel(ctx, 14, 12, 250, 84);
  text(ctx, '♥', 28, 32, 18, '#ff6b81');
  bar(ctx, 46, 24, 200, 12, p.hp / PLAYER.maxHp, p.hp > 40 ? '#57c465' : '#ff5d5d');
  text(ctx, `${Math.ceil(p.hp)}`, 250, 32, 13, '#fff', 'right');
  text(ctx, '🍖', 28, 56, 16, '#ffb37a');
  bar(ctx, 46, 48, 200, 12, p.hunger / PLAYER.maxHunger, '#ff9a3c');
  text(ctx, `${Math.ceil(p.hunger)}`, 250, 56, 13, '#fff', 'right');
  const ph = phaseAt(state.dayTime);
  if (ph.name === 'night' || p.warmth < 99) {
    text(ctx, '❄', 28, 80, 15, '#7fd4ff');
    bar(ctx, 46, 72, 200, 12, p.warmth / PLAYER.maxWarmth, '#5db8e8');
    text(ctx, `${Math.ceil(p.warmth)}`, 250, 80, 13, '#fff', 'right');
  }
  // Top-right day dial.
  panel(ctx, VIEW.w - 194, 12, 180, 84);
  const cycleT = state.dayTime / CYCLE_SECONDS;
  text(ctx, `DAY ${state.day}`, VIEW.w - 104, 32, 17, '#ffe9a8', 'center');
  const cx = VIEW.w - 104;
  const cy = 58;
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.stroke();
  const ang = -Math.PI / 2 + cycleT * Math.PI * 2;
  const mx = cx + Math.cos(ang) * 11;
  const my = cy + Math.sin(ang) * 11;
  ctx.fillStyle = ph.name === 'day' ? '#ffd76a' : '#cfe4ff';
  ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fill();
  const label = ph.name === 'day' ? (ph.t < 0.12 ? 'Dawn' : ph.t > 0.88 ? 'Dusk' : 'Daytime') : 'Night';
  text(ctx, label, cx, 84, 13, '#fff', 'center');
  // Objective pill.
  const obj = objectiveText(state);
  ctx.font = '700 14px system-ui, sans-serif';
  const ow = ctx.measureText(obj).width + 28;
  panel(ctx, (VIEW.w - ow) / 2, 12, ow, 30);
  text(ctx, obj, VIEW.w / 2, 28, 14, '#ffe9a8', 'center');
  // Inventory bar.
  const slots = [
    ['🪵', 'Wood', state.inv.wood],
    ['🪨', 'Stone', state.inv.stone],
    ['🫐', 'Berry', state.inv.berry],
    ['🐟', 'Fish', state.inv.fish],
    ['🍢', 'Cooked', state.inv.cooked],
  ];
  const bw = 74;
  const bx = (VIEW.w - slots.length * bw - (slots.length - 1) * 6) / 2;
  const by = VIEW.h - 58;
  for (let i = 0; i < slots.length; i += 1) {
    const [icon, name, n] = slots[i];
    const x = bx + i * (bw + 6);
    panel(ctx, x, by, bw, 46);
    text(ctx, icon, x + 16, by + 24, 17, '#fff');
    text(ctx, String(n), x + 38, by + 20, 18, n > 0 ? '#fff' : 'rgba(255,255,255,0.4)');
    text(ctx, name, x + 38, by + 36, 10, 'rgba(255,255,255,0.6)');
  }
  if (p.spear) text(ctx, '🗡 Spear ready — click to strike', VIEW.w / 2, by - 16, 13, '#ffe9a8', 'center');
  // Toasts.
  let ty = 56;
  for (const t of state.toasts) {
    ctx.globalAlpha = Math.max(0, 1 - t.t / 4);
    shadowText(ctx, t.text, VIEW.w / 2, ty, 15, '#ffe9a8', 'center');
    ty += 24;
  }
  ctx.globalAlpha = 1;
  // Controls hint.
  if (ui.showHelp && state.time < 30) {
    ctx.globalAlpha = Math.max(0, 1 - state.time / 30);
    panel(ctx, 14, VIEW.h - 118, 330, 104);
    text(ctx, 'WASD / arrows — move', 28, VIEW.h - 100, 13, '#fff');
    text(ctx, 'Click — gather / attack    E — gather near', 28, VIEW.h - 78, 13, '#fff');
    text(ctx, 'B — build menu    C — cook    F — light pyre', 28, VIEW.h - 56, 13, '#fff');
    text(ctx, 'Q — eat a berry    R — restart', 28, VIEW.h - 34, 13, '#fff');
    ctx.globalAlpha = 1;
  }
  // Build menu.
  if (ui.buildOpen) {
    const mw = 330;
    const mh = 34 + BUILD_ORDER.length * 44;
    panel(ctx, VIEW.w - mw - 14, 110, mw, mh);
    text(ctx, 'BUILD  (click one, then click the ground)', VIEW.w - mw / 2 - 14, 128, 13, '#ffe9a8', 'center');
    BUILD_ORDER.forEach((kind, i) => {
      const y = 146 + i * 44;
      const cost = COSTS[kind];
      const afford = Object.entries(cost).every(([k, v]) => state.inv[k] >= v);
      const owned = (kind === 'torch' && p.torch) || (kind === 'spear' && p.spear);
      if (ui.buildSel === i) {
        rr(ctx, VIEW.w - mw - 6, y - 14, mw - 16, 38, 8);
        ctx.fillStyle = 'rgba(255, 215, 106, 0.25)';
        ctx.fill();
      }
      text(ctx, `${i + 1}. ${BUILD_INFO[kind].name}`, VIEW.w - mw + 6, y, 14, owned ? '#9be37e' : '#fff');
      const costStr = Object.entries(cost).map(([k, v]) => `${v} ${k}`).join(' + ');
      text(ctx, owned ? 'owned ✓' : costStr, VIEW.w - 22, y, 13, afford || owned ? '#9be37e' : '#ff8a7a', 'right');
      text(ctx, BUILD_INFO[kind].blurb, VIEW.w - mw + 6, y + 15, 11, 'rgba(255,255,255,0.55)');
    });
    // Ghost preview at the mouse.
    if (ui.buildSel >= 0) {
      const kind = BUILD_ORDER[ui.buildSel];
      if (kind !== 'torch' && kind !== 'spear') {
        const wx = ui.mouse.x + camera(state).x;
        const wy = ui.mouse.y + camera(state).y;
        const ok = !tryPlaceDry(state, kind, wx, wy);
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = ok ? '#9be37e' : '#ff6b6b';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ui.mouse.x, ui.mouse.y, 26, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }
  // Hurt vignette.
  if (p.hurtT > 0) {
    ctx.fillStyle = `rgba(255, 40, 40, ${(p.hurtT * 0.25).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  // Low hunger warning.
  if (p.hunger < 22 && state.screen === 'play') {
    ctx.globalAlpha = 0.6 + Math.sin(state.time * 5) * 0.3;
    shadowText(ctx, 'You are starving — eat (Q)', VIEW.w / 2, 92, 16, '#ff8a7a', 'center');
    ctx.globalAlpha = 1;
  }
}

// Dry-run placement check for the ghost preview: returns an error string or null.
function tryPlaceDry(state, kind, x, y) {
  if (!isFinite(x) || !isFinite(y)) return 'bad spot';
  if (ellipseFactor(x, y) >= 1) return 'Must build on land';
  for (const s of state.structures) {
    if (Math.hypot(s.x - x, s.y - y) < 70) return 'Too close to another building';
  }
  for (const n of state.nodes) {
    if (Math.hypot(n.x - x, n.y - y) < 46) return 'Too close to a tree or rock';
  }
  return null;
}

// ---- screens ------------------------------------------------------------------

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(4, 10, 24, 0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  shadowText(ctx, 'EMBER ISLE', VIEW.w / 2, 190, 72, '#ffd76a', 'center');
  shadowText(ctx, '—  L A S T   L I G H T  —', VIEW.w / 2, 248, 22, '#ffe9a8', 'center');
  shadowText(ctx, 'A lighthouse keeper, a wrecked boat, one volcanic island.', VIEW.w / 2, 300, 17, '#fff', 'center');
  shadowText(ctx, 'Gather by day. Build a fire. Keep the ash hounds at bay.', VIEW.w / 2, 328, 17, '#fff', 'center');
  shadowText(ctx, 'Light the signal pyre — and live to see the rescue dawn.', VIEW.w / 2, 356, 17, '#fff', 'center');
  ctx.globalAlpha = 0.7 + Math.sin(state.time * 3) * 0.3;
  shadowText(ctx, 'Press ENTER to begin', VIEW.w / 2, 430, 22, '#9be37e', 'center');
  ctx.globalAlpha = 1;
  shadowText(ctx, 'WASD move · Click gather / attack · B build · Q eat · C cook · F light pyre', VIEW.w / 2, 480, 14, 'rgba(255,255,255,0.75)', 'center');
}

function drawEnd(ctx, state) {
  const over = state.over;
  ctx.fillStyle = over.win ? 'rgba(10, 30, 16, 0.6)' : 'rgba(24, 6, 10, 0.62)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  if (over.win) {
    shadowText(ctx, 'RESCUED AT DAWN', VIEW.w / 2, 220, 56, '#ffd76a', 'center');
    shadowText(ctx, 'The signal fire did its work. A boat answers from the mist.', VIEW.w / 2, 280, 17, '#fff', 'center');
  } else {
    shadowText(ctx, 'THE ISLAND CLAIMS YOU', VIEW.w / 2, 220, 48, '#ff8a7a', 'center');
    shadowText(ctx, over.reason || '', VIEW.w / 2, 280, 17, '#fff', 'center');
  }
  shadowText(ctx, `Days survived: ${over.days}    Hounds driven off: ${over.kills}    Gathered: ${over.gathered}`, VIEW.w / 2, 330, 16, '#ffe9a8', 'center');
  ctx.globalAlpha = 0.7 + Math.sin(state.time * 3) * 0.3;
  shadowText(ctx, 'Press R to play again', VIEW.w / 2, 400, 20, '#9be37e', 'center');
  ctx.globalAlpha = 1;
}

// ---- main draw ---------------------------------------------------------------

export function draw(ctx, state, ui) {
  const cam = camera(state);
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  drawTerrain(ctx, state, cam);
  // One painter's list, sorted by world y so nearer things overlap farther ones.
  const drawables = [];
  for (const n of state.nodes) {
    const s = toScreen(cam, n.x, n.y);
    if (s.x < -70 || s.x > VIEW.w + 70 || s.y < -70 || s.y > VIEW.h + 70) continue;
    drawables.push({ y: n.y, fn: () => {
      if (n.kind === 'palm') drawPalm(ctx, s, n, state.time);
      else if (n.kind === 'rock') drawRock(ctx, s, n);
      else if (n.kind === 'bush') drawBush(ctx, s, n);
      else drawPool(ctx, s, n, state.time);
    } });
  }
  for (const s of state.structures) drawables.push({ y: s.y, fn: () => drawStructure(ctx, state, cam, s) });
  for (const h of state.hounds) {
    const s = toScreen(cam, h.x, h.y);
    drawables.push({ y: h.y, fn: () => drawHound(ctx, s, h, state.time) });
  }
  drawables.push({ y: state.player.y, fn: () => drawPlayer(ctx, state, cam) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();
  drawParticles(ctx, state, cam);
  drawLight(ctx, state, cam);
  if (state.screen === 'play' || state.screen === 'over' || state.screen === 'win') drawHud(ctx, state, ui);
  if (state.screen === 'title') drawTitle(ctx, state);
  if ((state.screen === 'over' || state.screen === 'win') && state.over) drawEnd(ctx, state);
}
