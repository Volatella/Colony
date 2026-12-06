// Crafts found, not researched. Settlers who handle a thing often enough sometimes notice a new
// use for it: the quarryman who keeps finding clay where the rock meets the river, the fisher
// who hangs her catch over the smoke, the forager whose hands are stained red by the berries.
// A discovery is made by a named person, on a day, and the colony keeps it for good. The tech
// tree stays for the great leaps; these are the small, local and surprising ones.
import { TICKS_PER_DAY, T } from './defs.js';
import { addDeed } from './legacy.js';
import { hasTrait } from './pawn.js';

/** What a settler's hands count. Delivered goods of these kinds, plus wounds tended. */
export const TALLIED = new Set(['stone', 'fish', 'meat', 'berries', 'hides', 'herbs']);

export const CRAFTS = {
  pottery: {
    name: 'Pottery', icon: '⚱',
    from: (h) => h.stone ?? 0, need: 60, skill: 'mining',
    where: (sim) => nearWater(sim),
    effect: 'Clay jars in the stores: food spoils a quarter slower.',
    tale: (p) => `${p.first}, quarrying where the rock meets the water, noticed that the clay there held its shape in the fire. By evening there were jars drying in the sun: pottery has come to ${'$C'}.`,
  },
  smoking: {
    name: 'Smoking', icon: '♨',
    from: (h) => (h.fish ?? 0) + (h.meat ?? 0), need: 60, skill: 'cooking',
    effect: 'Fish and meat are hung over the smoke: they keep as well as bread.',
    tale: (p) => `${p.first} hung the day's catch too near the fire and found it, days later, still good to eat. The settlers have learned to smoke their fish and meat.`,
  },
  dyes: {
    name: 'Dyes', icon: '✿',
    from: (h) => h.berries ?? 0, need: 90, skill: 'farming',
    effect: 'Cloth dyed with berry juice: fine clothes lift the spirits more.',
    tale: (p) => `${p.first}, hands stained red from a season of berry-picking, steeped a scrap of cloth in the juice. Now the colony has colours.`,
  },
  herblore: {
    name: 'Herb lore', icon: '❦',
    from: (h) => (h.herbs ?? 0) + (h.tend ?? 0) * 3, need: 36, skill: 'medicine',
    effect: 'A stronger poultice: wounds are tended better.',
    tale: (p) => `${p.first} has tended so many wounds that the healroot gave up a secret: boiled with moss, it closes cuts that once festered.`,
  },
  trinkets: {
    name: 'Shell trinkets', icon: '🐚',
    from: (h) => h.fish ?? 0, need: 40, skill: 'crafting', coast: true,
    where: (sim) => sim.options.biome === 'coast',
    effect: 'Shells strung into trinkets: merchants pay silver for them.',
    tale: (p) => `${p.first} strung the prettiest shells from the shore on a cord. A passing merchant offered silver for it, and now half the colony gathers shells.`,
  },
};

const GAP = 5 * TICKS_PER_DAY; // one discovery at a time
const FROM_DAY = 13;

export function makeCrafts() {
  return { known: {}, last: null };
}

export function knowsCraft(sim, id) {
  return !!sim.crafts?.known[id];
}

/** A settler handled something (from deliveries and tending). No randomness. */
export function tally(p, type, qty = 1) {
  if (p.faction !== 'colony') return;
  p.handled ??= {};
  p.handled[type] = (p.handled[type] ?? 0) + qty;
}

function nearWater(sim) {
  const { world } = sim;
  const c = world.center;
  for (let dy = -18; dy <= 18; dy++) {
    for (let dx = -18; dx <= 18; dx++) {
      const x = c.x + dx, y = c.y + dy;
      if (world.inBounds(x, y) && world.terrain[world.idx(x, y)] === T.WATER) return true;
    }
  }
  return false;
}

/** Daily: someone whose hands know a thing well may stumble on a craft. */
export function dailyCrafts(sim) {
  const C = sim.crafts;
  if (sim.day < FROM_DAY || (C.last != null && sim.tick - C.last < GAP)) return;
  const cands = [];
  for (const p of sim.world.colonists()) {
    if (p.child || !p.handled || p.mental || p.downed) continue;
    for (const id in CRAFTS) {
      const d = CRAFTS[id];
      if (C.known[id]) continue;
      const n = d.from(p.handled);
      if (n < d.need) continue;
      cands.push({ p, id, d, n });
    }
  }
  if (!cands.length) return;
  for (const { p, id, d, n } of cands) {
    if (d.where && !d.where(sim)) continue;
    // a little more likely the more they have handled, the better they are at it, and the keener
    let chance = 0.06 + Math.min(0.1, (n / d.need - 1) * 0.05) + (p.skills[d.skill] ?? 0) * 0.008;
    if (hasTrait(p, 'industrious')) chance += 0.03;
    if (hasTrait(p, 'lazy')) chance -= 0.03;
    if (!sim.rng.chance(chance)) continue;
    discover(sim, id, p);
    return;
  }
}

export function discover(sim, id, p) {
  const C = sim.crafts;
  const d = CRAFTS[id];
  if (C.known[id]) return false;
  C.known[id] = { by: p.id, name: p.name, tick: sim.tick };
  C.last = sim.tick;
  sim.log(d.tale(p).replace('$C', sim.colonyName), 'good', p.id);
  addDeed(sim, p, `Discovered ${d.name.toLowerCase()}`, 3);
  return true;
}

// ------------------------------------------------------------------ effects

/** Spoilage multiplier for an item (pottery for all food; smoking for fish and meat). */
export function spoilFactor(sim, k) {
  if (!sim.crafts) return 1;
  let f = 1;
  if (sim.crafts.known.pottery) f *= 0.75;
  if (sim.crafts.known.smoking && (k === 'fish' || k === 'meat')) f *= 0.4;
  return f;
}

/** Extra mood for fine clothes once dyes are known. */
export function clothesBonus(sim) {
  return sim.crafts?.known.dyes ? 2 : 0;
}

/** Better tending with herb lore. */
export function tendBonus(sim) {
  return sim.crafts?.known.herblore ? 0.12 : 0;
}

/** Silver a caravan pays for shell trinkets. */
export function trinketSilver(sim) {
  if (!sim.crafts?.known.trinkets) return 0;
  const n = sim.world.colonists().filter((p) => !p.child).length;
  return Math.min(20, 3 + n);
}

/** A caravan at the stores buys the colony's trinkets before the trading begins. */
export function sellTrinkets(sim, cv) {
  const s = trinketSilver(sim);
  if (!s) return 0;
  sim.world.inventory.silver = (sim.world.inventory.silver ?? 0) + s;
  sim.crafts.silver = (sim.crafts.silver ?? 0) + s;
  sim.log(`The merchants buy the colony's shell trinkets for ${s} silver.`, 'good');
  return s;
}
