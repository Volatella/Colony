// Trade: what goods are worth, caravans bartering at the colony, and market days at the stall
// where surplus is sold to the neighbours for silver and silver buys what the colony lacks.
import { voyageBoat, sendVoyage } from './seas.js';
import { TICKS_PER_DAY } from './defs.js';
import { statusOf, changeAttitude } from './factions.js';
import { addLivestock, livestock, penCapacity } from './husbandry.js';
import { addThought } from './pawn.js';

/** What a unit of each good is worth, in silver. */
export const VALUE = {
  wood: 1, stone: 1, iron: 3, berries: 0.6, grain: 0.7, meat: 0.8, meal: 2, herbs: 4, tools: 18, weapons: 14, bows: 10, hides: 2,
  parkas: 12, fish: 0.6, cabbage: 0.6, bread: 1.6, milk: 0.8, eggs: 0.8, flax: 1, cloth: 4, tunics: 12, silver: 1,
};
/** Livestock bought as animals, not goods. */
export const ANIMAL_PRICE = { chicken: 6, goat: 14 };

/** What the colony keeps back from any trade. */
export function reserveOf(sim) {
  const c = sim.colony;
  const pop = c.pop ?? 1;
  return {
    wood: c.woodTarget ?? 40, stone: c.stoneTarget ?? 15, meal: pop * 4, grain: pop * 4, berries: 0, meat: pop * 2, iron: 10, herbs: 6,
    tools: 0, weapons: 0, bows: 0, hides: 8, parkas: 0, fish: pop * 2, cabbage: pop * 2, bread: pop * 4, milk: pop, eggs: pop,
    flax: 6, cloth: pop * 2, tunics: 0, silver: 1e9,
  };
}

/** Goods the colony wants, most wanted first. */
export function wishesOf(sim) {
  const c = sim.colony;
  const inv = sim.world.inventory;
  const wishes = ['herbs', 'tools', 'meal', 'iron', 'weapons', 'bows', 'grain'];
  if (sim.season >= 2) wishes.unshift('parkas');
  if ((c.foodDays ?? 9) < 6) wishes.unshift('meal', 'grain');
  if ((inv.flax ?? 0) < 6 && sim.world.buildingsOf('loom').some((b) => b.built)) wishes.push('flax');
  return wishes;
}

/** The friendliest neighbour that will trade at all, and its price factor (0.8 – 1.25). */
export function tradePartner(sim) {
  const fs = (sim.factions?.list ?? []).filter((f) => f.kind === 'settlement' && statusOf(f) !== 'hostile');
  if (!fs.length) return null;
  const f = fs.sort((a, b) => b.attitude - a.attitude)[0];
  return { f, rate: 1 + Math.max(-40, Math.min(100, f.attitude)) / 400 };
}

export function hasMarket(sim) {
  return sim.world.buildingsOf('market').some((b) => b.built);
}

/** Sell what the colony can spare for silver. Returns the silver earned. */
export function sellSurplus(sim, rate, maxValue = Infinity) {
  const inv = sim.world.inventory;
  const reserve = reserveOf(sim);
  let earned = 0;
  const sold = {};
  const keys = Object.keys(VALUE).filter((k) => k !== 'silver').sort((a, b) => VALUE[b] - VALUE[a]);
  for (const k of keys) {
    let spare = Math.max(0, (inv[k] ?? 0) - (reserve[k] ?? 0));
    // keep a few tools, weapons and coats for the next settler
    if (k === 'tools' || k === 'weapons' || k === 'parkas' || k === 'tunics') spare = Math.max(0, spare - 2);
    while (spare > 0 && earned < maxValue) {
      spare--;
      inv[k]--;
      earned += VALUE[k] * 0.6 * rate;
      sold[k] = (sold[k] ?? 0) + 1;
    }
  }
  const silver = Math.floor(earned);
  inv.silver = (inv.silver ?? 0) + silver;
  return { silver, sold };
}

/**
 * Market day: every few days, a colony with a market stall sells its surplus to the friendliest
 * neighbour and spends silver on what it lacks, including farm animals for empty pens.
 */
export function marketDay(sim) {
  if (!hasMarket(sim)) return null;
  const partner = tradePartner(sim);
  if (!partner) return null;
  const { f } = partner;
  let { rate } = partner;
  const { world } = sim;
  const inv = world.inventory;
  // with Navigation, a boat carries a hold of goods to the neighbour: more, at a better price
  const boat = voyageBoat(sim);
  if (boat) rate *= 1.15;
  // a stall can only move so much in a day
  const { silver: earned } = sellSurplus(sim, rate, boat ? 240 : 150);
  if (boat && earned > 20) {
    sendVoyage(sim, boat, f.name);
    sim.log(`The ${boat.name} sets sail for ${f.name} with the market goods.`, 'info');
  }
  const bought = {};
  const price = (k) => Math.max(1, Math.round((VALUE[k] * 1.15) / rate));
  const spend = (k, n) => {
    for (let i = 0; i < n && inv.silver >= price(k); i++) {
      inv.silver -= price(k);
      inv[k] = (inv[k] ?? 0) + 1;
      bought[k] = (bought[k] ?? 0) + 1;
    }
  };
  const c = sim.colony;
  const adults = world.colonists().filter((p) => !p.child).length;
  if ((c.foodDays ?? 9) < 5) spend('grain', 20);
  if (inv.herbs < 6) spend('herbs', 6 - inv.herbs);
  if (inv.iron < 8) spend('iron', 8 - inv.iron);
  const tools = inv.tools + world.colonists().filter((p) => p.gear.tool).length;
  if (tools < adults) spend('tools', Math.min(2, adults - tools));
  if (sim.season >= 2 && inv.parkas < 1) spend('parkas', 2);
  if ((sim.stats.raids ?? 0) > 0) {
    const armed = inv.weapons + world.colonists().filter((p) => p.gear.weapon).length;
    if (armed < Math.ceil(adults * 0.6)) spend('weapons', 2);
    const bows = inv.bows + world.colonists().filter((p) => p.gear.bow).length;
    if (bows < Math.ceil(adults * 0.4)) spend('bows', 2);
  }
  if ((inv.herbs ?? 0) < 12 && inv.silver > 60) spend('herbs', 4);
  if ((inv.flax ?? 0) < 6 && world.buildingsOf('loom').some((b) => b.built)) spend('flax', 9);
  // animals for the pens
  const room = penCapacity(world) - livestock(world).length;
  let animals = 0;
  for (const sp of ['chicken', 'goat']) {
    const have = livestock(world).filter((a) => a.species === sp).length;
    const want = Math.min(room - animals, have < 2 ? 2 - have : 0);
    for (let i = 0; i < want && inv.silver >= ANIMAL_PRICE[sp]; i++) {
      inv.silver -= ANIMAL_PRICE[sp];
      const m = world.buildingsOf('market').find((b) => b.built);
      addLivestock(sim, sp, 1, m.x, m.y);
      bought[sp === 'chicken' ? 'chickens' : 'goats'] = (bought[sp === 'chicken' ? 'chickens' : 'goats'] ?? 0) + 1;
      animals++;
    }
  }
  // silver smooths quarrels: a gift to an angry neighbour
  const angry = (sim.factions?.list ?? []).filter((x) => x.kind === 'settlement' && statusOf(x) === 'hostile' && x !== f)[0];
  if (angry && inv.silver >= 80) {
    inv.silver -= 60;
    changeAttitude(sim, angry, 12, 'a gift of silver');
    sim.log(`The colony sends 60 silver to ${angry.name} to cool their anger.`, 'info');
  }
  // and word of a prosperous market draws newcomers
  if (inv.silver >= 140 && (sim.colony.beds ?? 0) >= (sim.colony.pop ?? 0) && sim.rng.chance(0.35)) {
    inv.silver -= 80;
    sim.log('Tales of the busy market at ' + sim.colonyName + ' travel far.', 'info');
    sim.spawnWanderer();
  }
  sim.stats.silverEarned = (sim.stats.silverEarned ?? 0) + earned;
  const desc = Object.entries(bought).map(([k, n]) => `${n} ${k}`).join(', ');
  if (earned || desc) {
    sim.log(`Market day: ${f.name} bought the colony's surplus for ${earned} silver${desc ? `, and the settlers bought ${desc}` : ''}.`, 'good');
    changeAttitude(sim, f, 1);
    for (const p of world.colonists()) if (!p.child && sim.rng.chance(0.5)) addThought(sim, p, 'marketDay');
  }
  return { earned, bought };
}

export function dailyMarket(sim) {
  if (sim.day % 4 === 2) marketDay(sim);
}

export { TICKS_PER_DAY };
