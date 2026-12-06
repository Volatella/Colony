// Lore: what the colony makes of its own story. Seasonal festivals and holy days on the
// anniversaries of miracles; myths about the Director, told around the fire from the second
// year on; temples dedicated to a myth; and an epilogue when the tale is done.
// Nothing here draws on sim.rng: choices are made by deterministic rules, so recording a myth
// in the first year changes nothing until it is first told.
import { BUILDINGS, BIOMES, DAYS_PER_YEAR, DAYS_PER_SEASON, SEASONS, SPECIES, TICKS_PER_DAY } from './defs.js';
import { addThought, hasTrait } from './pawn.js';
import { startGathering, leaderOf } from './society.js';
import { bestTemple, avgFaith } from './director.js';
import { houses, generations } from './legacy.js';
import { eraOf, ERAS } from './tech.js';
import { lateGame, WONDERS } from './wonders.js';
import { directorTitle } from './powers.js';

export const DEDICATE_COST = 20;
export const MAX_MYTHS = 30;

export function makeLore() {
  return { myths: [], nextMyth: 1, lastMyth: {}, festivals: 0, skipped: 0, wonderChoice: null, epilogue: null, extraFestival: null };
}

// ------------------------------------------------------------------ the calendar

/** The festivals of the year: [season, day of season (0-based), name, what it celebrates]. */
export const FESTIVALS = [
  { season: 0, day: 2, name: 'Sowing Day', desc: 'Seed is blessed and the first furrow cut.' },
  { season: 1, day: 4, name: 'Midsummer', desc: 'The longest day, with bonfires until dawn.' },
  { season: 2, day: 6, name: 'Harvest Home', desc: 'The last sheaf is brought in with singing.' },
  { season: 3, day: 4, name: 'Midwinter', desc: 'Lights against the long dark.' },
];

export function festivalToday(sim) {
  return FESTIVALS.find((f) => f.season === sim.season && f.day === sim.dayOfSeason) ?? null;
}

/** Miracles a year or more old whose anniversary is today. */
export function holyDayToday(sim) {
  const doy = sim.day % DAYS_PER_YEAR;
  return sim.lore.myths.find((m) => m.kind === 'miracle' && m.holy && m.doy === doy && sim.day - m.day >= DAYS_PER_YEAR) ?? null;
}

/** The days ahead worth marking, for the UI. */
export function upcoming(sim, n = 4) {
  const out = [];
  for (let d = 0; d < DAYS_PER_YEAR && out.length < n; d++) {
    const day = sim.day + d;
    const season = Math.floor(day / DAYS_PER_SEASON) % 4;
    const f = FESTIVALS.find((x) => x.season === season && x.day === day % DAYS_PER_SEASON);
    if (f) out.push({ in: d, name: f.name, desc: f.desc, kind: 'festival' });
    for (const m of sim.lore.myths) {
      if (m.kind === 'miracle' && m.holy && m.doy === day % DAYS_PER_YEAR && day - m.day >= DAYS_PER_YEAR) out.push({ in: d, name: m.holy, desc: `The anniversary of ${m.title}.`, kind: 'holy' });
    }
  }
  return out;
}

function festivalSite(sim) {
  const { world } = sim;
  return world.buildingsOf('grandhall')[0] ?? world.buildingsOf('tavern')[0] ?? world.buildingsOf('campfire')[0] ?? null;
}

/** Festivals and holy days begin at midday; hard times mean a festival goes unkept. */
export function hourlyLore(sim) {
  if (!lateGame(sim) || sim.hour !== 11 && sim.hour !== 13) return;
  const soc = sim.society;
  const { world } = sim;
  const cols = world.colonists(false);
  if (cols.length < 3) return;
  const busy = soc.gathering || sim.raids.some((r) => !r.over);
  const key = `${sim.year}-${sim.season}`;
  const extra = sim.lore.extraFestival != null && sim.tick - sim.lore.extraFestival < DAYS_PER_SEASON * TICKS_PER_DAY && sim.hour === 13;
  const f = festivalToday(sim) ?? (extra ? { name: 'The Council\'s Festival', desc: '' } : null);
  if (f && sim.hour === (extra && !festivalToday(sim) ? 13 : 11) && sim.lore.lastFestival !== `${key}-${f.name}`) {
    const site = festivalSite(sim);
    const lean = world.inventory.meal < cols.length / 2 || (sim.colony.foodDays ?? 10) < 3;
    if (extra) sim.lore.extraFestival = null;
    if (busy || !site || lean) {
      sim.lore.lastFestival = `${key}-${f.name}`;
      sim.lore.skipped++;
      for (const p of world.colonists()) addThought(sim, p, 'festivalSkipped');
      sim.log(`${f.name} comes, but there is no heart for it this year${lean ? ': the stores are too thin' : busy ? ': there is danger abroad' : ''}.`, 'bad');
    } else {
      sim.lore.lastFestival = `${key}-${f.name}`;
      startGathering(sim, 'festival', site, leaderOf(sim), { name: f.name, hours: 5 });
    }
    return;
  }
  const h = holyDayToday(sim);
  if (h && sim.hour === 11 && !busy && h.keptYear !== sim.year) {
    const temple = h.temple ? world.buildings.get(h.temple) : null;
    const site = temple?.built ? temple : bestTemple(sim)?.b;
    if (!site) return;
    h.keptYear = sim.year;
    const priest = cols.filter((p) => !p.child && !p.cultist).sort((a, b) => b.faith - a.faith || a.id - b.id)[0];
    startGathering(sim, 'holyday', site, priest, { name: h.holy, hours: 4 });
  }
}

// ------------------------------------------------------------------ myths

const MIRACLE_TITLES = ['The Day of the {P}', 'How the Director Sent the {P}', 'The {P} at {C}', 'When the {P} Came'];
const WRATH_TITLES = ['The Wrath of the {P}', 'When the {P} Fell on {C}', 'The Dark Day of the {P}', 'The {P} and the Fearful'];
const PERSONAL = ['How the {P} Came to {N}', 'The {P} of {N}'];

function pick(list, n) {
  return list[Math.abs(n) % list.length];
}

/** Remember an act of the Director (called when a power is used). */
export function recordPower(sim, power, target = {}) {
  if (!sim.lore || power.cost < 15) return;
  const L = sim.lore;
  if (sim.tick - (L.lastMyth[power.id] ?? -1e9) < 10 * TICKS_PER_DAY) return;
  const kind = power.kind === 'wrath' ? 'wrath' : power.kind === 'miracle' ? 'miracle' : null;
  if (!kind) return;
  const who = target.pawn != null ? sim.world.getPawn(target.pawn) : null;
  const named = who?.kind === 'human' && who.faction === 'colony';
  const seed = sim.tick + power.id.length * 7 + L.nextMyth;
  const title = (named ? pick(PERSONAL, seed) : pick(kind === 'wrath' ? WRATH_TITLES : MIRACLE_TITLES, seed))
    .replace('{P}', power.name).replace('{C}', sim.colonyName).replace('{N}', who?.first ?? '');
  L.lastMyth[power.id] = sim.tick;
  addMyth(sim, { kind, title, power: power.id, hero: named ? who.id : null, text: `${power.name} ${kind === 'wrath' ? 'struck' : 'blessed'} ${named ? who.name : sim.colonyName} in ${SEASONS[sim.season]} of Year ${sim.year}.` });
}

/** A great beast brought down becomes a hero's tale. */
export function recordSlaying(sim, beast, hero) {
  if (!sim.lore || !SPECIES[beast.species]?.mythic) return;
  const name = SPECIES[beast.species].name;
  addMyth(sim, { kind: 'hero', title: `The Slaying of the ${name}`, hero: hero?.faction === 'colony' ? hero.id : null, text: `${hero?.faction === 'colony' ? hero.name : 'The settlers'} slew the ${name} in ${SEASONS[sim.season]} of Year ${sim.year}.` });
}

function addMyth(sim, m) {
  const L = sim.lore;
  const myth = { id: L.nextMyth++, day: sim.day, doy: sim.day % DAYS_PER_YEAR, tellings: 0, believers: 0, ...m };
  if (m.kind === 'miracle') myth.holy = holyName(m);
  L.myths.push(myth);
  if (L.myths.length > MAX_MYTHS) {
    const least = [...L.myths].sort((a, b) => a.tellings - b.tellings || a.id - b.id)[0];
    L.myths.splice(L.myths.indexOf(least), 1);
  }
}

function holyName(m) {
  const POWER_DAYS = {
    rain: 'the Day the Rain Came', manna: 'Manna Day', bless: 'Blessing Day', resurrect: 'the Day of Returning', heal: 'the Day of Mending',
    bounty: 'Bounty Day', fertile: 'the Green Feast', calmwaters: 'the Day of Still Waters', aurora: 'the Night of Lights',
  };
  return POWER_DAYS[m.power] ?? `the Feast of the ${m.title.replace(/^(The Day of the|How the Director Sent the|The|When the) /, '').replace(/ (at|Came).*$/, '')}`;
}

export function mythById(sim, id) {
  return sim.lore?.myths.find((m) => m.id === id) ?? null;
}

/** How a settler sees the Director, from the myths they believe and their own faith and fear. */
export function directorView(p) {
  if (p.cultist) return 'forsaken';
  if ((p.rivalFaith ?? 0) > 30 && p.faith > 30 && Math.abs(p.faith - p.rivalFaith) < 20) return 'torn';
  if (hasTrait(p, 'skeptic') && p.faith < 30) return 'doubting';
  const b = p.myths ?? [];
  if (!b.length) return p.faith < 15 ? 'doubting' : p.fear > p.faith ? 'fearful' : 'trusting';
  const wrath = p.mythWrath ?? 0, grace = b.length - wrath;
  return wrath > grace ? 'fearful' : grace > wrath * 2 ? 'loving' : 'awed';
}

/** Every third evening from the second year, someone tells an old tale by the fire. */
function tellTale(sim) {
  const { world } = sim;
  const L = sim.lore;
  const ready = L.myths.filter((m) => sim.day - m.day >= DAYS_PER_SEASON);
  if (!ready.length) return;
  const myth = [...ready].sort((a, b) => a.tellings - b.tellings || a.id - b.id)[0];
  const adults = world.colonists(false).filter((p) => !p.child && !p.mental && !p.downed);
  if (adults.length < 2) return;
  const teller = [...adults].sort((a, b) => b.skills.social - a.skills.social || a.id - b.id)[0];
  const listeners = adults.filter((p) => p !== teller && !(p.myths ?? []).includes(myth.id)).slice(0, 6);
  if (!listeners.length) {
    myth.tellings++;
    return;
  }
  for (const p of [teller, ...listeners]) {
    if (!(p.myths ??= []).includes(myth.id)) {
      p.myths.push(myth.id);
      if (myth.kind === 'wrath') p.mythWrath = (p.mythWrath ?? 0) + 1;
      myth.believers++;
    }
    if (myth.kind === 'rival') {
      // a tale of the other god draws listeners to it
      if (!hasTrait(p, 'devout')) p.rivalFaith = Math.min(100, (p.rivalFaith ?? 0) + 4);
      continue;
    }
    if (myth.kind === 'triumph') {
      p.rivalFaith = Math.max(0, (p.rivalFaith ?? 0) - 5);
      if (!p.cultist) p.faith = Math.min(100, p.faith + 4);
      addThought(sim, p, 'heardMyth');
      continue;
    }
    if (p.cultist) continue;
    if (myth.kind === 'wrath') {
      p.fear = Math.min(100, p.fear + 5);
      p.faith = Math.min(100, p.faith + 1);
    } else p.faith = Math.min(100, p.faith + (hasTrait(p, 'skeptic') ? 1 : 3));
    addThought(sim, p, 'heardMyth');
  }
  myth.tellings++;
  sim.stats.talesTold = (sim.stats.talesTold ?? 0) + 1;
  sim.log(`Around the fire, ${teller.first} tells ${listeners.length === 1 ? listeners[0].first : `${listeners.length} listeners`} the tale of “${myth.title}”.`, 'divine', teller.id);
}

/** Dedicate a temple to a myth: its worship is a little stronger. Returns null or an error. */
export function dedicateTemple(sim, buildingId, mythId) {
  const b = sim.world.buildings.get(buildingId);
  if (!b || !b.built || !BUILDINGS[b.type].worship) return 'Only a finished place of worship can be dedicated.';
  if (b.type === 'shrine') return 'A shrine is too humble; dedicate a temple.';
  const myth = mythById(sim, mythId);
  if (!myth || myth.kind === 'hero' || myth.kind === 'rival') return 'Choose a tale of the Director.';
  if (b.myth === mythId) return 'It is already dedicated to that tale.';
  const cost = sim.director.unlimited ? 0 : DEDICATE_COST;
  if (sim.director.favor < cost) return 'Not enough Favor';
  sim.director.favor -= cost;
  b.myth = mythId;
  myth.temple = b.id;
  sim.log(`The ${BUILDINGS[b.type].name} is dedicated to “${myth.title}”. Its prayers ring a little louder.`, 'divine');
  return null;
}

// ------------------------------------------------------------------ mood and the daily round

export function loreMood(sim, p, add) {
  if (sim.world.buildingsOf('grandhall').length) add('Proud of the Grand Hall', 4);
}

export function dailyLore(sim) {
  if (!sim.lore.epilogue && sim.goal?.status === 'won') writeEpilogue(sim, 'victory');
  if (!lateGame(sim)) return;
  if (sim.day % 3 === 0) tellTale(sim);
  // the tale is done: ten years in free play
  if (!sim.lore.epilogue && sim.options.scenario === 'sandbox' && sim.day >= 10 * DAYS_PER_YEAR && sim.world.colonists().length) writeEpilogue(sim, 'ten years');
}

// ------------------------------------------------------------------ the epilogue

/** The tale of the colony, scored. Pure: it reads the state and builds the text. */
export function epilogue(sim) {
  const { world } = sim;
  const pop = world.colonists().length;
  const hs = houses(sim);
  const renown = hs.reduce((s, h) => s + h.renown, 0);
  const wonders = [...WONDERS, 'greattemple'].filter((w) => world.buildingsOf(w).length);
  const myths = sim.lore?.myths ?? [];
  const told = myths.filter((m) => m.tellings > 0);
  const faith = Math.round(avgFaith(sim));
  const peak = Math.max(sim.stats.peakPop ?? 0, pop);
  const elapsed = Math.floor(sim.day / DAYS_PER_YEAR);
  const acts = Object.values(sim.director.used ?? {}).reduce((s, n) => s + n, 0);
  const parts = [
    { label: 'Peak population', value: peak, points: peak * 10 },
    { label: 'Wonders raised', value: wonders.length, points: wonders.length * 150 },
    { label: 'Renown of the houses', value: renown, points: renown },
    { label: 'Faith', value: faith, points: faith * 2 },
    { label: 'Myths told', value: told.length, points: told.length * 15 },
    { label: 'Technologies', value: sim.tech.known.length, points: sim.tech.known.length * 10 },
    { label: 'Generations', value: generations(sim), points: generations(sim) * 40 },
    { label: 'Years endured', value: sim.year, points: (pop ? sim.year : sim.year - 1) * 20 },
  ];
  const score = parts.reduce((s, x) => s + x.points, 0);
  const g = sim.director.grace, w = sim.director.wrath;
  const lines = [];
  lines.push(`${sim.colonyName} was founded by a handful of settlers in the ${(BIOMES[sim.options.biome]?.name ?? 'wild lands').toLowerCase()}. ${pop ? `${elapsed > 1 ? `${elapsed} years later` : elapsed === 1 ? 'A year later' : 'Now'} ${pop} ${pop === 1 ? 'soul lives' : 'souls live'} there, in the ${ERAS[eraOf(sim)]}.` : `In the end, none of them remained.`}`);
  if (wonders.length) lines.push(`They raised ${wonders.map((x) => `the ${BUILDINGS[x].name}`).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`);
  const top = hs.filter((h) => h.members > 1).slice(0, 3);
  if (top.length) lines.push(`Their great families were ${top.map((h) => `the House of ${h.name}`).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`);
  if (sim.council?.decisions.length) lines.push(`Their council of houses voted ${sim.council.decisions.length} time${sim.council.decisions.length === 1 ? '' : 's'}${sim.council.feuds.length ? `, and some feuds were never healed` : ''}.`);
  if (told.length) lines.push(`They still tell of ${told.slice(0, 3).map((m) => `“${m.title}”`).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`);
  const wrathTold = myths.filter((m) => m.kind === 'wrath').length, graceTold = myths.filter((m) => m.kind === 'miracle').length;
  lines.push(g + w === 0 && !acts ? 'Their Director never once showed a hand.' : g + w === 0 ? (wrathTold > graceTold ? 'They remember their Director with dread.' : 'They remember their Director as a giver of wonders.') : g > w * 2 ? 'They remember their Director as a kind and patient god.' : w > g * 2 ? 'They remember their Director with dread.' : 'They remember their Director as both shepherd and storm.');
  return { title: `The Chronicle of ${sim.colonyName}`, subtitle: `as told of ${directorTitle(sim)}`, lines, parts, score, date: sim.dateString() };
}

/** Mark the moment the tale is told, once; the UI shows it. */
export function writeEpilogue(sim, why) {
  if (sim.lore.epilogue) return;
  const e = epilogue(sim);
  sim.lore.epilogue = { tick: sim.tick, why, score: e.score };
  sim.log(`The tale of ${sim.colonyName} is told (${why}). Its score: ${e.score}.`, 'divine');
}
