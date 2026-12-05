// Knowledge: research eras (stone → bronze → iron) and the technologies that unlock buildings,
// recipes and bonuses. The colony chooses its own studies; the Director can nudge its minds.
import { TICKS_PER_DAY, BIOMES } from './defs.js';
import { hasCoast } from './seas.js';

export const ERAS = ['Stone Age', 'Bronze Age', 'Iron Age'];
/** How many technologies of the previous era must be known to enter the next. */
export const ERA_GATE = [0, 3, 3];

export const TECHS = [
  // ---- stone
  { id: 'hearth', era: 0, cost: 60, name: 'Hearths', icon: '♨', desc: 'Huts get fire pits. Shelters are much warmer, burning a little wood each cold day.' },
  { id: 'tailoring', era: 0, cost: 70, name: 'Tailoring', icon: '✂', desc: 'Hides from the hunt are sewn into fur parkas that keep out the cold.' },
  { id: 'fishing', era: 0, cost: 50, name: 'Fishing', icon: '≋', desc: 'Settlers fish from the shore: food that does not depend on the harvest.' },
  { id: 'cabbage', era: 0, cost: 55, name: 'Hardy Crops', icon: '❀', desc: 'Cabbages that shrug off frost, and millet that thrives in heat and drought.' },
  // ---- bronze
  { id: 'baking', era: 1, cost: 120, name: 'Milling & Baking', icon: '◍', desc: 'A bakery turns grain into bread: more food from every harvest, and it keeps.' },
  { id: 'wells', era: 1, cost: 90, name: 'Wells', icon: '◎', desc: 'Wells water the fields in drought and put out fires faster.' },
  { id: 'tavern', era: 1, cost: 100, name: 'Brewing', icon: '♣', desc: 'A tavern where settlers drink, sing and make friends.' },
  { id: 'bronze', era: 1, cost: 130, name: 'Bronze Working', icon: '⚒', desc: 'A smithy crafts tools, spears and bows twice as fast.' },
  { id: 'weaving', era: 1, cost: 90, name: 'Weaving', icon: '⌇', desc: 'Flax fields and a loom: cloth for fine clothes that lift the spirits and keep off the chill.' },
  { id: 'irrigation', era: 1, cost: 100, name: 'Irrigation', icon: '≈', desc: 'Ditches carry water from rivers and wells to the fields. Irrigated crops ignore drought and grow faster.' },
  { id: 'boats', era: 1, cost: 100, req: 'fishing', name: 'Boatbuilding', icon: '⛵', desc: 'A dock on open water and fishing boats that work the deep grounds, where the catch is far richer than from the shore. Trade barges tie up at the dock.' },
  { id: 'trade', era: 1, cost: 110, name: 'Coinage & Trade', icon: '⚖', desc: 'A market stall: surplus is sold for silver on market days, silver buys what is lacking, and caravans pay better.' },
  // ---- iron
  { id: 'iron', era: 2, cost: 200, name: 'Iron Working', icon: '⚔', desc: 'Iron tools and blades: tools speed work more, spears cut deeper.' },
  { id: 'medicine', era: 2, cost: 180, name: 'Herbal Medicine', icon: '✚', desc: 'Better doctoring: wounds are tended far more skilfully, disease is beaten sooner.' },
  { id: 'masonry', era: 2, cost: 170, name: 'Masonry', icon: '▦', desc: 'Stone houses: three beds, warm, and they do not burn.' },
  { id: 'navigation', era: 2, cost: 170, req: 'boats', name: 'Navigation', icon: '✵', desc: 'A lighthouse that warns the boats of squalls, and the craft to sail the market\'s goods to distant neighbours for better prices.' },
  { id: 'rotation', era: 2, cost: 160, name: 'Crop Rotation', icon: '↻', desc: 'Fields yield a third more at harvest.' },
];
export const TECH_BY_ID = Object.fromEntries(TECHS.map((t) => [t.id, t]));

export function makeTech() {
  return { known: [], current: null, progress: 0, focus: null, era: 0, points: 0 };
}

export function knows(sim, id) {
  return !!sim.tech?.known.includes(id);
}

export function eraOf(sim) {
  const t = sim.tech;
  let era = 0;
  for (let e = 1; e < ERAS.length; e++) {
    const prev = TECHS.filter((x) => x.era === e - 1 && t.known.includes(x.id)).length;
    if (prev >= ERA_GATE[e]) era = e;
    else break;
  }
  return era;
}

export function available(sim) {
  const era = eraOf(sim);
  return TECHS.filter((t) => t.era <= era && !sim.tech.known.includes(t.id) && (!t.req || sim.tech.known.includes(t.req)));
}

/** The colony's own judgement of what to study next. */
function colonyChoice(sim) {
  const c = sim.colony;
  const winterSoon = sim.season >= 2;
  const opts = available(sim);
  if (!opts.length) return null;
  const score = (t) => {
    let s = 10 - t.cost / 20;
    if (t.id === 'hearth' || t.id === 'tailoring') s += winterSoon ? 12 : 5;
    if (t.id === 'fishing' || t.id === 'cabbage' || t.id === 'baking' || t.id === 'rotation') s += (c.foodDays ?? 9) < 6 ? 10 : 3;
    if (t.id === 'medicine') s += (c.needsTending ?? 0) * 3;
    if (t.id === 'bronze' || t.id === 'iron') s += (sim.stats.raids ?? 0) > 1 ? 5 : 1;
    if (t.id === 'tavern') s += (c.avgMood ?? 50) < 45 ? 6 : 1;
    if (t.id === 'irrigation') s += sim.options?.biome === 'arid' ? 9 : sim.env?.conditions?.some((x) => x.type === 'drought') ? 6 : 0;
    if (t.id === 'trade') s += (sim.world?.storedTotal() ?? 0) > (sim.world?.storageCapacity() ?? 1) * 0.6 ? 4 : 1;
    if (t.id === 'weaving') s += (c.avgMood ?? 50) < 50 ? 3 : 1;
    if (t.id === 'boats' || t.id === 'navigation') {
      const sea = BIOMES[sim.options?.biome]?.sea;
      // inland, boats are a luxury studied once the essentials are known
      s += sea ? (t.id === 'boats' ? 9 : 4) : sim.seas && hasCoast(sim) ? -4 : -30;
    }
    return s;
  };
  return opts.sort((a, b) => score(b) - score(a))[0];
}

/** Pick a research project if none is running. */
export function ensureProject(sim) {
  const t = sim.tech;
  if (t.current && !t.known.includes(t.current)) return TECH_BY_ID[t.current];
  const focus = t.focus && !t.known.includes(t.focus) && available(sim).some((x) => x.id === t.focus) ? TECH_BY_ID[t.focus] : null;
  const next = focus ?? colonyChoice(sim);
  t.current = next?.id ?? null;
  t.progress = 0;
  return next;
}

/** The Director nudges the colony's minds toward a technology. */
export function setFocus(sim, id) {
  const t = sim.tech;
  if (id && !available(sim).some((x) => x.id === id)) return 'That knowledge is out of reach for now.';
  t.focus = id;
  if (id && t.current !== id) {
    // progress carries over at half value: an idea abandoned is not wholly lost
    t.progress = Math.floor(t.progress / 2);
    t.current = id;
  }
  return null;
}

/** Add research points; completes the project when enough are gathered. */
export function addResearch(sim, points) {
  const t = sim.tech;
  const proj = ensureProject(sim);
  if (!proj) return null;
  t.progress += points;
  t.points = (t.points ?? 0) + points;
  if (t.progress >= proj.cost) {
    const before = eraOf(sim);
    t.known.push(proj.id);
    t.current = null;
    t.progress = 0;
    if (t.focus === proj.id) t.focus = null;
    sim.log(`Discovery! The settlers have learned ${proj.name}. ${proj.desc}`, 'good');
    const after = eraOf(sim);
    if (after > before) {
      t.era = after;
      sim.log(`${sim.colonyName} enters the ${ERAS[after]}.`, 'divine');
    }
    ensureProject(sim);
    return proj;
  }
  return null;
}

export function researchRate(p) {
  return (0.5 + (p.skills.social + p.skills.crafting) * 0.035) * (p.inspiredUntil > 0 ? 1.5 : 1);
}

export { TICKS_PER_DAY };
