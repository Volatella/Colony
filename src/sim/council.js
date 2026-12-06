// The council of houses: once three families each have two or more living members, their elders
// sit together. Every season one of them puts a proposal to the council and the elders vote by
// their natures, their faith and their feelings for one another. The Director may sway the vote.
// Bitter votes start feuds between houses; a marriage between them ends one.
import { BUILDINGS, DAYS_PER_YEAR } from './defs.js';
import { houses, startExodus } from './legacy.js';
import { addThought, hasTrait, opinion, changeOpinion } from './pawn.js';
import { COMMANDMENTS, hasCommandment } from './society.js';
import { statusOf, changeAttitude } from './factions.js';
import { WONDERS, wonderOptions, wondersUnlocked, lateGame } from './wonders.js';
import { rivalShrine, banShrine } from './rival.js';
import { campedBands, councilOnBand } from './nomads.js';
import { wantWalls } from './walls.js';

export const SWAY_COST = 15;
const PROPOSE_DAY = 2;
const VOTE_DAY = 5;

export function makeCouncil() {
  return { seated: false, seats: [], proposal: null, decisions: [], feuds: [], since: null };
}

/** The oldest living adult of a house speaks for it. */
function elderOf(sim, house) {
  return sim.world.colonists(false).filter((p) => p.last === house && !p.child && !p.left)
    .sort((a, b) => b.age - a.age || a.id - b.id)[0] ?? null;
}

/** Re-seat the council from the living houses. */
function seat(sim) {
  const C = sim.council;
  const eligible = houses(sim).filter((h) => h.living >= 2).slice(0, 5)
    .map((h) => ({ house: h.name, elder: elderOf(sim, h.name)?.id ?? null })).filter((s) => s.elder != null);
  const was = C.seated;
  C.seated = eligible.length >= 3;
  C.seats = C.seated ? eligible : [];
  if (C.seated && !was) {
    C.since ??= sim.tick;
    sim.log(`The elders of the houses of ${listNames(eligible.map((s) => s.house))} now sit together as a council. ${sim.colonyName} will be governed by its families.`, 'info');
  } else if (!C.seated && was) {
    sim.log('Too few houses remain to fill the council. It no longer meets.', 'info');
    C.proposal = null;
  }
}

function listNames(names) {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function feudBetween(sim, a, b) {
  return sim.council?.feuds.some((f) => (f.a === a && f.b === b) || (f.a === b && f.b === a)) ?? false;
}

// ------------------------------------------------------------------ proposals

/** What the proposer would put before the council this season. */
function draft(sim, proposer) {
  const { world } = sim;
  const pop = world.colonists().length;
  const options = [];
  // a law from the heavens
  const cmd = sim.society.commandment;
  if (!cmd || sim.tick - cmd.since > DAYS_PER_YEAR * 1440) {
    const pick = hasTrait(proposer, 'devout') ? 'devotion' : hasTrait(proposer, 'kind') ? 'mercy' : proposer.faith > 60 ? 'restDay' : 'honourDead';
    if (!hasCommandment(sim, pick)) options.push({ kind: 'commandment', id: pick, weight: 2 });
  }
  // war and peace
  for (const f of sim.factions?.list ?? []) {
    if (f.kind === 'gang') continue;
    const st = statusOf(f);
    if (st === 'hostile') options.push({ kind: 'peace', faction: f.id, weight: hasTrait(proposer, 'brave') ? 1 : 3 });
    if (st === 'neutral' && sim.lastRaidFrom === f.id) options.push({ kind: 'war', faction: f.id, weight: hasTrait(proposer, 'brave') ? 3 : 1 });
  }
  // great works
  if (wondersUnlocked(sim) && !sim.lore.wonderChoice) {
    const open = wonderOptions(sim).filter((w) => !world.buildingsOf(w, false).length);
    if (open.length) options.push({ kind: 'wonder', wonder: open[(proposer.id + sim.season) % open.length], weight: 2 });
  }
  // the shrine of another god
  if (sim.rival && !sim.rival.departed && !proposer.cultist && rivalShrine(sim)) options.push({ kind: 'banShrine', weight: 3 });
  // a colony that has been hurt may want a wall before need forces it
  const st = sim.stats;
  if (sim.defence && !sim.defence.want && ((st.raids ?? 0) >= 1 || (st.livestockLost ?? 0) >= 1)) options.push({ kind: 'buildWalls', weight: 2.5 });
  // travellers camped nearby: should they be asked to stay?
  const band = campedBands(sim)[0];
  if (band && pop < sim.options.popCap - 4) options.push({ kind: 'welcomeBand', band: band.id, name: band.name, weight: pop < 12 ? 3 : 1.5 });
  // too many mouths: some should go
  if (pop >= 24) options.push({ kind: 'exodus', weight: pop >= 28 ? 4 : 2 });
  // and if nothing presses, a festival
  options.push({ kind: 'festival', weight: 1 });
  options.sort((a, b) => b.weight - a.weight);
  return options[0];
}

export function describe(sim, prop) {
  switch (prop.kind) {
    case 'commandment': return `that the colony keep the commandment "${COMMANDMENTS.find((c) => c.id === prop.id)?.name}"`;
    case 'peace': return `that envoys go to ${sim.factions.list.find((f) => f.id === prop.faction)?.name} to seek peace`;
    case 'war': return `that ${sim.colonyName} declare a feud on ${sim.factions.list.find((f) => f.id === prop.faction)?.name}`;
    case 'wonder': return `that the colony raise a ${BUILDINGS[prop.wonder].name}`;
    case 'exodus': return 'that some families leave to found a new village';
    case 'festival': return 'that a festival be held this season';
    case 'welcomeBand': return `that ${prop.name} be asked to settle among us`;
    case 'buildWalls': return 'that the village be walled';
    case 'banShrine': return `that the shrine of ${sim.rival?.name ?? 'the other god'} be torn down`;
    default: return prop.kind;
  }
}

/** How strongly an elder favours a proposal (positive: aye). */
function leaning(sim, e, prop, proposer) {
  let s = 0;
  switch (prop.kind) {
    case 'commandment': s = (e.faith - 45) / 10 + (hasTrait(e, 'devout') ? 3 : 0) - (hasTrait(e, 'skeptic') ? 4 : 0); break;
    case 'peace': s = 1 + (hasTrait(e, 'kind') ? 3 : 0) - (hasTrait(e, 'brave') ? 1 : 0); break;
    case 'war': s = -1 + (hasTrait(e, 'brave') ? 3 : 0) - (hasTrait(e, 'coward') ? 3 : 0) - (hasTrait(e, 'kind') ? 2 : 0) + (sim.lastRaidFrom === prop.faction ? 2 : 0); break;
    case 'wonder': s = 1 + (hasTrait(e, 'industrious') ? 2 : 0) - (hasTrait(e, 'lazy') ? 3 : 0); break;
    case 'exodus': s = (sim.world.colonists().length - 22) / 3 - 1; break;
    case 'festival': s = 1 + (e.mood - 45) / 15; break;
    // elders vote by allegiance
    case 'buildWalls': s = (e.fear - 30) / 15 + (hasTrait(e, 'coward') ? 2 : 0) + (hasTrait(e, 'industrious') ? 1 : 0) - (hasTrait(e, 'lazy') ? 2 : 0) - (hasTrait(e, 'brave') ? 1 : 0) + Math.min(2, (sim.stats.raids ?? 0) * 0.7); break;
    case 'welcomeBand': {
      const band = sim.nomads?.bands.find((b) => b.id === prop.band);
      s = (hasTrait(e, 'kind') ? 2 : 0) - (hasTrait(e, 'abrasive') ? 2 : 0) + ((sim.colony.foodDays ?? 0) >= 4 ? 1.5 : -2) + (band?.feasted ? 1 : 0)
        + (band?.god === 'rival' ? (e.cultist ? 3 : -2) : e.cultist ? -1 : 0.5);
      break;
    }
    case 'banShrine': s = e.cultist ? -8 : 1 + (e.faith - (e.rivalFaith ?? 0)) / 12; break;
  }
  if (e !== proposer) s += opinion(e, proposer) / 20 + (feudBetween(sim, e.last, proposer.last) ? -3 : 0);
  else s += 4;
  return s + (prop.sway ?? 0) * 4;
}

function propose(sim) {
  const C = sim.council;
  const turn = C.decisions.length % C.seats.length;
  const seatOf = C.seats[turn];
  const proposer = sim.world.getPawn(seatOf.elder);
  if (!proposer || proposer.dead) return;
  const prop = { ...draft(sim, proposer), by: proposer.id, house: seatOf.house, at: sim.tick, sway: 0 };
  C.proposal = prop;
  sim.log(`At the council, ${proposer.first} of House ${seatOf.house} proposes ${describe(sim, prop)}. The elders will vote in a few days.`, 'info', proposer.id);
}

/** The Director leans on the council, for (+1) or against (−1). Returns null or an error. */
export function swayCouncil(sim, dir) {
  const prop = sim.council?.proposal;
  if (!prop) return 'There is nothing before the council.';
  if (prop.sway === dir) return 'You have already made your will known.';
  const cost = sim.director.unlimited ? 0 : SWAY_COST;
  if (sim.director.favor < cost) return 'Not enough Favor';
  sim.director.favor -= cost;
  prop.sway = dir;
  sim.log(`The elders dream of the vote to come, and the dreams ${dir > 0 ? 'smile upon it' : 'are dark with warning'}.`, 'divine');
  return null;
}

function enact(sim, prop) {
  switch (prop.kind) {
    case 'commandment':
      sim.society.commandment = { id: prop.id, since: sim.tick };
      sim.log(`By the council's word, ${sim.colonyName} will keep the commandment "${COMMANDMENTS.find((c) => c.id === prop.id).name}".`, 'divine');
      break;
    case 'peace': {
      const f = sim.factions.list.find((x) => x.id === prop.faction);
      changeAttitude(sim, f, 35, 'the council sent envoys');
      break;
    }
    case 'war': {
      const f = sim.factions.list.find((x) => x.id === prop.faction);
      changeAttitude(sim, f, -30, 'the council declared a feud');
      break;
    }
    case 'wonder':
      sim.lore.wonderChoice = prop.wonder;
      sim.log(`The council has spoken: the colony will raise a ${BUILDINGS[prop.wonder].name}.`, 'info');
      break;
    case 'exodus':
      startExodus(sim, true);
      break;
    case 'festival':
      sim.lore.extraFestival = sim.tick;
      break;
    case 'banShrine':
      banShrine(sim);
      break;
    case 'welcomeBand':
      councilOnBand(sim, true);
      break;
    case 'buildWalls':
      wantWalls(sim, 'the council voted for it');
      break;
  }
}

function vote(sim) {
  const C = sim.council;
  const prop = C.proposal;
  C.proposal = null;
  const proposer = sim.world.getPawn(prop.by);
  if (!proposer || proposer.dead || proposer.left) return;
  const ballots = C.seats.map((s) => {
    const e = sim.world.getPawn(s.elder);
    return e && !e.dead ? { house: s.house, e, s: leaning(sim, e, prop, proposer) } : null;
  }).filter(Boolean);
  const ayes = ballots.filter((b) => b.s > 0);
  const passed = ayes.length * 2 > ballots.length;
  const tally = `${ayes.length} to ${ballots.length - ayes.length}`;
  sim.log(`The council votes ${passed ? 'for' : 'against'} the proposal of House ${prop.house}, ${tally}.`, passed ? 'good' : 'info', proposer.id);
  C.decisions.push({ tick: sim.tick, kind: prop.kind, text: describe(sim, prop), house: prop.house, passed, tally, swayed: prop.sway });
  if (C.decisions.length > 30) C.decisions.shift();
  sim.stats.councilVotes = (sim.stats.councilVotes ?? 0) + 1;
  if (passed) enact(sim, prop);
  else if (prop.kind === 'welcomeBand') councilOnBand(sim, false);
  // the proposer's house feels it
  for (const p of sim.world.colonists()) if (p.last === prop.house && !p.child) addThought(sim, p, passed ? 'councilWon' : 'councilLost');
  // the bitterest opponent may turn a quarrel into a feud
  const foe = ballots.filter((b) => b.house !== prop.house && b.s < -3).sort((a, b) => a.s - b.s)[0];
  if (foe && !feudBetween(sim, foe.house, prop.house) && (passed || opinion(proposer, foe.e) < -10)) {
    C.feuds.push({ a: prop.house, b: foe.house, since: sim.tick });
    sim.log(`Bad blood: the vote has set House ${foe.house} against House ${prop.house}.`, 'bad');
  }
}

/** Feuds sour the houses' members on each other; a marriage between them ends one. */
function tendFeuds(sim) {
  const C = sim.council;
  const cols = sim.world.colonists(false);
  for (const f of [...C.feuds]) {
    const wed = cols.find((p) => {
      const o = p.spouse ? sim.world.getPawn(p.partner) : null;
      return o && !o.dead && p.last === f.a && o.last === f.b;
    });
    if (wed || sim.tick - f.since > 2 * DAYS_PER_YEAR * 1440) {
      C.feuds.splice(C.feuds.indexOf(f), 1);
      sim.log(wed ? `A marriage joins House ${f.a} and House ${f.b}, and the feud between them is ended.` : `The old feud between House ${f.a} and House ${f.b} is forgotten.`, 'good');
      continue;
    }
    const as = cols.filter((p) => p.last === f.a), bs = cols.filter((p) => p.last === f.b);
    for (const a of as) for (const b of bs) {
      if (opinion(a, b) > -30) {
        changeOpinion(a, b, -1);
        changeOpinion(b, a, -1);
      }
    }
  }
}

export function feudMood(sim, p, add) {
  const f = sim.council?.feuds.find((x) => x.a === p.last || x.b === p.last);
  if (f) add(`Our house feuds with House ${f.a === p.last ? f.b : f.a}`, -3);
}

/** Once a day, from the second year. */
export function dailyCouncil(sim) {
  if (!lateGame(sim)) return;
  const C = sim.council;
  if (sim.dayOfSeason === 0 || !C.seated) seat(sim);
  if (!C.seated) return;
  // seats follow the living: a dead elder's heir takes the chair
  for (const s of C.seats) {
    const e = sim.world.getPawn(s.elder);
    if (!e || e.dead || e.left || e.faction !== 'colony') s.elder = elderOf(sim, s.house)?.id ?? s.elder;
  }
  if (sim.dayOfSeason === PROPOSE_DAY && !C.proposal) propose(sim);
  else if (sim.dayOfSeason === VOTE_DAY && C.proposal) vote(sim);
  tendFeuds(sim);
}

export { WONDERS };
