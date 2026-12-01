// Ember Isle: Last Light — the world simulation.
// Owns the island, the day/night clock, resources, structures, hounds and the
// keeper's vitals. It knows nothing about the DOM: main.js feeds it input and
// render.js draws the state it returns. Every action reports back through
// state.events, which main.js turns into sounds.
import {
  WORLD,
  DAY_SECONDS,
  NIGHT_SECONDS,
  CYCLE_SECONDS,
  PLAYER,
  HUNGER_DRAIN_SECONDS,
  STARVE_DPS,
  FREEZE_SECONDS,
  FREEZE_DPS,
  FOOD,
  COSTS,
  HOUND,
  NODE_YIELD,
  NODE_REGROW_SECONDS,
  LIGHT_RADIUS,
} from './config.js';
import { mulberry32, range, int, pick, chance } from './random.js';

export function phaseAt(dayTime) {
  if (dayTime < DAY_SECONDS) return { name: 'day', t: dayTime / DAY_SECONDS };
  return { name: 'night', t: (dayTime - DAY_SECONDS) / NIGHT_SECONDS };
}

// 0 at the island centre, 1 at the shoreline ellipse, more out at sea.
export function ellipseFactor(x, y) {
  const dx = (x - WORLD.cx) / WORLD.rx;
  const dy = (y - WORLD.cy) / WORLD.ry;
  return Math.sqrt(dx * dx + dy * dy);
}

export function isLand(x, y) {
  return ellipseFactor(x, y) < 1;
}

export function onGrass(x, y) {
  return ellipseFactor(x, y) < WORLD.grassEdge;
}

function emit(state, type, data) {
  state.events.push({ type, ...(data || {}) });
}

export function toast(state, text) {
  state.toasts.push({ text, t: 0 });
  if (state.toasts.length > 3) state.toasts.shift();
}

export function addFloat(state, x, y, text, color) {
  state.floats.push({ x, y, text, color: color || '#fff', t: 0 });
}

export function burst(state, x, y, color, n, speed) {
  for (let i = 0; i < n; i += 1) {
    const a = state.rng() * Math.PI * 2;
    const s = range(state.rng, speed * 0.4, speed);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - speed * 0.25,
      life: range(state.rng, 0.35, 0.8),
      t: 0,
      size: range(state.rng, 2, 4.5),
      color,
      gravity: 160,
    });
  }
}

function scatter(rng, count, minF, maxF, avoid, minGap) {
  const points = [];
  let guard = 0;
  while (points.length < count && guard < count * 60) {
    guard += 1;
    const a = rng() * Math.PI * 2;
    const f = range(rng, minF, maxF);
    const x = WORLD.cx + Math.cos(a) * WORLD.rx * f;
    const y = WORLD.cy + Math.sin(a) * WORLD.ry * f;
    if (!isLand(x, y)) continue;
    if (avoid && Math.hypot(x - avoid.x, y - avoid.y) < avoid.r) continue;
    let ok = true;
    for (const p of points) {
      if (Math.hypot(p.x - x, p.y - y) < minGap) { ok = false; break; }
    }
    if (ok) points.push({ x, y });
  }
  return points;
}

export function makeWorld(seed) {
  const rng = mulberry32(seed);
  const spawn = { x: WORLD.cx, y: WORLD.cy + 150 };
  const nodes = [];
  for (const p of scatter(rng, 26, 0.15, 0.92, { x: spawn.x, y: spawn.y, r: 130 }, 80)) {
    nodes.push({ kind: 'palm', x: p.x, y: p.y, amount: 2, max: 2, regrow: 0, sway: rng() * Math.PI * 2 });
  }
  for (const p of scatter(rng, 18, 0.15, 0.95, { x: spawn.x, y: spawn.y, r: 130 }, 70)) {
    nodes.push({ kind: 'rock', x: p.x, y: p.y, amount: 2, max: 2, regrow: 0, size: range(rng, 0.8, 1.25) });
  }
  for (const p of scatter(rng, 16, 0.15, 0.9, { x: spawn.x, y: spawn.y, r: 130 }, 70)) {
    nodes.push({ kind: 'bush', x: p.x, y: p.y, amount: 2, max: 2, regrow: 0, berries: int(rng, 3, 6) });
  }
  for (const p of scatter(rng, 10, 0.84, 0.97, null, 90)) {
    nodes.push({ kind: 'pool', x: p.x, y: p.y, amount: 1, max: 1, regrow: 0, fish: int(rng, 1, 3) });
  }
  // Static decoration, placed once so the terrain never shimmers.
  const deco = [];
  for (const p of scatter(rng, 240, 0.05, 0.98, null, 0)) {
    deco.push({ x: p.x, y: p.y, kind: onGrass(p.x, p.y) ? pick(rng, ['tuft', 'tuft', 'flower']) : pick(rng, ['shell', 'pebble', 'pebble']), s: range(rng, 0.7, 1.4) });
  }
  // Broad soft patches of varied grass and sand, so the island is not one flat green.
  const patches = [];
  for (const p of scatter(rng, 46, 0.1, 0.95, null, 0)) {
    patches.push({
      x: p.x, y: p.y,
      rx: range(rng, 60, 170), ry: range(rng, 40, 110),
      color: pick(rng, ['rgba(38, 110, 40, 0.35)', 'rgba(120, 170, 70, 0.3)', 'rgba(210, 180, 110, 0.22)', 'rgba(70, 130, 60, 0.3)']),
    });
  }
  return {
    seed,
    rng,
    time: 0,
    day: 1,
    dayTime: 6,
    player: {
      x: spawn.x, y: spawn.y,
      hp: PLAYER.maxHp, hunger: 84, warmth: PLAYER.maxWarmth,
      face: -Math.PI / 2, moving: false, walkT: 0,
      swing: 0, swingKind: '', swingAngle: 0,
      hurtT: 0, spear: false, torch: false,
    },
    inv: { wood: 0, stone: 0, berry: 0, fish: 0, cooked: 0 },
    nodes,
    deco,
    patches,
    structures: [],
    hounds: [],
    particles: [],
    floats: [],
    toasts: [],
    events: [],
    message: '',
    messageT: 0,
    kills: 0,
    gathered: 0,
    built: 0,
    cookedTotal: 0,
    stage: 0,
    screen: 'title',
    over: null,
    spawnT: 8,
    emberT: 0,
  };
}

// ---- queries ---------------------------------------------------------------

export function nearestNode(state, x, y, maxD, kinds) {
  let best = null;
  let bestD = maxD;
  for (const n of state.nodes) {
    if (n.amount <= 0) continue;
    if (kinds && !kinds.includes(n.kind)) continue;
    const d = Math.hypot(n.x - x, n.y - y);
    if (d < bestD) { best = n; bestD = d; }
  }
  return best;
}

export function nearestStructure(state, x, y, maxD, kind) {
  let best = null;
  let bestD = maxD;
  for (const s of state.structures) {
    if (kind && s.kind !== kind) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestD) { best = s; bestD = d; }
  }
  return best;
}

export function lightAt(state, x, y) {
  // 1 = fully lit, 0 = dark. Torches, campfires and the pyre each light a disc.
  if (phaseAt(state.dayTime).name === 'day') return 1;
  let lit = 0;
  if (state.player.torch) {
    const d = Math.hypot(state.player.x - x, state.player.y - y);
    if (d < LIGHT_RADIUS.torch) lit = Math.max(lit, 1 - d / LIGHT_RADIUS.torch);
  }
  for (const s of state.structures) {
    if (!s.lit) continue;
    const r = s.kind === 'pyre' ? LIGHT_RADIUS.pyre : LIGHT_RADIUS.campfire;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < r) lit = Math.max(lit, 1 - d / r);
  }
  return lit;
}

export function playerNearFire(state) {
  return lightAt(state, state.player.x, state.player.y) > 0.25;
}

export function daylight(state) {
  const ph = phaseAt(state.dayTime);
  if (ph.name === 'day') {
    if (ph.t < 0.08) return 0.55 + ph.t * 5; // dawn
    if (ph.t > 0.92) return 1 - (ph.t - 0.92) * 8; // dusk
    return 1;
  }
  if (ph.t < 0.06) return 0.12; // deep dusk into night
  return 0.1;
}

// ---- actions ---------------------------------------------------------------

export function movePlayer(state, dx, dy, dt) {
  const p = state.player;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) { p.moving = false; return; }
  const step = PLAYER.speed * dt;
  const nx = p.x + (dx / len) * step;
  const ny = p.y + (dy / len) * step;
  if (isLand(nx, p.y)) p.x = nx;
  if (isLand(p.x, ny)) p.y = ny;
  p.x = Math.max(40, Math.min(WORLD.w - 40, p.x));
  p.y = Math.max(40, Math.min(WORLD.h - 40, p.y));
  p.face = Math.atan2(dy, dx);
  p.moving = true;
  p.walkT += dt;
}

export function harvest(state, node) {
  const p = state.player;
  if (!node || node.amount <= 0) return false;
  if (Math.hypot(node.x - p.x, node.y - p.y) > PLAYER.gatherRange + 14) {
    toast(state, 'Too far — walk closer');
    return false;
  }
  node.amount -= 1;
  if (node.amount === 0) node.regrow = NODE_REGROW_SECONDS[node.kind];
  const yieldFor = NODE_YIELD[node.kind];
  const label = { palm: 'Wood', rock: 'Stone', bush: 'Berries', pool: 'Raw fish' }[node.kind];
  for (const [key, n] of Object.entries(yieldFor)) {
    state.inv[key] += n;
    state.gathered += n;
    addFloat(state, node.x, node.y - 18, `+${n} ${label}`, '#ffe9a8');
  }
  burst(state, node.x, node.y - 10, node.kind === 'palm' ? '#7dd069' : node.kind === 'rock' ? '#b8bcc4' : node.kind === 'bush' ? '#ff6b81' : '#7fd4ff', 8, 90);
  p.swing = PLAYER.swingSeconds;
  p.swingKind = 'gather';
  p.swingAngle = Math.atan2(node.y - p.y, node.x - p.x);
  emit(state, node.kind === 'pool' ? 'splash' : 'chop');
  return true;
}

export function swingAt(state, wx, wy) {
  const p = state.player;
  if (p.swing > 0.12) return false;
  const angle = Math.atan2(wy - p.y, wx - p.x);
  p.swing = PLAYER.swingSeconds;
  p.swingKind = 'attack';
  p.swingAngle = angle;
  emit(state, 'swing');
  const dmg = p.spear ? PLAYER.spearDamage : PLAYER.unarmedDamage;
  let hit = false;
  for (const h of state.hounds) {
    const d = Math.hypot(h.x - p.x, h.y - p.y);
    if (d > PLAYER.attackRange + 12) continue;
    let da = Math.atan2(h.y - p.y, h.x - p.x) - angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    if (Math.abs(da) > PLAYER.attackArc / 2) continue;
    h.hp -= dmg;
    h.x += Math.cos(angle) * 26;
    h.y += Math.sin(angle) * 26;
    addFloat(state, h.x, h.y - 20, `-${dmg}`, '#ff9a7a');
    burst(state, h.x, h.y, '#ffb37a', 10, 130);
    emit(state, 'houndHit');
    hit = true;
    if (h.hp <= 0) {
      h.dead = true;
      state.kills += 1;
      addFloat(state, h.x, h.y - 34, 'Hound driven off!', '#ffd76a');
      burst(state, h.x, h.y, '#ff8a3c', 22, 180);
    }
  }
  state.hounds = state.hounds.filter((h) => !h.dead);
  return hit;
}

export function canAfford(state, kind) {
  const cost = COSTS[kind];
  return Object.entries(cost).every(([k, v]) => state.inv[k] >= v);
}

export function tryPlace(state, kind, x, y) {
  if (!COSTS[kind]) return 'Unknown build';
  if (!isLand(x, y)) return 'Must build on land';
  if (kind === 'torch' || kind === 'spear') {
    if (kind === 'torch' && state.player.torch) return 'Already carrying a torch';
    if (kind === 'spear' && state.player.spear) return 'Already carrying a spear';
    if (!canAfford(state, kind)) return 'Not enough resources';
    for (const [k, v] of Object.entries(COSTS[kind])) state.inv[k] -= v;
    if (kind === 'torch') state.player.torch = true;
    if (kind === 'spear') state.player.spear = true;
    state.built += 1;
    addFloat(state, state.player.x, state.player.y - 26, `Crafted ${kind}!`, '#9be37e');
    emit(state, 'craft');
    return null;
  }
  for (const s of state.structures) {
    if (Math.hypot(s.x - x, s.y - y) < 70) return 'Too close to another building';
  }
  if (nearestNode(state, x, y, 46)) return 'Too close to a tree or rock';
  if (!canAfford(state, kind)) return 'Not enough resources';
  for (const [k, v] of Object.entries(COSTS[kind])) state.inv[k] -= v;
  const s = { kind, x, y, lit: kind === 'campfire', builtT: state.time };
  if (kind === 'pyre') s.lit = false;
  state.structures.push(s);
  state.built += 1;
  addFloat(state, x, y - 30, kind === 'pyre' ? 'Signal pyre built!' : kind === 'shelter' ? 'Shelter built!' : 'Campfire built!', '#9be37e');
  burst(state, x, y, '#ffd76a', 14, 120);
  emit(state, 'craft');
  if (kind === 'campfire' && state.stage === 0) { state.stage = 1; toast(state, 'New goal: build a shelter'); }
  if (kind === 'shelter' && state.stage === 1) { state.stage = 2; toast(state, 'New goal: build the signal pyre'); }
  if (kind === 'pyre' && state.stage === 2) { state.stage = 3; toast(state, 'New goal: light the pyre (F)'); }
  return null;
}

export function cookAll(state) {
  const fire = nearestStructure(state, state.player.x, state.player.y, 130, 'campfire');
  if (!fire || !fire.lit) { toast(state, 'Need a lit campfire nearby'); return false; }
  if (state.inv.fish <= 0) { toast(state, 'No raw fish to cook'); return false; }
  const n = state.inv.fish;
  state.inv.fish = 0;
  state.inv.cooked += n;
  state.cookedTotal += n;
  addFloat(state, fire.x, fire.y - 34, `Cooked ${n} fish`, '#ffb37a');
  emit(state, 'cook');
  return true;
}

export function eat(state, what) {
  const p = state.player;
  if (what === 'berry' && state.inv.berry > 0) {
    state.inv.berry -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.berry);
    addFloat(state, p.x, p.y - 26, `+${FOOD.berry} food`, '#ff9db1');
    emit(state, 'pickup');
    return true;
  }
  if (what === 'cooked' && state.inv.cooked > 0) {
    state.inv.cooked -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.cooked);
    addFloat(state, p.x, p.y - 26, `+${FOOD.cooked} food`, '#ffb37a');
    emit(state, 'pickup');
    return true;
  }
  if (what === 'fish' && state.inv.fish > 0) {
    state.inv.fish -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FOOD.fish);
    addFloat(state, p.x, p.y - 26, `+${FOOD.fish} food`, '#7fd4ff');
    emit(state, 'pickup');
    return true;
  }
  toast(state, 'Nothing to eat');
  return false;
}

export function lightPyre(state) {
  const pyre = nearestStructure(state, state.player.x, state.player.y, 120, 'pyre');
  if (!pyre) { toast(state, 'No signal pyre nearby'); return false; }
  if (pyre.lit) { toast(state, 'The pyre already burns'); return false; }
  pyre.lit = true;
  addFloat(state, pyre.x, pyre.y - 44, 'SIGNAL LIT — survive till dawn!', '#ffd76a');
  burst(state, pyre.x, pyre.y - 20, '#ff8a3c', 26, 200);
  emit(state, 'craft');
  if (state.stage === 3) state.stage = 4;
  toast(state, 'The flame is lit! Hold on until dawn.');
  return true;
}

export function sleepNow(state) {
  const shelter = nearestStructure(state, state.player.x, state.player.y, 110, 'shelter');
  if (!shelter) { toast(state, 'No shelter nearby'); return false; }
  if (phaseAt(state.dayTime).name !== 'night') { toast(state, 'You can only sleep at night'); return false; }
  const p = state.player;
  p.hp = Math.min(PLAYER.maxHp, p.hp + 25);
  p.hunger = Math.max(0, p.hunger - 15);
  state.day += 1;
  state.dayTime = 2;
  state.hounds = [];
  addFloat(state, shelter.x, shelter.y - 30, 'Slept till dawn  +25 HP', '#9be37e');
  emit(state, 'dawn');
  toast(state, `Day ${state.day} — the island stirs again`);
  return true;
}

export function objectiveText(state) {
  switch (state.stage) {
    case 0: return 'Goal: gather wood + stone, build a campfire (B)';
    case 1: return 'Goal: build a shelter before night (B)';
    case 2: return 'Goal: gather 8 wood + 4 stone, build the signal pyre (B)';
    case 3: return 'Goal: light the signal pyre (F) near it';
    default: return 'Goal: survive until dawn — rescue is coming!';
  }
}

// ---- simulation ------------------------------------------------------------

function spawnHound(state) {
  const a = state.rng() * Math.PI * 2;
  const f = range(state.rng, 0.85, 0.97);
  const x = WORLD.cx + Math.cos(a) * WORLD.rx * f;
  const y = WORLD.cy + Math.sin(a) * WORLD.ry * f;
  state.hounds.push({ x, y, hp: HOUND.hp, biteT: 0, flee: false, growlT: range(state.rng, 0, 3) });
}

export function update(state, dt) {
  state.time += dt;
  const p = state.player;
  if (p.swing > 0) p.swing -= dt;
  if (p.hurtT > 0) p.hurtT -= dt;

  // Clock.
  const wasNight = phaseAt(state.dayTime).name === 'night';
  state.dayTime += dt;
  if (state.dayTime >= CYCLE_SECONDS) {
    state.dayTime -= CYCLE_SECONDS;
    state.day += 1;
    const pyre = state.structures.find((s) => s.kind === 'pyre' && s.lit);
    if (pyre) {
      state.screen = 'win';
      state.over = { win: true, days: state.day, kills: state.kills, gathered: state.gathered };
      emit(state, 'win');
      return;
    }
    emit(state, 'dawn');
    toast(state, `Day ${state.day} — you survived the night`);
    state.hounds = [];
  }
  const ph = phaseAt(state.dayTime);
  const isNight = ph.name === 'night';

  // Vitals.
  p.hunger = Math.max(0, p.hunger - (100 / HUNGER_DRAIN_SECONDS) * dt);
  if (p.hunger <= 0) p.hp -= STARVE_DPS * dt;
  if (isNight) {
    if (playerNearFire(state)) p.warmth = Math.min(PLAYER.maxWarmth, p.warmth + 26 * dt);
    else p.warmth = Math.max(0, p.warmth - (100 / FREEZE_SECONDS) * dt);
    if (p.warmth <= 0) p.hp -= FREEZE_DPS * dt;
  } else {
    p.warmth = Math.min(PLAYER.maxWarmth, p.warmth + 40 * dt);
  }
  if (p.hp <= 0) {
    p.hp = 0;
    state.screen = 'over';
    state.over = { win: false, days: state.day, kills: state.kills, gathered: state.gathered, reason: p.hunger <= 0 ? 'Starved on the shore.' : 'The night took you.' };
    emit(state, 'lose');
    return;
  }

  // Hound spawning at night.
  if (isNight) {
    state.spawnT -= dt;
    const cap = Math.min(6, 2 + state.day);
    if (state.spawnT <= 0 && state.hounds.length < cap) {
      spawnHound(state);
      state.spawnT = 18;
      emit(state, 'growl');
      toast(state, 'Something moves in the dark…');
    }
  }

  // Hounds.
  const nearFire = playerNearFire(state);
  for (const h of state.hounds) {
    h.growlT -= dt;
    if (h.growlT <= 0) { h.growlT = range(state.rng, 6, 12); emit(state, 'growl'); }
    if (h.biteT > 0) h.biteT -= dt;
    const dx = p.x - h.x;
    const dy = p.y - h.y;
    const d = Math.hypot(dx, dy) || 1;
    let tx = p.x;
    let ty = p.y;
    if (nearFire && d < HOUND.fireKeepOut + 60) {
      // Circle the firelight instead of charging in.
      const away = Math.atan2(h.y - p.y, h.x - p.x);
      tx = p.x + Math.cos(away) * (HOUND.fireKeepOut + 10);
      ty = p.y + Math.sin(away) * (HOUND.fireKeepOut + 10);
    }
    const mx = tx - h.x;
    const my = ty - h.y;
    const md = Math.hypot(mx, my);
    if (md > 4) {
      const step = Math.min(md, HOUND.speed * dt);
      const nx = h.x + (mx / md) * step;
      const ny = h.y + (my / md) * step;
      if (isLand(nx, ny)) { h.x = nx; h.y = ny; }
    }
    if (d < HOUND.biteRange && h.biteT <= 0) {
      h.biteT = HOUND.biteCooldown;
      p.hp -= HOUND.biteDamage;
      p.hurtT = 0.5;
      addFloat(state, p.x, p.y - 26, `-${HOUND.biteDamage}`, '#ff6b6b');
      burst(state, p.x, p.y, '#ff6b6b', 8, 110);
      emit(state, 'hurt');
      if (p.hp <= 0) {
        p.hp = 0;
        state.screen = 'over';
        state.over = { win: false, days: state.day, kills: state.kills, gathered: state.gathered, reason: 'Torn down by ash hounds.' };
        emit(state, 'lose');
        return;
      }
    }
  }
  // Keep hounds from stacking on one spot.
  for (let i = 0; i < state.hounds.length; i += 1) {
    for (let j = i + 1; j < state.hounds.length; j += 1) {
      const a = state.hounds[i];
      const b = state.hounds[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 30) {
        const push = (30 - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
      }
    }
  }

  // Regrow.
  for (const n of state.nodes) {
    if (n.amount <= 0) {
      n.regrow -= dt;
      if (n.regrow <= 0) n.amount = n.max;
    }
  }

  // Embers drifting from lit fires.
  state.emberT -= dt;
  if (state.emberT <= 0) {
    state.emberT = 0.12;
    for (const s of state.structures) {
      if (!s.lit) continue;
      state.particles.push({
        x: s.x + range(state.rng, -8, 8), y: s.y - 14,
        vx: range(state.rng, -8, 8), vy: range(state.rng, -70, -40),
        life: range(state.rng, 0.5, 1.1), t: 0,
        size: range(state.rng, 1.5, 3.5),
        color: pick(state.rng, ['#ffb37a', '#ff8a3c', '#ffd76a']),
        gravity: -30,
      });
    }
  }

  // Particles and floats.
  for (const pt of state.particles) {
    pt.t += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += pt.gravity * dt;
  }
  state.particles = state.particles.filter((pt) => pt.t < pt.life);
  for (const f of state.floats) { f.t += dt; f.y -= 26 * dt; }
  state.floats = state.floats.filter((f) => f.t < 1.1);
  for (const t of state.toasts) t.t += dt;
  state.toasts = state.toasts.filter((t) => t.t < 4);
  if (state.messageT > 0) state.messageT -= dt;
}
