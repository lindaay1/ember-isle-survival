// Ember Isle: Last Light — tuning and constants.
// One place for every number the game balances on, so a balance pass touches
// this file only and the simulation files never hard-code a magic number.
export const VIEW = { w: 1280, h: 720 };

export const WORLD = {
  w: 2600,
  h: 1800,
  cx: 1300,
  cy: 900,
  rx: 1080,
  ry: 720,
  // Ellipse factor where sand gives way to grass (0..1 of the island radius).
  grassEdge: 0.8,
};

export const DAY_SECONDS = 100;
export const NIGHT_SECONDS = 55;
export const CYCLE_SECONDS = DAY_SECONDS + NIGHT_SECONDS;

export const PLAYER = {
  speed: 178,
  radius: 15,
  gatherRange: 96,
  attackRange: 88,
  attackArc: 1.9, // radians, centred on the aim direction
  swingSeconds: 0.38,
  unarmedDamage: 7,
  spearDamage: 16,
  maxHp: 100,
  maxHunger: 100,
  maxWarmth: 100,
};

// Hunger drains 100 points over this many seconds; at 0 hunger, health drains.
export const HUNGER_DRAIN_SECONDS = 260;
export const STARVE_DPS = 2.0;
// At night, away from any light, warmth drains 100 points over this long.
export const FREEZE_SECONDS = 75;
export const FREEZE_DPS = 1.5;

export const FOOD = { berry: 18, fish: 12, cooked: 35 };

export const COSTS = {
  campfire: { wood: 3, stone: 2 },
  torch: { wood: 2 },
  spear: { wood: 2, stone: 1 },
  shelter: { wood: 5, stone: 3 },
  pyre: { wood: 8, stone: 4 },
};

export const BUILD_ORDER = ['campfire', 'torch', 'spear', 'shelter', 'pyre'];

export const BUILD_INFO = {
  campfire: { name: 'Campfire', blurb: 'Warm light. Scares hounds. Cook fish nearby (C).' },
  torch: { name: 'Torch', blurb: 'Carried light. Hounds keep their distance.' },
  spear: { name: 'Spear', blurb: 'A real weapon. Two hits drop a hound.' },
  shelter: { name: 'Shelter', blurb: 'Sleep through the night (E). Restores health.' },
  pyre: { name: 'Signal Pyre', blurb: 'Light it (F) and survive till dawn to be rescued.' },
};

export const HOUND = {
  hp: 30,
  speed: 138,
  biteDamage: 8,
  biteCooldown: 1.1,
  biteRange: 36,
  // Hounds will not close past this distance from a lit campfire.
  fireKeepOut: 205,
};

export const NODE_YIELD = { palm: { wood: 2 }, rock: { stone: 2 }, bush: { berry: 2 }, pool: { fish: 1 } };
export const NODE_REGROW_SECONDS = { palm: 60, rock: 90, bush: 45, pool: 30 };

export const LIGHT_RADIUS = { player: 60, torch: 170, campfire: 265, pyre: 340 };
