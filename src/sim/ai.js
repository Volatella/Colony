// Decision making: what each colonist, animal, raider and visitor does next.
import { BUILDINGS, MENTAL_BREAKS, SPECIES, TICKS_PER_HOUR, T } from './defs.js';
import { findPath } from './path.js';
import { hasTrait } from './pawn.js';
import {
  makeJob, hereOf, cheb, nearestBuilding, nearestStorage, randomNearbyTile, RUNNING, DONE, FAIL,
  jobEat, jobSleep, jobChop, jobMine, jobSow, jobHarvest, jobForage, jobHaul, jobConstruct, jobCook, jobCraft,
  jobEquip, jobBake, jobResearch, jobFish, jobHunt, jobTend, jobRescue, jobBury, jobPray, jobRelax, jobWander, jobFirefight, jobFight, jobFlee, jobFeed, jobComfort,
} from './jobs.js';
import { an } from './text.js';
import { carryOffCaptive, wardenTalk, prisoners } from './factions.js';
import { jobExplore } from './wilds.js';
import { jobTame, jobProduce, jobWeave, jobIrrigate, tameAnimalJob } from './husbandry.js';
import { jobBuildBoat } from './seas.js';
import { tornadoNear, ratsFeed } from './catastrophes.js';
import { gatheringCalls, jobAttend, isRestDay, hasCommandment, wantsToDesecrate, jobDesecrate } from './society.js';
import { siegeJob } from './walls.js';
import { jobPave } from './roads.js';
import { stormHaste } from './fronts.js';

export function isHostileTo(a, b) {
  if (a.dead || b.dead || a.id === b.id) return false;
  if (a.faction === 'gone' || b.faction === 'gone') return false;
  if (a.mental?.type === 'berserk' || b.mental?.type === 'berserk') return true;
  if (a.faction === 'raiders') return b.faction === 'colony' || b.faction === 'traders' || b.faction === 'allies' || b.faction === 'nomads';
  if (b.faction === 'raiders') return a.faction === 'colony' || a.faction === 'traders' || a.faction === 'allies' || a.faction === 'nomads';
  // vermin in the stores are everyone's enemy
  if (a.kind === 'animal' && SPECIES[a.species].pest) return b.kind === 'human' && b.faction === 'colony' && !b.child;
  if (b.kind === 'animal' && SPECIES[b.species].pest) return a.kind === 'human' && a.faction === 'colony' && !a.child;
  if (a.kind === 'animal' && a.manhunter) return b.kind === 'human';
  if (b.kind === 'animal' && b.manhunter) return a.kind === 'human';
  return false;
}

export function nearestThreat(sim, p, r) {
  let best = null, bd = r + 1;
  for (const o of sim.world.pawns) {
    if (o.dead || o.downed || o.left) continue;
    const hostile = isHostileTo(p, o) || (o.kind === 'animal' && o.alarmedBy === p.id && SPECIES[o.species].retaliates);
    if (!hostile) continue;
    if (o.faction === 'raiders' && o.retreating && sim.world.getPawn(o.kidnapping)?.carriedBy !== o.id) continue;
    const d = cheb(p.x, p.y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function isNight(sim, p) {
  const h = sim.hour;
  if (hasTrait(p, 'nightowl')) return h >= 10 && h < 17;
  return h >= 22 || h < 6;
}

// ------------------------------------------------------------------ colonists

const WORK = [
  { key: 'firefight', pri: 20, skill: 'construction', when: (s) => s.colony.fireNear, fn: jobFirefight },
  { key: 'rescue', pri: 18, skill: 'medicine', when: (s) => s.colony.downed > 0, fn: jobRescue },
  { key: 'feed', pri: 17, skill: null, when: (s) => s.colony.needsFeeding > 0, fn: jobFeed },
  { key: 'tend', pri: 16, skill: 'medicine', when: (s) => s.colony.needsTending > 0, fn: jobTend },
  { key: 'harvest', pri: 12, skill: 'farming', when: (s) => s.colony.ripe > 0, fn: jobHarvest },
  { key: 'build', pri: 11, skill: 'construction', when: (s) => s.colony.sites > 0, fn: jobConstruct },
  { key: 'bury', pri: 10, skill: 'construction', when: (s) => s.colony.corpses > 0, fn: jobBury, honour: true },
  { key: 'cook', pri: 9, skill: 'cooking', when: (s) => s.colony.wantMeals, fn: jobCook },
  { key: 'bake', pri: 9, skill: 'cooking', when: (s) => s.colony.wantBread, fn: jobBake },
  // the harbour's work: building boats at the dock, then fishing from them (or from the shore)
  { key: 'fish', pri: 6, skill: 'farming', when: (s, p) => (s.colony.wantFish || s.colony.wantBoat) && !p.child, fn: (s, p) => (s.colony.wantBoat && jobBuildBoat(s, p)) || (s.colony.wantFish ? jobFish(s, p) : null) },
  { key: 'research', pri: 6, skill: 'social', when: (s, p) => s.colony.research && !p.child, fn: jobResearch },
  { key: 'hunt', pri: 8, skill: 'combat', when: (s, p) => s.colony.wantHunt && !p.child && p.skills.combat >= 2 && !hasCommandment(s, 'noMeat'), fn: jobHunt },
  { key: 'sow', pri: 8, skill: 'farming', when: (s) => s.colony.unsown > 0 && s.env.growing, fn: jobSow },
  { key: 'chop', pri: 7, skill: 'construction', when: (s) => s.colony.wantWood || s.world.marks.size > 0, fn: jobChop },
  { key: 'mine', pri: 6, skill: 'mining', when: (s) => s.colony.wantStone || s.colony.wantIron, fn: (s, p) => jobMine(s, p, s.colony.wantIron && !s.colony.wantStone) },
  { key: 'craft', pri: 6, skill: 'crafting', when: (s) => !!s.colony.craftWant, fn: jobCraft },
  { key: 'equip', pri: 6, skill: null, when: (s, p) => (!p.gear.tool && s.world.inventory.tools > 0) || (!p.gear.weapon && s.world.inventory.weapons > 0) || (!p.gear.bow && s.world.inventory.bows > 0 && p.skills.combat >= 3) || (!p.gear.coat && s.world.inventory.parkas > 0) || (!p.gear.clothes && s.world.inventory.tunics > 0), fn: jobEquip },
  { key: 'warden', pri: 7, skill: 'social', when: (s, p) => s.colony.prisoners > 0 && !p.child, fn: jobWarden },
  { key: 'produce', pri: 8, skill: 'farming', when: (s, p) => s.colony.wantProduce && !p.child, fn: jobProduce },
  { key: 'tame', pri: 6, skill: 'farming', when: (s, p) => s.colony.wantTame && !p.child, fn: jobTame },
  { key: 'weave', pri: 6, skill: 'crafting', when: (s, p) => s.colony.wantCloth && !p.child, fn: jobWeave },
  { key: 'irrigate', pri: 5, skill: 'farming', when: (s, p) => s.colony.wantIrrigate && !p.child, fn: jobIrrigate },
  { key: 'forage', pri: 5, skill: 'farming', when: (s) => s.colony.wantFood, fn: jobForage },
  { key: 'explore', pri: 9, skill: 'social', when: (s, p) => s.colony.exploreRuins && !p.child && p.hp > 70, fn: jobExplore },
  { key: 'haul', pri: 4, skill: null, when: (s) => s.world.items.size > 0, fn: jobHaul },
];

function workOrder(sim, p) {
  return WORK.map((w) => ({
    w,
    score: w.pri + (w.skill ? (p.skills[w.skill] ?? 0) * 0.25 : 0) + sim.rng.next() * 3 + (w.honour && hasCommandment(sim, 'honourDead') ? 8 : 0) +
      ((w.key === 'harvest' || w.key === 'haul') && stormHaste(sim) ? 6 : 0),
  })).sort((a, b) => b.score - a.score);
}

export function chooseColonistJob(sim, p) {
  const { world } = sim;
  if (p.downed || p.carriedBy) return null;
  if (p.mental) return mentalJob(sim, p);

  const threat = nearestThreat(sim, p, 9);
  if (threat) {
    const coward = hasTrait(p, 'coward');
    const allies = sim.world.pawnsNear(p.x, p.y, 8, (o) => o !== p && o.faction === 'colony' && o.kind === 'human' && !o.downed && !o.child).length;
    // a legend is only faced with friends at your side or a bow in hand
    const legend = threat.kind === 'animal' && SPECIES[threat.species].mythic;
    const fighter = !p.child && !coward && p.hp > 45 &&
      (legend ? allies >= 3 || (p.gear.bow && cheb(p.x, p.y, threat.x, threat.y) > 2) :
        hasTrait(p, 'brave') || p.skills.combat >= 4 || p.gear.weapon || allies >= 2 || cheb(p.x, p.y, threat.x, threat.y) <= 1);
    if (fighter) return jobFight(sim, p, threat);
    const flee = jobFlee(sim, p, threat);
    if (flee) return flee;
  }
  const twister = tornadoNear(sim, p, 6);
  if (twister) {
    const flee = jobFlee(sim, p, twister);
    if (flee) return flee;
  }

  if (p.needs.rest < 0.05 && p.needs.food > 0.1) return jobSleep(sim, p);
  if (p.needs.food < 0.3) {
    const j = jobEat(sim, p);
    if (j) return j;
  }
  // in the cold, a parka waiting in the stores is worth fetching at once
  if (!p.gear.coat && world.inventory.parkas > 0 && (sim.env.temperature < 8 || sim.season === 3)) {
    const j = jobEquip(sim, p);
    if (j) return j;
  }
  if (p.needs.warmth < 0.4) {
    const j = jobComfort(sim, p);
    if (j) return j;
  }
  if (p.needs.rest < 0.12 || (isNight(sim, p) && p.needs.rest < 0.8) || (p.hp < 45 && p.needs.rest < 0.9)) {
    return jobSleep(sim, p);
  }
  if (p.needs.food < 0.5 && (world.inventory.meal > 0 || world.inventory.bread > 0)) {
    const j = jobEat(sim, p);
    if (j) return j;
  }
  if (gatheringCalls(sim, p)) {
    const j = jobAttend(sim, p);
    if (j) return j;
  }
  if (p.child) {
    if (p.needs.joy < 0.8 || sim.rng.chance(0.6)) return jobRelax(sim, p) ?? jobWander(sim, p, 6);
    return jobHaul(sim, p) ?? jobWander(sim, p, 6);
  }
  // recreation when miserable
  if (p.needs.joy < 0.25) {
    const j = (p.faith > 40 && jobPray(sim, p)) || jobRelax(sim, p);
    if (j) return j;
  }
  if (wantsToDesecrate(sim, p)) {
    const j = jobDesecrate(sim, p);
    if (j) {
      p.lastDesecration = sim.tick;
      return j;
    }
  }
  if (hasCommandment(sim, 'devotion') && !p.cultist && (p.lastPrayed ?? -1e9) < sim.tick - 20 * TICKS_PER_HOUR) {
    const j = jobPray(sim, p);
    if (j) return j;
  }
  const restDay = isRestDay(sim) && !p.cultist;
  const lazy = (hasTrait(p, 'lazy') && sim.rng.chance(0.25)) || (restDay && !sim.colony.fireNear && !sim.colony.downed && !sim.colony.needsFeeding);
  if (!lazy) {
    for (const { w } of workOrder(sim, p)) {
      if (!w.when(sim, p)) continue;
      const j = w.fn(sim, p);
      if (j) {
        j.workType = w.key;
        return j;
      }
    }
  }
  if (p.needs.joy < 0.7 || sim.rng.chance(0.3)) {
    const j = (p.faith > 55 && sim.rng.chance(0.5) && jobPray(sim, p)) || jobRelax(sim, p);
    if (j) return j;
  }
  // with nothing else to do, lay stones on the busiest path
  if (sim.roads?.pave.length) {
    const j = jobPave(sim, p, { makeJob, DONE });
    if (j) return j;
  }
  return jobWander(sim, p, 6, 'Idling');
}

// ------------------------------------------------------------------ mental breaks

function mentalJob(sim, p) {
  const { world, rng } = sim;
  const m = p.mental;
  switch (m.type) {
    case 'daze':
      return jobWander(sim, p, 12, 'Wandering in a daze');
    case 'binge':
      return jobEat(sim, p) ?? jobWander(sim, p, 6, 'Looking for food');
    case 'hide': {
      const hut = nearestBuilding(world, p, (b) => b.built && b.type === 'hut');
      if (hut) return makeJob('hide', 'Hiding in despair', [{ k: 'goto', tile: world.entrance(hut) }, { k: 'work', ticks: 300 }]);
      return makeJob('hide', 'Curled up in despair', [{ k: 'work', ticks: 300 }]);
    }
    case 'tantrum': {
      const targets = [...world.buildings.values()].filter((b) => b.built && b.type !== 'grave');
      if (!targets.length) return jobWander(sim, p, 8, 'Throwing a tantrum');
      const b = rng.pick(targets);
      return makeJob('tantrum', `Smashing the ${BUILDINGS[b.type].name.toLowerCase()}`, [
        { k: 'goto', tile: world.entrance(b), adj: true },
        {
          k: 'work', ticks: 160,
          onTick: () => {
            if (!world.buildings.has(b.id)) return FAIL;
            b.hp -= 0.06;
            if (b.hp <= 0) {
              sim.destroyBuilding(b, `smashed apart by ${p.first}`);
              return DONE;
            }
            return RUNNING;
          },
        },
      ]);
    }
    case 'firestarting': {
      const tile = randomNearbyTile(sim, world.center.x, world.center.y, 10);
      if (tile == null) return jobWander(sim, p, 8);
      return makeJob('arson', 'Starting fires', [
        { k: 'goto', tile },
        {
          k: 'work', ticks: 40,
          done: () => {
            sim.ignite(tile, 0.6);
          },
        },
      ]);
    }
    case 'berserk': {
      const victims = world.colonists(false).filter((o) => o.id !== p.id);
      if (!victims.length) return jobWander(sim, p, 8, 'Raging');
      victims.sort((a, b) => cheb(p.x, p.y, a.x, a.y) - cheb(p.x, p.y, b.x, b.y));
      return makeJob('berserk', `Attacking ${victims[0].first} in a rage`, [{ k: 'attack', target: victims[0].id, range: 1, timeout: 400 }], { combat: true });
    }
    case 'desertion':
      return leaveMapJob(sim, p, 'Deserting the colony');
    default:
      return jobWander(sim, p, 6);
  }
}

export function startMentalBreak(sim, p, severity) {
  const options = Object.entries(MENTAL_BREAKS).filter(([k, d]) => d.severity === severity && (k !== 'firestarting' || hasTrait(p, 'pyromaniac') || severity >= 2));
  if (!options.length) return;
  const [type, def] = sim.rng.pick(options);
  p.mental = { type, until: sim.tick + sim.rng.int(def.hours[0], def.hours[1]) * TICKS_PER_HOUR };
  if (p.job) sim.endJob(p, 'mental');
  p.asleep = false;
  sim.log(`${p.first} has snapped: ${def.name.toLowerCase()}.`, 'bad', p.id);
}

// ------------------------------------------------------------------ leaving / edges

export function leaveMapJob(sim, p, label = 'Leaving') {
  const { world } = sim;
  const r = findPath(world, hereOf(world, p), {
    match: (i) => {
      const x = world.tx(i), y = world.ty(i);
      return x === 0 || y === 0 || x === world.w - 1 || y === world.h - 1;
    },
    maxNodes: 20000,
    mover: p,
  });
  const go = () => {
    carryOffCaptive(sim, p);
    p.left = true;
  };
  if (!r) return makeJob('leave', label, [{ k: 'act', fn: go }]);
  return makeJob('leave', label, [
    { k: 'goto', tile: r.end },
    { k: 'act', fn: go },
  ], { combat: true, onEnd: (s, _p, reason) => {
    if (reason !== 'done') for (const o of s.world.pawns) if (o.carriedBy === p.id) o.carriedBy = null;
  } });
}

// ------------------------------------------------------------------ animals

/** Rats make for the nearest store and gnaw at the food inside, fighting only when cornered. */
function ratJob(sim, a) {
  const { world, rng } = sim;
  if (a.hp < a.maxHp && a.lastHitBy) {
    const foe = world.getPawn(a.lastHitBy);
    if (foe && !foe.dead && cheb(a.x, a.y, foe.x, foe.y) <= 1) return makeJob('fight', 'Biting', [{ k: 'attack', target: foe.id, range: 1, timeout: 120 }], { combat: true });
  }
  const stores = [...world.buildings.values()].filter((b) => b.built && BUILDINGS[b.type].storage);
  if (!stores.length) return null;
  const b = stores.reduce((best, o) => (cheb(a.x, a.y, o.x, o.y) < cheb(a.x, a.y, best.x, best.y) ? o : best));
  const tile = world.idx(b.x + rng.int(0, BUILDINGS[b.type].w - 1), b.y + rng.int(0, BUILDINGS[b.type].h - 1));
  return makeJob('gnaw', 'Gnawing at the stores', [
    { k: 'goto', tile, maxNodes: 4000 },
    { k: 'work', ticks: 90, done: () => ratsFeed(sim, a) },
  ]);
}

export function chooseAnimalJob(sim, a) {
  const { world, rng } = sim;
  if (a.downed) return null;
  const sp = SPECIES[a.species];
  if (a.tamed) return tameAnimalJob(sim, a);
  if (a.leaving) return leaveMapJob(sim, a, 'Leaving');
  if (sp.pest) {
    const j = ratJob(sim, a);
    if (j) return j;
  }
  // badly hurt animals run for it
  if (a.hp < a.maxHp * 0.4) {
    const foe = a.lastHitBy ? world.getPawn(a.lastHitBy) : null;
    if (foe && !foe.dead && cheb(a.x, a.y, foe.x, foe.y) < 10) {
      a.manhunter = false;
      const j = fleeJob(sim, a, foe, 'Fleeing, wounded');
      if (j) return j;
    }
  }
  // flee from humans / predators
  if (sp.timid && !(a.calmUntil > sim.tick)) {
    const scare = world.pawnsNear(a.x, a.y, a.alarmUntil > sim.tick ? 8 : 4, (o) => o.kind === 'human' || o.species === 'wolf');
    if (scare.length) return fleeJob(sim, a, scare[0], 'Fleeing');
  }
  if (sp.retaliates && a.alarmUntil > sim.tick) {
    const foe = world.getPawn(a.alarmedBy);
    if (foe && !foe.dead) return makeJob('fight', 'Charging', [{ k: 'attack', target: foe.id, range: 1, timeout: 400 }], { combat: true });
  }
  if (a.manhunter) {
    const prey = nearestOf(sim, a, (o) => o.kind === 'human' && (o.faction === 'colony' || o.faction === 'traders') && !(a.unreachable?.[o.id] > sim.tick), 60);
    // behind a wall, prey is given up for a while: the beast paces outside
    if (prey) return makeJob('hunt', 'Stalking prey', [{ k: 'attack', target: prey.id, range: 1, timeout: 500 }], { combat: true, onEnd: (s, _a, reason) => {
      if (reason === 'failed' && s.world.wallCount) a.unreachable = { ...(a.unreachable || {}), [prey.id]: s.tick + 600 };
    } });
  }
  if (sp.predator && a.needs.food < 0.45) {
    // eat meat lying around
    for (const [i, st] of world.items) {
      if (st.type === 'meat' && cheb(a.x, a.y, world.tx(i), world.ty(i)) < 20 && !(a.unreachable?.['m' + i] > sim.tick)) {
        return makeJob('eat', 'Eating', [
          { k: 'goto', tile: i, maxNodes: 2000 },
          {
            k: 'work', ticks: 60,
            done: () => {
              const got = world.takeItem(i, 3);
              if (got && got.type === 'meat') a.needs.food = Math.min(1, a.needs.food + got.qty * 0.25);
            },
          },
        ], { onEnd: (s2, _a, reason) => {
          if (reason === 'failed') a.unreachable = { ...(a.unreachable || {}), ['m' + i]: s2.tick + 3000 };
        } });
      }
    }
    // wild predators hunt game; they only turn on people when they become manhunters
    const prey = nearestOf(sim, a, (o) => o.kind === 'animal' && o.species !== 'wolf' && !o.leaving && !SPECIES[o.species].mythic && !SPECIES[o.species].pest && !(a.unreachable?.[o.id] > sim.tick), 35);
    if (prey) {
      return makeJob('hunt', 'Hunting', [{ k: 'attack', target: prey.id, range: 1, timeout: 500, finish: true }], {
        combat: true,
        onEnd: (s, _a, reason) => {
          if (reason === 'failed') a.unreachable = { ...(a.unreachable || {}), [prey.id]: s.tick + 2000 };
          if (prey.dead) a.needs.food = Math.min(1, a.needs.food + 0.5);
        },
      });
    }
  }
  // graze / wander around home; a home that could not be reached lately (across a river) is
  // given up for a while, and the creature roams where it stands
  const cut = a.cutOff > sim.tick;
  let home = cut || !a.home ? { x: a.x, y: a.y } : a.home;
  // a far-off home (wolves trailing a herd) is approached in short hops, keeping paths cheap
  const far = cheb(a.x, a.y, home.x, home.y);
  if (far > 12) {
    const k = 10 / far;
    home = { x: Math.round(a.x + (home.x - a.x) * k), y: Math.round(a.y + (home.y - a.y) * k) };
  }
  const tile = randomNearbyTile(sim, home.x + rng.int(-3, 3), home.y + rng.int(-3, 3), 7);
  if (tile == null) return makeJob('idle', 'Resting', [{ k: 'work', ticks: 60 }]);
  return makeJob('graze', sp.predator ? 'Prowling' : 'Grazing', [
    { k: 'goto', tile, maxNodes: cut ? 600 : 1500 },
    {
      k: 'work', ticks: rng.int(60, 240),
      onTick: () => {
        if (!sp.predator && (world.terrain[hereOf(world, a)] === T.GRASS || world.terrain[hereOf(world, a)] === T.SOIL)) a.needs.food = Math.min(1, a.needs.food + 0.002);
        return RUNNING;
      },
    },
  ], { onEnd: (s2, _a, reason) => {
    if (reason === 'failed' && !cut) a.cutOff = s2.tick + 2400;
  } });
}

function nearestOf(sim, a, pred, r) {
  let best = null, bd = r;
  for (const o of sim.world.pawns) {
    if (o.dead || o.left || o.id === a.id || !pred(o)) continue;
    const d = cheb(a.x, a.y, o.x, o.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function fleeJob(sim, a, from, label) {
  const { world, rng } = sim;
  const dx = a.x - from.x, dy = a.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  for (let k = 0; k < 8; k++) {
    const x = Math.round(a.x + (dx / len) * 10 + rng.int(-3, 3));
    const y = Math.round(a.y + (dy / len) * 10 + rng.int(-3, 3));
    if (!world.inBounds(x, y)) continue;
    const i = world.idx(x, y);
    if (world.passable(i)) {
      a.home = { x, y };
      return makeJob('flee', label, [{ k: 'goto', tile: i, maxNodes: 1500 }], { combat: true });
    }
  }
  return null;
}

// ------------------------------------------------------------------ raiders

export function chooseRaiderJob(sim, r) {
  const { world } = sim;
  if (r.downed) return null;
  if (r.retreating || (r.carry && r.carry.stolen)) {
    // a retreating raider may drag off a fallen settler
    const carrying = world.pawns.some((o) => o.carriedBy === r.id);
    const captive = !carrying && !r.carry && r.hp > r.maxHp * 0.4 && sim.rng.chance(0.25) &&
      nearestOf(sim, r, (o) => o.faction === 'colony' && o.kind === 'human' && o.downed && !o.carriedBy && !o.inBed && !world.isReserved('kidnap:' + o.id, r.id), 14);
    if (captive) {
      world.reserve('kidnap:' + captive.id, r.id);
      sim.log(`${r.first} is dragging ${captive.first} away!`, 'bad', captive.id);
      return makeJob('kidnap', `Carrying off ${captive.first}`, [
        { k: 'gotoPawn', target: captive.id, range: 1 },
        {
          k: 'act',
          fn: () => {
            if (captive.dead || !captive.downed || captive.carriedBy) return false;
            captive.carriedBy = r.id;
            r.kidnapping = captive.id;
            r.retreating = true;
          },
        },
      ], { combat: true });
    }
    return leaveMapJob(sim, r, r.carry ? 'Escaping with loot' : carrying ? 'Escaping with a captive' : 'Retreating');
  }
  // a wall in the way: hack at it
  const siege = world.wallCount ? siegeJob(sim, r, { makeJob, findPath, hereOf, RUNNING, DONE, FAIL }) : null;
  if (siege) return siege;
  const victim = nearestOf(sim, r, (o) => o.kind === 'human' && (o.faction === 'colony' || o.faction === 'traders' || o.faction === 'allies') && !o.downed, 30);
  if (victim) return makeJob('fight', `Attacking ${victim.first}`, [{ k: 'attack', target: victim.id, range: r.gear.bow ? 6 : r.gear.weapon ? 2 : 1, timeout: 400 }], { combat: true });
  const storage = nearestStorage(world, r);
  if (storage && sim.rng.chance(0.5)) {
    return makeJob('steal', 'Looting', [
      { k: 'goto', tile: world.entrance(storage), adj: true },
      {
        k: 'act',
        fn: () => {
          const types = Object.keys(world.inventory).filter((k) => world.inventory[k] > 0);
          if (!types.length) {
            r.retreating = true;
            return;
          }
          const t = sim.rng.pick(types);
          const q = Math.min(world.inventory[t], 25);
          world.inventory[t] -= q;
          r.carry = { type: t, qty: q, stolen: true };
          sim.log(`${r.first} is making off with ${q} ${t}!`, 'bad', r.id);
        },
      },
    ], { combat: true });
  }
  // walls are hacked at only when they stand in the way (see siegeJob)
  const targets = [...world.buildings.values()].filter((b) => b.built && b.type !== 'grave' && !BUILDINGS[b.type].defence);
  if (targets.length) {
    const b = sim.rng.pick(targets);
    return makeJob('raze', `Wrecking ${an(BUILDINGS[b.type].name.toLowerCase())}`, [
      { k: 'goto', tile: world.entrance(b), adj: true },
      {
        k: 'work', ticks: 150,
        onTick: () => {
          if (!world.buildings.has(b.id)) return FAIL;
          b.hp -= 0.1;
          if (b.hp <= 0) {
            sim.destroyBuilding(b, 'razed by raiders');
            return DONE;
          }
          return RUNNING;
        },
        done: () => {
          if (BUILDINGS[b.type].flammable && sim.rng.chance(0.4)) sim.ignite(world.entrance(b), 0.7);
        },
      },
    ], { combat: true });
  }
  return jobWander(sim, r, 10, 'Prowling');
}

// ------------------------------------------------------------------ visitors

export function chooseVisitorJob(sim, v) {
  if (v.downed) return null;
  if (sim.tick > v.leaveAt) return leaveMapJob(sim, v, 'Heading home');
  const threat = nearestThreat(sim, v, 7);
  if (threat) return jobFight(sim, v, threat);
  const c = sim.world.center;
  const tile = randomNearbyTile(sim, c.x, c.y, 6);
  if (tile == null) return makeJob('idle', 'Waiting', [{ k: 'work', ticks: 60 }]);
  return makeJob('visit', 'Browsing the colony', [{ k: 'goto', tile }, { k: 'work', ticks: sim.rng.int(60, 200) }]);
}

// ------------------------------------------------------------------ allies and prisoners

export function chooseAllyJob(sim, a) {
  if (a.downed) return null;
  const raidOn = sim.raids.some((r) => !r.over);
  if (sim.tick > a.leaveAt || (!raidOn && sim.tick > a.leaveAt - 0.6 * 1440)) return leaveMapJob(sim, a, 'Heading home');
  const foe = nearestOf(sim, a, (o) => (o.faction === 'raiders' && !o.downed && !o.retreating) || (o.kind === 'animal' && o.manhunter), 45);
  if (foe) return jobFight(sim, a, foe);
  const c = sim.world.center;
  const tile = randomNearbyTile(sim, c.x, c.y, 8);
  if (tile == null) return makeJob('idle', 'Keeping watch', [{ k: 'work', ticks: 60 }]);
  return makeJob('patrol', 'Keeping watch', [{ k: 'goto', tile }, { k: 'work', ticks: sim.rng.int(60, 160) }]);
}

export function choosePrisonerJob(sim, p) {
  if (p.downed) return null;
  if (p.needs.food < 0.3) {
    const j = jobEat(sim, p);
    if (j) return j;
  }
  if (p.needs.rest < 0.2) return jobSleep(sim, p);
  // held near the heart of the colony
  const c = sim.world.center;
  const tile = randomNearbyTile(sim, c.x + 2, c.y + 2, 3);
  if (tile == null) return makeJob('idle', 'Held captive', [{ k: 'work', ticks: 90 }]);
  return makeJob('captive', 'Held captive', [{ k: 'goto', tile }, { k: 'work', ticks: sim.rng.int(90, 240) }]);
}

/** A settler talks with a prisoner, wearing down their resistance. */
export function jobWarden(sim, p) {
  const { world } = sim;
  const target = prisoners(sim).filter((o) => !o.downed && !world.isReserved('warden:' + o.id, p.id) && (o.lastWarden ?? -1e9) < sim.tick - 8 * 60)[0];
  if (!target) return null;
  world.reserve('warden:' + target.id, p.id);
  return makeJob('warden', `Talking with ${target.first}`, [
    { k: 'gotoPawn', target: target.id, range: 1 },
    {
      k: 'work', ticks: 90, skill: 'social',
      done: () => {
        if (!target.prisoner) return;
        target.lastWarden = sim.tick;
        sim.effects.push({ type: 'bubble', icon: '…', x: p.x, y: p.y, t: 0, life: 60, color: '#ffd8a0' });
        wardenTalk(sim, p, target);
      },
    },
  ]);
}

export { RUNNING };
