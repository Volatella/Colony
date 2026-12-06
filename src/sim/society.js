// Faith and society: worship gatherings, feasts, leadership, the Director's commandments,
// the fear-cult of the Adversary, and settler backstories.
import { TICKS_PER_HOUR, TICKS_PER_DAY, BUILDINGS } from './defs.js';
import { addThought, changeOpinion, opinion, traitVal, hasTrait } from './pawn.js';
import { makeJob, cheb, nearestBuilding, RUNNING, DONE, FAIL } from './jobs.js';
import { findPath } from './path.js';
import { LAST } from './names.js';
import { bestTemple } from './director.js';

// ------------------------------------------------------------------ backstories

export const CHILDHOODS = [
  { id: 'farmchild', name: 'Farm child', desc: 'Grew up behind a plough.', skills: { farming: 3, construction: 1 } },
  { id: 'streeturchin', name: 'Street urchin', desc: 'Survived alone in a crowded city.', skills: { combat: 2, social: 2 } },
  { id: 'acolyte', name: 'Temple acolyte', desc: 'Raised among priests and incense.', skills: { social: 2, medicine: 1 }, faith: 20 },
  { id: 'hunterkid', name: 'Hunter\'s child', desc: 'Learned to track before they could read.', skills: { combat: 3 } },
  { id: 'apprentice', name: 'Smith\'s apprentice', desc: 'Pumped bellows for a village smith.', skills: { crafting: 3, mining: 1 } },
  { id: 'cookshelp', name: 'Kitchen help', desc: 'Grew up in a busy inn kitchen.', skills: { cooking: 3, social: 1 } },
  { id: 'orphan', name: 'War orphan', desc: 'Lost everything young; trusts no god.', skills: { combat: 1, construction: 2 }, faith: -15 },
  { id: 'herbchild', name: 'Herbalist\'s child', desc: 'Knew every root in the forest.', skills: { medicine: 3, farming: 1 } },
  { id: 'quarrychild', name: 'Quarry child', desc: 'Carried stone since the age of six.', skills: { mining: 3, construction: 1 } },
  { id: 'noble', name: 'Pampered noble', desc: 'Raised in comfort, taught letters and manners.', skills: { social: 3 }, faith: 5 },
];

export const ADULTHOODS = [
  { id: 'soldier', name: 'Deserter soldier', desc: 'Fled a war they no longer believed in.', skills: { combat: 4, medicine: 1 }, faith: -5 },
  { id: 'pilgrim', name: 'Wandering pilgrim', desc: 'Walked a thousand miles seeking a sign.', skills: { social: 2, farming: 1 }, faith: 25 },
  { id: 'carpenter', name: 'Carpenter', desc: 'Built barns and boats for a living.', skills: { construction: 4, crafting: 1 } },
  { id: 'miner', name: 'Tin miner', desc: 'Spent years in the dark under the hills.', skills: { mining: 4 } },
  { id: 'physician', name: 'Village physician', desc: 'Set bones and birthed babies.', skills: { medicine: 4, social: 1 } },
  { id: 'cook', name: 'Tavern cook', desc: 'Fed a hundred drunks a night.', skills: { cooking: 4, social: 1 } },
  { id: 'farmer', name: 'Tenant farmer', desc: 'Worked someone else\'s land until the famine.', skills: { farming: 4 } },
  { id: 'smith', name: 'Blacksmith', desc: 'Hammered iron for knights and peasants alike.', skills: { crafting: 4, mining: 1 } },
  { id: 'merchant', name: 'Failed merchant', desc: 'Lost a fortune on a sunken ship.', skills: { social: 4 }, faith: -5 },
  { id: 'heretic', name: 'Exiled heretic', desc: 'Cast out for doubting the old gods.', skills: { social: 2, medicine: 1 }, faith: -20 },
  { id: 'hunter', name: 'Fur trapper', desc: 'Lived alone in the woods for a decade.', skills: { combat: 3, cooking: 1 } },
  { id: 'monk', name: 'Lapsed monk', desc: 'Left the monastery, but not the prayers.', skills: { farming: 2, social: 1 }, faith: 15 },
];

export function assignBackstory(rng, p, adult = true) {
  const c = rng.pick(CHILDHOODS);
  p.backstory = { childhood: c.id };
  applyStory(p, c);
  if (adult) {
    const a = rng.pick(ADULTHOODS);
    p.backstory.adulthood = a.id;
    applyStory(p, a);
  }
}

function applyStory(p, story) {
  for (const [k, v] of Object.entries(story.skills)) p.skills[k] = Math.min(20, (p.skills[k] ?? 0) + v);
  if (story.faith) p.faith = Math.max(0, Math.min(100, p.faith + story.faith));
}

export function backstoryOf(p) {
  if (!p.backstory) return null;
  return {
    childhood: CHILDHOODS.find((c) => c.id === p.backstory.childhood),
    adulthood: ADULTHOODS.find((a) => a.id === p.backstory.adulthood),
  };
}

// ------------------------------------------------------------------ commandments

export const COMMANDMENTS = [
  {
    id: 'honourDead', name: 'Honour the Dead', icon: '⚱',
    desc: 'Bury the fallen swiftly. Burials bring comfort and faith; bodies left to rot bring guilt.',
  },
  {
    id: 'noMeat', name: 'Abstain from Flesh', icon: '❧',
    desc: 'No hunting, no meat. Settlers who keep it grow in faith; eating meat brings guilt.',
  },
  {
    id: 'restDay', name: 'Keep the Day of Rest', icon: '☾',
    desc: 'Every seventh day no one works. A day of prayer and rest lifts spirits and faith.',
  },
  {
    id: 'mercy', name: 'Show Mercy', icon: '☮',
    desc: 'Wounded enemies are carried in and healed. Some will repent and join the colony.',
  },
  {
    id: 'devotion', name: 'Pray Each Day', icon: '✟',
    desc: 'Every settler prays at a shrine once a day. Faith and Favor flow, at the cost of labour.',
  },
  {
    id: 'peace', name: 'Live in Peace', icon: '❦',
    desc: 'No insults, no brawls. Settlers bite their tongues; those who lash out feel guilt.',
  },
];
export const COMMANDMENT_COST = 20;

export function hasCommandment(sim, id) {
  return sim.society?.commandment?.id === id;
}

export function isRestDay(sim) {
  return hasCommandment(sim, 'restDay') && sim.day % 7 === 6;
}

/** Issue (or revoke with id=null) the standing commandment. Returns null or an error string. */
export function issueCommandment(sim, id) {
  const soc = sim.society;
  if (soc.commandment?.id === id) return 'That commandment already stands.';
  const cost = sim.director.unlimited ? 0 : COMMANDMENT_COST;
  if (sim.director.favor < cost) return 'Not enough Favor';
  sim.director.favor -= cost;
  if (!id) {
    soc.commandment = null;
    sim.log('The Director\'s commandment is lifted.', 'divine');
    return null;
  }
  const c = COMMANDMENTS.find((x) => x.id === id);
  if (!c) return 'Unknown commandment';
  soc.commandment = { id, since: sim.tick };
  for (const p of sim.world.colonists()) {
    if (p.cultist) continue;
    p.faith = Math.min(100, p.faith + 3 * traitVal(p, 'faith', 1));
  }
  sim.log(`A voice in every settler's dreams: "${c.name}." The Director has given a commandment.`, 'divine');
  return null;
}

/** Record a broken commandment for one settler. */
export function breakCommandment(sim, p, what) {
  if (!sim.society?.commandment || p.cultist || p.faction !== 'colony') return;
  sim.society.brokenToday = true;
  addThought(sim, p, 'brokeCommandment');
  p.faith = Math.max(0, p.faith - 2);
  if (sim.tick - (sim.society.lastBreakLog ?? -1e9) > TICKS_PER_DAY / 2) {
    sim.society.lastBreakLog = sim.tick;
    sim.log(`${p.first} broke the commandment: ${what}.`, 'bad', p.id);
  }
}

// ------------------------------------------------------------------ society state

export function makeSociety() {
  return {
    leader: null,
    leaderSince: 0,
    commandment: null,
    brokenToday: false,
    gathering: null,
    nextWorship: 2 * TICKS_PER_DAY,
    lastFeastSeason: -1,
    cultFounded: 0,
    cultName: null,
  };
}

function leaderScore(sim, p, cols) {
  let op = 0;
  for (const o of cols) if (o !== p) op += opinion(o, p);
  return p.skills.social * 3 + op / Math.max(1, cols.length - 1) + p.faith * 0.1 + (p.prophet ? 15 : 0) - (p.cultist ? 30 : 0) + Math.min(10, p.age / 5);
}

export function electLeader(sim, reason = 'season') {
  const soc = sim.society;
  const cols = sim.world.colonists(false).filter((p) => !p.child);
  if (cols.length < 3) {
    soc.leader = null;
    return;
  }
  const ranked = cols.map((p) => ({ p, s: leaderScore(sim, p, cols) })).sort((a, b) => b.s - a.s);
  const winner = ranked[0].p;
  if (soc.leader === winner.id) return;
  const old = sim.world.getPawn(soc.leader);
  soc.leader = winner.id;
  soc.leaderSince = sim.tick;
  addThought(sim, winner, 'electedLeader');
  if (old && !old.dead && old.faction === 'colony') {
    addThought(sim, old, 'deposed');
    changeOpinion(old, winner, -15);
    sim.log(reason === 'challenge'
      ? `Discontent boils over: ${winner.first} has taken leadership from ${old.first}.`
      : `${winner.first} has been chosen to lead the colony in ${old.first}'s place.`, 'info', winner.id);
  } else {
    sim.log(`${winner.first} has been chosen to lead ${sim.colonyName}.`, 'good', winner.id);
  }
}

export function leaderOf(sim) {
  const l = sim.world.getPawn(sim.society?.leader);
  return l && !l.dead && l.faction === 'colony' ? l : null;
}

// ------------------------------------------------------------------ gatherings (worship & feasts)

function canAttend(p, g) {
  if (p.dead || p.downed || p.mental || p.carriedBy || p.faction !== 'colony') return false;
  if ((g.type === 'worship' || g.type === 'holyday') && (p.cultist || p.faith < 12)) return false;
  return !g.attended.includes(p.id);
}

/** Begin a gathering: worship, a feast, a festival or a holy day (`opts.name`, `opts.hours`). */
export function startGathering(sim, type, site, organizer, opts = {}) {
  const soc = sim.society;
  soc.gathering = { type, site: site.id, organizer: organizer?.id ?? null, start: sim.tick, until: sim.tick + (opts.hours ?? 3) * TICKS_PER_HOUR, attended: [], present: [], name: opts.name ?? null };
  if (type === 'festival') {
    sim.log(`${opts.name}! The settlers gather at the ${BUILDINGS[site.type].name.toLowerCase()} to feast, sing and dance.`, 'good', organizer?.id ?? null);
  } else if (type === 'holyday') {
    sim.log(`A holy day: ${opts.name}. The faithful gather at the ${BUILDINGS[site.type].name.toLowerCase()} to remember.`, 'divine', organizer?.id ?? null);
  } else if (type === 'worship') {
    sim.log(`${organizer.first} calls the faithful to worship at the ${BUILDINGS[site.type].name.toLowerCase()}.`, 'divine', organizer.id);
  } else {
    sim.log(`The settlers lay out a feast around the fire${organizer ? `, organised by ${organizer.first}` : ''}.`, 'good', organizer?.id ?? null);
  }
}

function endGathering(sim) {
  const soc = sim.society;
  const g = soc.gathering;
  soc.gathering = null;
  const n = g.present.length;
  if (g.type === 'worship' || g.type === 'holyday') {
    const site = sim.world.buildings.get(g.site);
    const mult = site ? (BUILDINGS[site.type].worshipMult ?? 1) * (site.myth ? (sim.lore?.myths.find((m) => m.id === site.myth)?.kind === 'triumph' ? 1.3 : 1.15) : 1) : 1;
    const surge = Math.round((n * 3 + (hasCommandment(sim, 'devotion') ? n : 0)) * mult * (g.type === 'holyday' ? 1.5 : 1));
    sim.director.favor = Math.min(sim.director.maxFavor, sim.director.favor + surge);
    sim.log(n ? `The ${g.type === 'holyday' ? 'holy day' : 'worship'} ends. ${n} settler${n > 1 ? 's' : ''} prayed together; your Favor swells (+${surge}).` : 'No one came to worship.', n ? 'divine' : 'info');
  } else if (g.type === 'festival') {
    sim.lore.festivals = (sim.lore.festivals ?? 0) + (n ? 1 : 0);
    sim.log(n ? `${g.name} is over. ${n} settlers made merry until the fires burned low.` : `${g.name} passed with no one to keep it.`, 'good');
  } else {
    sim.log(n ? `The feast winds down. ${n} settlers ate, sang and danced.` : 'The feast was a lonely affair.', 'good');
  }
}

/** A job that takes a settler to the gathering and keeps them there. */
export function jobAttend(sim, p) {
  const soc = sim.society;
  const g = soc.gathering;
  if (!g || !canAttend(p, g)) return null;
  const { world } = sim;
  const site = world.buildings.get(g.site);
  if (!site) return null;
  g.attended.push(p.id);
  const r = findPath(world, world.idx(p.x, p.y), {
    match: (i) => {
      const x = world.tx(i), y = world.ty(i);
      return cheb(x, y, site.x + (site.w >> 1), site.y + (site.h >> 1)) <= 2 + (site.w >> 1) && world.buildingAt[i] !== site.id && sim.rng.chance(0.35);
    },
    maxNodes: 6000,
  });
  const tile = r ? r.end : world.entrance(site);
  const pious = g.type === 'worship' || g.type === 'holyday';
  const label = { worship: 'Worshipping the Director', holyday: `Keeping ${g.name ?? 'a holy day'}`, festival: `Celebrating ${g.name ?? 'a festival'}` }[g.type] ?? 'Feasting';
  return makeJob('gather', label, [
    { k: 'goto', tile, adj: !r },
    {
      k: 'work',
      onTick: () => {
        const cur = soc.gathering;
        if (!cur || cur !== g) return DONE;
        if (!g.present.includes(p.id)) {
          g.present.push(p.id);
          if ((g.type === 'feast' || g.type === 'festival') && sim.world.inventory.meal > 0) {
            sim.world.inventory.meal--;
            p.needs.food = Math.min(1, p.needs.food + 0.9);
          }
        }
        p.needs.joy = Math.min(1, p.needs.joy + (g.type === 'festival' ? 0.005 : 0.003));
        if (g.type === 'festival' && !p.cultist) p.faith = Math.min(100, p.faith + 0.003 * traitVal(p, 'faith', 1));
        if (pious) {
          p.faith = Math.min(100, p.faith + (g.type === 'holyday' ? 0.018 : 0.012) * traitVal(p, 'faith', 1));
          p.fear = Math.max(0, p.fear - 0.01);
        }
        return RUNNING;
      },
      done: () => {
        addThought(sim, p, { worship: 'worship', holyday: 'holyday', festival: 'festival' }[g.type] ?? 'feast');
        if (g.type === 'feast' || g.type === 'festival') {
          // feasts bring people together
          for (const id of g.present) {
            const o = sim.world.getPawn(id);
            if (o && o !== p) changeOpinion(p, o, g.type === 'festival' ? 3 : 2);
          }
        }
      },
    },
  ]);
}

/** Whether a settler should drop everything for the current gathering. */
export function gatheringCalls(sim, p) {
  const g = sim.society?.gathering;
  return !!g && canAttend(p, g);
}

// ------------------------------------------------------------------ the Adversary cult

const CULT_NAMES = ['the Hollow Choir', 'the Children of the Void', 'the Ash Covenant', 'the Silent Refusal', 'the Unbowed'];

function cultists(sim) {
  return sim.world.colonists().filter((p) => p.cultist && !p.dead);
}

function foundCult(sim, p) {
  const soc = sim.society;
  soc.cultName = sim.rng.pick(CULT_NAMES);
  // with a rival god in the land, the cult is its own
  if (sim.rival && !sim.rival.departed) soc.cultName = sim.rival.name;
  soc.cultFounded = sim.tick;
  p.cultist = true;
  sim.log(`${p.first}, terrified of the Director, has founded ${soc.cultName} — a cult of the Adversary.`, 'bad', p.id);
}

/** A cultist's act of sabotage against the Director's shrine. */
export function jobDesecrate(sim, p) {
  const { world } = sim;
  const shrine = nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].worship);
  if (!shrine) return null;
  return makeJob('desecrate', 'Desecrating the shrine', [
    { k: 'goto', tile: world.entrance(shrine), adj: true },
    {
      k: 'work', ticks: 140,
      onTick: () => {
        if (!world.buildings.has(shrine.id)) return FAIL;
        shrine.hp -= 0.12;
        if (shrine.hp <= 0) {
          sim.destroyBuilding(shrine, `torn down by ${p.first} of ${sim.society.cultName}`);
          return DONE;
        }
        return RUNNING;
      },
      done: () => {
        sim.society.desecrations = (sim.society.desecrations ?? 0) + 1;
        sim.log(`${p.first} has defiled the shrine in the name of the Adversary.`, 'bad', p.id);
        for (const o of world.colonists()) {
          if (o !== p && !o.cultist && o.faith > 40) changeOpinion(o, p, -20);
        }
      },
    },
  ]);
}

export function wantsToDesecrate(sim, p) {
  return p.cultist && !p.child && (p.lastDesecration ?? -1e9) < sim.tick - 2 * TICKS_PER_DAY && sim.rng.chance(0.15);
}

function dailyCult(sim) {
  const { world, rng } = sim;
  const soc = sim.society;
  const cols = world.colonists(false).filter((p) => !p.child);
  let members = cultists(sim);
  // leaving: faith restored
  for (const c of members) {
    if (c.faith > 50) {
      c.cultist = false;
      sim.log(`${c.first} has renounced ${soc.cultName} and returned to the faith.`, 'good', c.id);
    }
  }
  members = cultists(sim);
  if (!members.length) {
    if (soc.cultName && soc.cultFounded) {
      sim.log(`${soc.cultName} has withered away.`, 'good');
      soc.cultName = null;
    }
    // founding
    const candidates = cols.filter((p) => !p.cultist && p.fear > 55 && p.faith < 30 && !hasTrait(p, 'devout'));
    if (candidates.length && rng.chance(0.25)) foundCult(sim, rng.pick(candidates));
    return;
  }
  // recruiting
  for (const c of members) {
    if (c.downed) continue;
    for (const o of cols) {
      if (o.cultist || o === c || hasTrait(o, 'devout') || o.prophet) continue;
      const pull = (o.fear > 35 ? 0.15 : 0) + (o.faith < 25 ? 0.1 : 0) + (opinion(o, c) > 20 ? 0.1 : 0);
      if (pull > 0 && rng.chance(pull * 0.6)) {
        o.cultist = true;
        sim.log(`${c.first} has drawn ${o.first} into ${soc.cultName}.`, 'bad', o.id);
        break;
      }
    }
  }
}

// ------------------------------------------------------------------ mercy: recruiting repentant raiders

export function tryRepent(sim, p) {
  if ((p.faction !== 'raiders' && p.faction !== 'prisoner') || !hasCommandment(sim, 'mercy') || !p.inBed) return false;
  const chance = 0.55 + (sim.society.leader ? 0.1 : 0);
  if (!sim.rng.chance(chance)) return false;
  p.faction = 'colony';
  p.raidId = null;
  p.prisoner = null;
  p.retreating = false;
  p.last = sim.rng.pick(LAST);
  p.name = `${p.first} ${p.last}`;
  p.faith = 35;
  p.fear = 0;
  addThought(sim, p, 'newHome');
  sim.log(`Healed by the people they came to rob, ${p.first} has repented and joined ${sim.colonyName}.`, 'good', p.id);
  return true;
}

// ------------------------------------------------------------------ ticks

export function hourlySociety(sim) {
  const { world, rng } = sim;
  const soc = sim.society;
  // gatherings
  if (soc.gathering && sim.tick >= soc.gathering.until) endGathering(sim);
  const hour = sim.hour;
  if (!soc.gathering && hour >= 10 && hour <= 17 && !sim.raids.some((r) => !r.over)) {
    const cols = world.colonists(false);
    const shrine = bestTemple(sim)?.b;
    // worship: every few days, more often under Devotion
    if (shrine && cols.length >= 3 && sim.tick >= soc.nextWorship) {
      const faithful = cols.filter((p) => !p.cultist && !p.child && p.faith > 35).sort((a, b) => (b.prophet ? 100 : 0) + b.faith - ((a.prophet ? 100 : 0) + a.faith));
      if (faithful.length) startGathering(sim, 'worship', shrine, faithful[0]);
      soc.nextWorship = sim.tick + (hasCommandment(sim, 'devotion') ? 2 : 3.5) * TICKS_PER_DAY;
    } else if (!soc.gathering && soc.lastFeastSeason !== sim.season + sim.year * 4 && sim.dayOfSeason >= 1 && cols.length >= 3) {
      // a feast once per season if the stores can bear it
      const fire = world.buildingsOf('campfire')[0];
      if (fire && world.inventory.meal >= cols.length && sim.colony.foodDays > 6 && rng.chance(0.25)) {
        soc.lastFeastSeason = sim.season + sim.year * 4;
        startGathering(sim, 'feast', fire, leaderOf(sim));
      }
    }
  }
  // the devout gain from a kept day of rest
  if (isRestDay(sim) && hour === 12) {
    for (const p of world.colonists()) {
      if (!p.cultist) p.faith = Math.min(100, p.faith + 0.8 * traitVal(p, 'faith', 1));
      p.needs.joy = Math.min(1, p.needs.joy + 0.15);
    }
    if (sim.tick - (soc.lastRestLog ?? -1e9) > TICKS_PER_DAY) {
      soc.lastRestLog = sim.tick;
      sim.log('A day of rest: no tools are lifted in the colony.', 'divine');
    }
  }
  // cultists drain the Director
  const c = cultists(sim).length;
  if (c) sim.director.favor = Math.max(0, sim.director.favor - 0.15 * c);
}

export function dailySociety(sim) {
  const { world } = sim;
  const soc = sim.society;
  // leadership
  const leader = leaderOf(sim);
  if (!leader || sim.dayOfSeason === 0) electLeader(sim);
  else {
    const cols = world.colonists(false);
    const avg = cols.reduce((s, p) => s + p.mood, 0) / Math.max(1, cols.length);
    if (avg < 30 && sim.rng.chance(0.25)) electLeader(sim, 'challenge');
  }
  // commandments
  const cmd = soc.commandment;
  if (cmd) {
    if (cmd.id === 'honourDead') {
      const rotting = world.corpses.some((k) => k.faction === 'colony' && !k.buried && sim.tick - k.tick > TICKS_PER_DAY / 2);
      if (rotting) {
        for (const p of world.colonists()) addThought(sim, p, 'brokeCommandment');
        soc.brokenToday = true;
        sim.log('The dead lie unburied, against the commandment. The settlers feel the Director\'s gaze.', 'bad');
      }
    }
    if (!soc.brokenToday && sim.tick - cmd.since > TICKS_PER_DAY / 2) {
      for (const p of world.colonists()) {
        if (p.cultist) continue;
        p.faith = Math.min(100, p.faith + 0.7 * traitVal(p, 'faith', 1));
        addThought(sim, p, 'keptCommandment');
      }
    }
  }
  soc.brokenToday = false;
  dailyCult(sim);
}

/** Situational mood effects from society. */
export function societyMood(sim, p, add) {
  const soc = sim.society;
  const leader = leaderOf(sim);
  if (leader && leader !== p) {
    const op = opinion(p, leader);
    if (op > 25) add(`Led by ${leader.first}`, 4);
    else if (op < -25) add(`Resents ${leader.first}'s leadership`, -5);
  } else if (leader === p) add('Leads the colony', 6);
  if (p.cultist) add(`Serves ${soc.cultName ?? 'the Adversary'}`, 5);
  else if (soc.cultName && p.faith > 50) add('Heresy among us', -4);
  if (isRestDay(sim)) add('Day of rest', 6);
}

