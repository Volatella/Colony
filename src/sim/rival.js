// A rival god. Another unseen power arrives in the second year (or at once in the Two Gods
// scenario) and contends for the settlers' hearts. It never targets the Director; it acts on the
// world with a handful of the existing powers, wins followers (the Adversary cult becomes its
// faith), raises a shrine of its own, and may be answered: the Director can reply to one of its
// acts within the hour, for half the price, and those who see the reply turn from it.
// Nothing here runs until the rival exists, and the storyteller cannot send it before day 40.
import { DAYS_PER_YEAR, TICKS_PER_DAY, TICKS_PER_HOUR } from './defs.js';
import { POWER_BY_ID, usePower, powerCost } from './powers.js';
import { addThought, hasTrait } from './pawn.js';
import { gainDomain } from './director.js';
import { findSpot } from './planner.js';
import { changeAttitude } from './factions.js';

export const STRIKE_COST = 25;

const NAMES = ['the Pale Mother', 'Vorn the Hungry', 'the Smiling Lord', 'Ashka of the Deep', 'the Grey Tide', 'Morrow the Unbidden'];

export const TEMPERS = {
  jealous: {
    name: 'Jealous', desc: 'It strikes at whatever the colony holds dear: fields, health, friendships.',
    acts: ['drought', 'blight', 'discord', 'eclipse', 'plague'],
  },
  seductive: {
    name: 'Seductive', desc: 'It wins hearts with gifts: food from nowhere, lights in the sky, sudden love.',
    acts: ['manna', 'bless', 'aurora', 'cupid', 'harvest'],
  },
  wrathful: {
    name: 'Wrathful', desc: 'It rules by fear: lightning, storms, wolves and bitter cold.',
    acts: ['lightning', 'storm', 'wolves', 'coldsnap', 'heatwave', 'squall'],
  },
};

/** How the Director may answer each act (cheaper, and only for an hour). */
export const ANSWERS = {
  drought: 'rain', blight: 'fertile', plague: 'mend', eclipse: 'aurora', discord: 'bless', heatwave: 'rain',
  lightning: 'mend', storm: 'clear', coldsnap: 'clear', squall: 'calmwaters',
  manna: 'aurora', bless: 'aurora', aurora: 'bless', cupid: 'aurora', harvest: 'aurora',
};
/** Too cruel for a colony still finding its feet. */
const HARSH = ['lightning', 'wolves', 'plague'];
const SEASONAL = { coldsnap: (s) => s.season >= 2, heatwave: (s) => s.season === 1, drought: (s) => s.season <= 1, blight: (s) => s.season <= 2 };
const ANSWER_WINDOW = TICKS_PER_HOUR * 1.5;

function hash(n) {
  let h = n >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function followers(sim) {
  return sim.rival ? sim.world.colonists().filter((p) => p.cultist && !p.dead) : [];
}

export function rivalShrine(sim) {
  return sim.world.buildingsOf('rivalshrine', false)[0] ?? null;
}

/** The rival comes. `temper` may be forced (tests, scenarios). */
export function arrive(sim, temper = null) {
  if (sim.rival && !sim.rival.departed) return 'A rival is already here.';
  const h = hash(sim.seed + sim.day * 7919);
  const keys = Object.keys(TEMPERS);
  const t = temper && TEMPERS[temper] ? temper : keys[h % keys.length];
  const name = NAMES[(h >>> 8) % NAMES.length];
  sim.rival = {
    name, temper: t, favor: 30, arrived: sim.tick, nextAct: sim.tick + TICKS_PER_DAY, acts: 0, answered: 0, peak: 0,
    answer: null, majoritySince: null, starvedSince: null, departed: null, shrineBuilt: 0, struck: 0,
  };
  // any cult of the Adversary was always its work
  if (sim.society.cultName) sim.society.cultName = name;
  sim.stats.rivals = (sim.stats.rivals ?? 0) + 1;
  // some of the neighbours hear it too
  for (const f of sim.factions?.list ?? []) if (f.kind === 'settlement') f.god = hash(sim.seed + f.id.length * 97 + f.name.length * 13) % 3 === 0 ? 'rival' : 'director';
  sim.log(`Another power stirs in the dark beyond the firelight: ${name}, a ${TEMPERS[t].name.toLowerCase()} god, has come to contend for ${sim.colonyName}.`, 'rival');
  // the fearful and the doubting hear it first
  for (const p of sim.world.colonists()) {
    if (p.child) continue;
    p.rivalFaith = Math.max(p.rivalFaith ?? 0, Math.round(p.fear / 3 + Math.max(0, 30 - p.faith) / 2));
  }
  return null;
}

// ------------------------------------------------------------------ acts

/** Choose a target for one of the rival's acts, or null if it has none. */
function targetFor(sim, power) {
  const { world } = sim;
  const cols = world.colonists().filter((p) => !p.child);
  if (!cols.length) return null;
  const devout = [...cols].filter((p) => !p.cultist).sort((a, b) => b.faith - a.faith || a.id - b.id);
  const doubters = [...cols].filter((p) => !p.cultist).sort((a, b) => a.faith - b.faith || a.id - b.id);
  switch (power.target) {
    case 'pawn': {
      // gifts go to the doubting; harm to the Director's faithful
      const p = power.kind === 'miracle' || power.id === 'cupid' ? doubters[0] : devout[0];
      return p ? { pawn: p.id } : null;
    }
    case 'tile':
    case 'area': {
      if (power.id === 'lightning') {
        const p = devout[0];
        return p ? { tile: world.idx(Math.max(0, p.x - 2), p.y) } : null;
      }
      if (power.id === 'harvest') {
        const farm = [...sim.farmTiles][0];
        return farm != null ? { tile: farm } : null;
      }
      return { tile: world.idx(world.center.x, world.center.y + 2) };
    }
    default:
      return {};
  }
}

/** The rival acts: a power from its temper, if it can afford one. */
export function rivalAct(sim, id = null) {
  const R = sim.rival;
  if (!R || R.departed) return 'No rival';
  const list = TEMPERS[R.temper].acts.filter((a) => (a !== 'squall' || (sim.seas?.deep ?? 0) > 300) && (sim.day >= DAYS_PER_YEAR || !HARSH.includes(a)) && SEASONAL[a]?.(sim) !== false);
  const pick = id ?? list[sim.rng.int(0, list.length - 1)];
  const power = POWER_BY_ID[pick];
  if (!power) return 'Unknown power';
  if (!id && R.favor < power.cost * 0.8) return 'Too weak';
  const target = targetFor(sim, power);
  if (!target) return 'No target';
  sim.rivalActing = true;
  sim.rivalWitnessed = false;
  let err;
  try {
    err = usePower(sim, pick, target, true);
  } finally {
    sim.rivalActing = false;
  }
  if (err) return err;
  // word of it spreads even where no one saw it done
  if (!sim.rivalWitnessed) for (const p of sim.world.colonists()) rivalWitness(sim, p, power.kind === 'miracle' ? 'miracle' : 'wrath', 0.5);
  R.favor = Math.max(0, R.favor - power.cost * 0.8);
  R.acts++;
  R.lastAct = { power: pick, tick: sim.tick };
  const answer = ANSWERS[pick];
  R.answer = answer ? { act: pick, power: answer, until: sim.tick + ANSWER_WINDOW, target } : null;
  sim.log(`${cap(R.name)} has worked its will: ${power.name}.${answer ? ` You may answer it with ${POWER_BY_ID[answer].name}.` : ''}`, 'rival', target.pawn ?? null);
  recordRivalMyth(sim, power);
  return null;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Settlers who witness one of the rival's acts turn toward it (called from witness()). */
export function rivalWitness(sim, p, kind, strength) {
  if (p.child) return;
  p.rivalFaith = Math.min(100, (p.rivalFaith ?? 0) + (kind === 'miracle' ? 6 : 4) * strength * (hasTrait(p, 'devout') ? 0.4 : hasTrait(p, 'skeptic') ? 0.6 : 1));
  if (kind !== 'miracle') p.fear = Math.min(100, p.fear + 4 * strength);
  addThought(sim, p, kind === 'miracle' ? 'rivalGift' : 'rivalWrath');
}

/** What answering the rival's last act would cost the Director. */
export function answerCost(sim) {
  const a = sim.rival?.answer;
  return a ? Math.ceil(powerCost(sim, POWER_BY_ID[a.power]) / 2) : 0;
}

/** The Director answers the rival's last act, at half the price. Returns null or an error. */
export function answerRival(sim) {
  const R = sim.rival;
  const a = R?.answer;
  if (!a || sim.tick > a.until) return 'There is nothing to answer.';
  const power = POWER_BY_ID[a.power];
  const cost = answerCost(sim);
  if (sim.director.favor < cost) return 'Not enough Favor';
  const target = power.target === 'pawn' ? { pawn: a.target.pawn } : power.target === 'tile' || power.target === 'area' ? { tile: a.target.tile ?? sim.world.idx(sim.world.center.x, sim.world.center.y) } : {};
  const err = usePower(sim, a.power, target, true);
  if (err) return err;
  sim.director.favor -= cost;
  sim.director.used[a.power] = (sim.director.used[a.power] ?? 0) + 1;
  sim.director.grace += cost;
  gainDomain(sim, power.cat, cost, null);
  R.answer = null;
  R.answered++;
  R.favor = Math.max(0, R.favor - 10);
  sim.stats.answered = (sim.stats.answered ?? 0) + 1;
  for (const p of sim.world.colonists()) {
    if (p.child) continue;
    p.rivalFaith = Math.max(0, (p.rivalFaith ?? 0) - (p.cultist ? 5 : 8));
    if (!p.cultist) p.faith = Math.min(100, p.faith + 4);
    addThought(sim, p, 'rivalAnswered');
  }
  sim.log(`The Director answers ${R.name}: ${power.name}. All who saw it know whose power is greater.`, 'divine');
  recordTriumph(sim, power);
  return null;
}

/** The Director's lightning on the rival's shrine. */
export function strikeShrine(sim) {
  const s = rivalShrine(sim);
  if (!s) return 'The rival has no shrine.';
  const cost = sim.director.unlimited ? 0 : STRIKE_COST;
  if (sim.director.favor < cost) return 'Not enough Favor';
  sim.director.favor -= cost;
  sim.director.wrath += cost;
  sim.rival.struck++;
  sim.rival.shrineAfter = sim.tick + 20 * TICKS_PER_DAY;
  sim.destroyBuilding(s, 'struck down by the Director');
  for (const p of sim.world.colonists()) {
    if (p.cultist) {
      p.rivalFaith = Math.max(0, (p.rivalFaith ?? 0) - 10);
      p.fear = Math.min(100, p.fear + 8);
    } else p.faith = Math.min(100, p.faith + 2);
  }
  sim.log(`Lightning splits the shrine of ${sim.rival.name}. Its followers wail.`, 'divine');
  return null;
}

/** The council votes the rival's shrine down. */
export function banShrine(sim) {
  const s = rivalShrine(sim);
  if (!s) return;
  sim.destroyBuilding(s, 'torn down by order of the council');
  sim.rival.shrineAfter = sim.tick + 30 * TICKS_PER_DAY;
  for (const p of sim.world.colonists()) if (p.cultist) p.rivalFaith = Math.max(0, (p.rivalFaith ?? 0) - 8);
  sim.log(`By the council's word, the shrine of ${sim.rival.name} is torn down.`, 'divine');
}

// ------------------------------------------------------------------ myths of the two gods

function recordRivalMyth(sim, power) {
  if (!sim.lore || power.cost < 15) return;
  const R = sim.rival;
  if (sim.tick - (R.lastMythAt ?? -1e9) < 10 * TICKS_PER_DAY) return;
  R.lastMythAt = sim.tick;
  pushMyth(sim, { kind: 'rival', title: `When ${cap(R.name)} Sent the ${power.name}`, text: `${cap(R.name)} sent ${power.name} upon ${sim.colonyName} in Year ${sim.year}.` });
}

function recordTriumph(sim, power) {
  const R = sim.rival;
  pushMyth(sim, { kind: 'triumph', title: `How the Director Answered ${cap(R.name)}`, power: power.id, text: `The Director answered ${R.name} with ${power.name} in Year ${sim.year}.` });
}

function pushMyth(sim, m) {
  const L = sim.lore;
  if (!L) return;
  if (L.myths.some((x) => x.title === m.title)) return;
  L.myths.push({ id: L.nextMyth++, day: sim.day, doy: sim.day % DAYS_PER_YEAR, tellings: 0, believers: 0, ...m });
  if (L.myths.length > 30) {
    const least = [...L.myths].sort((a, b) => a.tellings - b.tellings || a.id - b.id)[0];
    L.myths.splice(L.myths.indexOf(least), 1);
  }
}

// ------------------------------------------------------------------ the round

/** Hourly: the rival's Favor, its acts, and the answer window closing. */
export function hourlyRival(sim) {
  const R = sim.rival;
  if (!R || R.departed) return;
  const n = followers(sim).length;
  const shrine = rivalShrine(sim);
  R.favor = Math.max(0, Math.min(100, R.favor + (n ? 0.08 + n * 0.12 : sim.tick - R.arrived < 20 * TICKS_PER_DAY ? 0.06 : -0.05) + (shrine?.built ? 0.12 : 0)));
  if (R.answer && sim.tick > R.answer.until) R.answer = null;
  if (sim.tick >= R.nextAct) {
    R.nextAct = sim.tick + Math.round((3 + sim.rng.next() * 2) * TICKS_PER_DAY);
    rivalAct(sim);
  }
}

/** Daily: conversions both ways, the shrine, majority and departure. */
export function dailyRival(sim) {
  const R = sim.rival;
  if (!R || R.departed) return;
  const { world } = sim;
  const adults = world.colonists().filter((p) => !p.child);
  const soc = sim.society;
  // its whispers reach the doubting; the Director's faithful feel it fade
  for (const p of adults) {
    const rf = p.rivalFaith ?? 0;
    let pull = R.temper === 'seductive' ? 1.2 : 0.6;
    if (p.faith < 25) pull += 1;
    if (hasTrait(p, 'devout')) pull -= 1.2;
    p.rivalFaith = Math.max(0, Math.min(100, rf + pull - (p.faith > 60 ? 1 : 0.3)));
    if (!p.cultist && !p.prophet && p.rivalFaith > 40 && p.rivalFaith > p.faith) {
      p.cultist = true;
      soc.cultName = R.name;
      soc.cultFounded ||= sim.tick;
      sim.log(`${p.first} has turned from the Director to ${R.name}.`, 'rival', p.id);
    } else if (p.cultist && p.faith > p.rivalFaith + 10) {
      p.cultist = false;
      sim.log(`${p.first} has renounced ${R.name} and returned to the Director.`, 'good', p.id);
    }
  }
  const n = followers(sim).length;
  R.peak = Math.max(R.peak, n);
  // neighbours who share the colony's god warm to it; the others cool
  const colonyGod = adults.length && n * 2 > adults.length ? 'rival' : 'director';
  for (const f of sim.factions?.list ?? []) {
    if (f.kind !== 'settlement' || !f.god) continue;
    changeAttitude(sim, f, f.god === colonyGod ? 0.4 : -0.4, null);
  }
  // the faithful of the rival raise it a shrine
  if (n >= 2 && !rivalShrine(sim) && sim.tick >= (R.shrineAfter ?? 0)) {
    const spot = findSpot(sim, 'rivalshrine', 18);
    if (spot) {
      const b = world.placeBuilding('rivalshrine', spot.x, spot.y, false);
      b.priority = 5;
      R.shrineBuilt++;
      sim.log(`The followers of ${R.name} have begun a shrine to it.`, 'rival');
    }
  }
  // a majority held for a year means the colony is lost to it
  if (adults.length && n * 2 > adults.length) R.majoritySince ??= sim.tick;
  else R.majoritySince = null;
  // a god without worshippers fades
  if (n === 0 && !rivalShrine(sim) && R.favor < 10 && sim.tick - R.arrived >= 20 * TICKS_PER_DAY) R.starvedSince ??= sim.tick;
  else R.starvedSince = null;
  if (R.starvedSince != null && sim.tick - R.starvedSince >= 10 * TICKS_PER_DAY) depart(sim);
}

function depart(sim) {
  const R = sim.rival;
  R.departed = sim.tick;
  R.answer = null;
  if (sim.society.cultName === R.name) sim.society.cultName = null;
  for (const p of sim.world.colonists()) p.rivalFaith = 0;
  for (const f of sim.factions?.list ?? []) if (f.god === 'rival') f.god = 'director';
  sim.log(`Starved of worship, ${R.name} withdraws into the dark. The colony is the Director's alone.`, 'divine');
  pushMyth(sim, { kind: 'triumph', title: `The Going of ${cap(R.name)}`, text: `${cap(R.name)} was starved of faith and left ${sim.colonyName} in Year ${sim.year}.` });
}

export function rivalMood(sim, p, add) {
  const R = sim.rival;
  if (!R || R.departed) return;
  if (p.cultist && rivalShrine(sim)?.built) add(`Prays to ${R.name}`, 4);
  else if (!p.cultist && followers(sim).length >= 2 && p.faith > 50) add(`${cap(R.name)} has followers among us`, -3);
}

