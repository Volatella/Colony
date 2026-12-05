// Wonders of the late game: great works beyond the Great Temple, raised one at a time once the
// colony is settled in the Iron Age. Each has one lasting effect. Nothing here stirs before the
// second year, so the early game plays exactly as before.
import { BUILDINGS, DAYS_PER_YEAR } from './defs.js';
import { eraOf, TECHS } from './tech.js';
import { hasCoast } from './seas.js';
import { addThought } from './pawn.js';
import { addDeed } from './legacy.js';

export const WONDERS = ['library', 'granary', 'grandhall', 'beacon'];
export const INSPIRE_COST = 30;

/** The late game begins with the second year. */
export function lateGame(sim) {
  return sim.day >= DAYS_PER_YEAR;
}

export function hasWonder(sim, type) {
  return sim.world.buildingsOf(type).length > 0;
}

/** Wonders this colony could raise at all (the Beacon needs a harbour). */
export function wonderOptions(sim) {
  return WONDERS.filter((w) => w !== 'beacon' || (hasCoast(sim) && sim.world.buildingsOf('dock').length > 0));
}

export function wondersUnlocked(sim) {
  return lateGame(sim) && eraOf(sim) >= 2;
}

/** Which wonder the colony means to raise next, or null. */
export function nextWonder(sim) {
  if (!wondersUnlocked(sim)) return null;
  const { world } = sim;
  const c = sim.colony;
  if ((c.pop ?? 0) < 8) return null;
  // one great work at a time, the Great Temple included
  if ([...WONDERS, 'greattemple'].some((w) => world.buildingsOf(w, false).some((b) => !b.built))) return null;
  const open = wonderOptions(sim).filter((w) => !world.buildingsOf(w, false).length);
  if (!open.length) return null;
  const chosen = sim.lore?.wonderChoice;
  if (chosen && open.includes(chosen)) return chosen;
  // otherwise the colony's own judgement of what it lacks most
  const need = (w) => {
    switch (w) {
      case 'granary': return (c.foodDays ?? 10) < 8 ? 6 : 2;
      case 'library': return TECHS.some((t) => !sim.tech.known.includes(t.id)) ? 4 : 1;
      case 'grandhall': return (sim.council?.seated ? 4 : 1) + ((c.avgMood ?? 50) < 50 ? 2 : 0);
      case 'beacon': return (sim.seas?.boats.length ?? 0) >= 2 ? 4 : 1;
      default: return 0;
    }
  };
  return open.sort((a, b) => need(b) - need(a) || WONDERS.indexOf(a) - WONDERS.indexOf(b))[0];
}

/** Whether the stores can begin a wonder (it need not all be there yet). */
export function canBegin(sim, type) {
  return Object.entries(BUILDINGS[type].cost).every(([k, n]) => (sim.world.inventory[k] ?? 0) >= n * 0.4);
}

/** The Director plants an idea in every dreaming mind. Returns null or an error. */
export function inspireWonder(sim, type) {
  if (!WONDERS.includes(type)) return 'Unknown wonder';
  if (!wondersUnlocked(sim)) return 'The colony is not yet ready for great works (the Iron Age, and its second year).';
  if (!wonderOptions(sim).includes(type)) return 'That wonder cannot be raised here.';
  if (sim.world.buildingsOf(type, false).length) return 'It is already raised or being raised.';
  if (sim.lore.wonderChoice === type) return 'They already dream of it.';
  const cost = sim.director.unlimited ? 0 : INSPIRE_COST;
  if (sim.director.favor < cost) return 'Not enough Favor';
  sim.director.favor -= cost;
  sim.director.grace += cost;
  sim.lore.wonderChoice = type;
  sim.log(`The settlers wake from the same dream: a ${BUILDINGS[type].name} rising over ${sim.colonyName}. They will build it next.`, 'divine');
  for (const p of sim.world.colonists()) if (!p.cultist) p.faith = Math.min(100, p.faith + 2);
  return null;
}

/** Called when any building is finished. */
export function onWonderBuilt(sim, b) {
  if (!WONDERS.includes(b.type)) return;
  const def = BUILDINGS[b.type];
  sim.stats.wonders = (sim.stats.wonders ?? 0) + 1;
  if (sim.lore.wonderChoice === b.type) sim.lore.wonderChoice = null;
  sim.log(`The ${def.name} stands complete — a wonder of the age. ${sim.colonyName} will be remembered for it.`, 'divine');
  for (const p of sim.world.colonists()) addThought(sim, p, 'wonderBuilt');
  // the settler who put most work into it is remembered
  const [top] = Object.entries(b.labour ?? {}).sort((x, y) => y[1] - x[1]);
  const builder = top ? sim.world.getPawn(+top[0]) : null;
  if (builder) addDeed(sim, builder, `Raised the ${def.name}`, 12);
}

/** Lasting effects, read by the systems they touch. */
export const wonderEffects = {
  research: (sim) => (hasWonder(sim, 'library') ? 1.5 : 1),
  spoilage: (sim) => (hasWonder(sim, 'granary') ? 0.5 : 1),
  seaRisk: (sim) => (hasWonder(sim, 'beacon') ? 0.5 : 1),
};

/** The granary is opened when the colony is starving. */
export function dailyWonders(sim) {
  if (!hasWonder(sim, 'granary')) return;
  const hungry = sim.world.colonists().filter((p) => p.needs.food < 0.15);
  if (hungry.length >= 2 && (sim.colony.foodDays ?? 10) < 2 && !sim.lore.granaryOpened) {
    sim.lore.granaryOpened = sim.tick;
    sim.world.inventory.grain = (sim.world.inventory.grain ?? 0) + 40;
    sim.log('The Great Granary\'s reserve is opened to the hungry: forty measures of grain.', 'good');
  }
  if (sim.lore.granaryOpened && sim.tick - sim.lore.granaryOpened > DAYS_PER_YEAR * 1440) sim.lore.granaryOpened = null;
}
