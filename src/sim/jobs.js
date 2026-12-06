// Jobs are short scripts of "toils" (goto, work, act, attack) that a creature runs in order.
import { BUILDINGS, ITEMS, RAW_FOOD, P, T, CROPS, TICKS_PER_HOUR, SPECIES, BIOMES } from './defs.js';
import { hasCommandment, breakCommandment } from './society.js';
import { findPath, isAdjacent, afloat } from './path.js';
import { CROP_IDS } from './world.js';
import { addThought, workSpeed, gainSkill, hasTrait, changeOpinion, traitVal } from './pawn.js';
import { attack } from './combat.js';
import { makePrisoner } from './factions.js';
import { knows, addResearch, ensureProject, researchRate } from './tech.js';
import { wonderEffects } from './wonders.js';
import { an } from './text.js';
import { jobSeaFish } from './seas.js';
import { TALLIED, tally, tendBonus } from './crafts.js';

export const RUNNING = 0, DONE = 1, FAIL = 2;

export function hereOf(world, p) {
  return world.idx(p.x, p.y);
}
export function cheb(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function nearestBuilding(world, p, pred) {
  let best = null, bd = Infinity;
  for (const b of world.buildings.values()) {
    if (!pred(b)) continue;
    const d = cheb(p.x, p.y, b.x + (b.w >> 1), b.y + (b.h >> 1));
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}
export function nearestStorage(world, p, needFree = 0) {
  if (needFree > 0 && world.storageFree() < needFree) return null;
  return nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].storage);
}

// ------------------------------------------------------------------ toils
const TOILS = {
  goto(sim, p, job, t) {
    const { world } = sim;
    const tile = typeof t.tile === 'function' ? t.tile(sim, p, job) : t.tile;
    if (tile == null || tile < 0) return FAIL;
    const at = hereOf(world, p);
    const arrived = at === tile || (t.adj && isAdjacent(world, at, tile));
    if (arrived && (!p.path || !p.path.length)) return DONE;
    if (!t.pathed || (!p.path && !arrived)) {
      if (t.pathed && ++t.repaths > 4) return FAIL;
      const r = findPath(world, at, { goal: tile, adjacent: !!t.adj, maxNodes: t.maxNodes ?? 9000, avoid: sim.avoidFn, water: afloat(p), mover: p });
      if (!r) return FAIL;
      p.path = r.path;
      t.pathed = true;
      t.repaths = t.repaths ?? 0;
      if (!p.path.length) return DONE;
    }
    return RUNNING;
  },

  gotoPawn(sim, p, job, t) {
    const target = sim.world.getPawn(t.target);
    if (!target || target.dead) return FAIL;
    const d = cheb(p.x, p.y, target.x, target.y);
    if (d <= (t.range ?? 1)) {
      p.path = null;
      return DONE;
    }
    t.ticks = (t.ticks ?? 0) + 1;
    if (t.ticks > (t.timeout ?? 2000)) return FAIL;
    if (!p.path || !p.path.length || t.ticks % 20 === 0) {
      const r = findPath(sim.world, hereOf(sim.world, p), { goal: sim.world.idx(target.x, target.y), adjacent: true, maxNodes: 6000, water: afloat(p), mover: p });
      if (!r) return FAIL;
      p.path = r.path;
    }
    return RUNNING;
  },

  work(sim, p, job, t) {
    t.progress = (t.progress ?? 0) + (t.skill ? workSpeed(p, t.skill) : 1);
    if (t.skill) gainSkill(p, t.skill);
    if (t.onTick) {
      const r = t.onTick(sim, p, job, t);
      if (r === FAIL) return FAIL;
      if (r === DONE) return t.done ? (t.done(sim, p, job, t) === false ? FAIL : DONE) : DONE;
    }
    if (t.ticks !== undefined && t.progress >= t.ticks) {
      if (t.done && t.done(sim, p, job, t) === false) return FAIL;
      return DONE;
    }
    return RUNNING;
  },

  act(sim, p, job, t) {
    return t.fn(sim, p, job, t) === false ? FAIL : DONE;
  },

  attack(sim, p, job, t) {
    const { world } = sim;
    const target = world.getPawn(t.target);
    if (!target || target.dead || (target.downed && !t.finish)) return DONE;
    if (target.faction === 'gone') return DONE;
    t.ticks = (t.ticks ?? 0) + 1;
    if (t.ticks > (t.timeout ?? 1500)) return DONE;
    const range = t.range ?? 1;
    const d = cheb(p.x, p.y, target.x, target.y);
    if (d > range) {
      if (!p.path || !p.path.length || t.ticks % 15 === 0) {
        let r = findPath(world, hereOf(world, p), { goal: world.idx(target.x, target.y), adjacent: true, maxNodes: p.kind === 'animal' ? 2000 : 5000, water: afloat(p), mover: p });
        // a foe out on the water is fought from the shore, from anywhere within reach
        if (!r && range > 1 && (afloat(target) || world.wallCount) && !afloat(p)) {
          r = findPath(world, hereOf(world, p), { match: (i) => cheb(world.tx(i), world.ty(i), target.x, target.y) <= range, maxNodes: 3000, mover: p });
        }
        if (!r) return FAIL;
        p.path = r.path;
      }
      return RUNNING;
    }
    p.path = null;
    if (p.attackCd <= 0 && p.moveT >= 1) attack(sim, p, target, d);
    return RUNNING;
  },

  /** Deliver carried goods to the nearest storage with room. */
  deliver(sim, p, job, t) {
    const { world } = sim;
    if (!p.carry) return DONE;
    if (!t.target) {
      const s = nearestStorage(world, p, 1);
      if (!s) {
        world.dropItem(hereOf(world, p), p.carry.type, p.carry.qty);
        p.carry = null;
        return DONE;
      }
      t.target = s.id;
      t.sub = { k: 'goto', tile: world.entrance(s), adj: true };
    }
    const s = world.buildings.get(t.target);
    if (!s) {
      t.target = null;
      return RUNNING;
    }
    const r = TOILS.goto(sim, p, job, t.sub);
    if (r === FAIL) {
      world.dropItem(hereOf(world, p), p.carry.type, p.carry.qty);
      p.carry = null;
      return DONE;
    }
    if (r === DONE) {
      const room = Math.max(0, world.storageFree());
      const q = Math.min(room, p.carry.qty);
      if (TALLIED.has(p.carry.type)) tally(p, p.carry.type, q);
      world.inventory[p.carry.type] += q;
      p.carry.qty -= q;
      if (p.carry.qty > 0) world.dropItem(hereOf(world, p), p.carry.type, p.carry.qty);
      p.carry = null;
      return DONE;
    }
    return RUNNING;
  },
};

export function tickJob(sim, p) {
  const job = p.job;
  if (!job) return;
  const t = job.toils[job.i];
  if (!t) {
    sim.endJob(p, 'done');
    return;
  }
  const r = TOILS[t.k](sim, p, job, t);
  if (r === DONE) {
    job.i++;
    if (job.i >= job.toils.length) sim.endJob(p, 'done');
  } else if (r === FAIL) {
    sim.endJob(p, 'failed');
  }
}

export function makeJob(type, label, toils, extra = {}) {
  return { type, label, toils, i: 0, ...extra };
}

// ------------------------------------------------------------------ job builders
// Each returns a job or null. They may reserve things; the reservations are released when the job ends.

export function takeFromStorageToils(sim, p, storage, type, qty, after) {
  const { world } = sim;
  return [
    { k: 'goto', tile: world.entrance(storage), adj: true },
    {
      k: 'act',
      fn: () => {
        const have = world.inventory[type];
        if (have <= 0) return false;
        const q = Math.min(qty, have);
        world.inventory[type] -= q;
        p.carry = { type, qty: q };
        if (after) after(q);
      },
    },
  ];
}

export function jobEat(sim, p) {
  const { world } = sim;
  const storage = nearestStorage(world, p);
  let foodType = null;
  if (storage) {
    if (world.inventory.meal > 0) foodType = 'meal';
    else if (world.inventory.bread > 0) foodType = 'bread';
    else {
      let best = 0;
      const abstain = hasCommandment(sim, 'noMeat') && p.needs.food > 0.12 && !p.cultist;
      for (const f of RAW_FOOD) if (world.inventory[f] > best && !(abstain && f === 'meat')) {
        best = world.inventory[f];
        foodType = f;
      }
    }
  }
  const eatToils = (getFood) => [
    {
      k: 'work', ticks: 35, onTick: undefined,
      done: () => {
        const c = getFood();
        if (!c) return false;
        const val = ITEMS[c.type].food;
        p.needs.food = Math.min(1, p.needs.food + val * c.qty);
        if (c.type === 'meat' && hasCommandment(sim, 'noMeat')) breakCommandment(sim, p, 'eating meat');
        if (ITEMS[c.type].raw) addThought(sim, p, 'ateRaw');
        else addThought(sim, p, 'ateMeal');
        if (p.mental?.type === 'binge') p.needs.food = 1;
      },
    },
  ];
  if (foodType) {
    const val = ITEMS[foodType].food;
    const want = p.mental?.type === 'binge' ? 4 : Math.max(1, Math.min(4, Math.ceil((1 - p.needs.food) / val - 0.3)));
    const toils = [
      ...takeFromStorageToils(sim, p, storage, foodType, want),
      ...eatToils(() => {
        const c = p.carry;
        p.carry = null;
        return c;
      }),
    ];
    return makeJob('eat', 'Eating', toils);
  }
  // food lying on the ground
  let best = null, bd = 40;
  for (const [i, st] of world.items) {
    if (!ITEMS[st.type].food || world.isReserved('item:' + i, p.id)) continue;
    const d = cheb(p.x, p.y, world.tx(i), world.ty(i));
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  if (best != null) {
    world.reserve('item:' + best, p.id);
    return makeJob('eat', 'Eating off the ground', [
      { k: 'goto', tile: best },
      ...eatToils(() => {
        const st = world.items.get(best);
        if (!st) return null;
        const val = ITEMS[st.type].food;
        addThought(sim, p, 'ateWithoutTable');
        return world.takeItem(best, Math.max(1, Math.ceil((1 - p.needs.food) / val)));
      }),
    ]);
  }
  // forage directly from a bush
  const r = findPath(world, hereOf(world, p), {
    match: (i) => world.plant[i] === P.BUSH && world.growth[i] >= 1 && !world.isReserved('plant:' + i, p.id),
    maxNodes: 4000,
  });
  if (r) {
    world.reserve('plant:' + r.end, p.id);
    return makeJob('eat', 'Foraging for berries', [
      { k: 'goto', tile: r.end },
      ...eatToils(() => {
        if (world.plant[r.end] !== P.BUSH || world.growth[r.end] < 1) return null;
        world.growth[r.end] = 0;
        return { type: 'berries', qty: 3 };
      }),
    ]);
  }
  return null;
}

export function jobSleep(sim, p) {
  const { world } = sim;
  const bed = findBed(sim, p);
  const sleepToil = (b) => ({
    k: 'work',
    onTick: (sim2) => {
      p.asleep = true;
      const comfort = b ? (BUILDINGS[b.type].medical ? 1.3 : 1.15) : 0.85;
      p.needs.rest = Math.min(1, p.needs.rest + comfort / (7 * TICKS_PER_HOUR));
      const hour = sim2.hour;
      const night = hasTrait(p, 'nightowl') ? hour >= 10 && hour < 17 : hour >= 21 || hour < 6;
      if (p.needs.rest >= 1 && (!night || p.needs.rest >= 1)) return DONE;
      if (p.needs.rest > 0.95 && !night) return DONE;
      return RUNNING;
    },
    done: () => {
      p.asleep = false;
      if (b) addThought(sim, p, 'sleptBed');
      else if (sim.env.temperature < 5 && world.warmthAt(p.x, p.y) < 3) addThought(sim, p, 'sleptCold');
      else addThought(sim, p, 'sleptOutside');
    },
  });
  if (bed) {
    world.reserve(bed.key, p.id);
    return makeJob('sleep', 'Sleeping', [{ k: 'goto', tile: bed.tile }, sleepToil(bed.b)], { bed: bed.b.id });
  }
  // sleep by the fire if one exists
  const fire = nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].warmth);
  const toils = [];
  if (fire && cheb(p.x, p.y, fire.x, fire.y) < 30) toils.push({ k: 'goto', tile: world.entrance(fire), adj: true });
  toils.push(sleepToil(null));
  return makeJob('sleep', 'Sleeping rough', toils);
}

export function findBed(sim, p, medicalFirst = false) {
  const { world } = sim;
  const list = [...world.buildings.values()].filter((b) => b.built && BUILDINGS[b.type].beds);
  list.sort((a, b) => {
    const ma = BUILDINGS[a.type].medical ? 1 : 0, mb = BUILDINGS[b.type].medical ? 1 : 0;
    if (ma !== mb) return medicalFirst ? mb - ma : ma - mb;
    return cheb(p.x, p.y, a.x, a.y) - cheb(p.x, p.y, b.x, b.y);
  });
  for (const b of list) {
    if (!medicalFirst && BUILDINGS[b.type].medical && !(p.hp < 80 || p.disease)) continue;
    // partners prefer to share a hut
    for (let s = 0; s < BUILDINGS[b.type].beds; s++) {
      const key = `bed:${b.id}:${s}`;
      if (!world.isReserved(key, p.id)) {
        const tiles = world.buildingTiles(b);
        return { b, key, tile: tiles[(s * 2 + 1) % tiles.length] };
      }
    }
  }
  return null;
}

function treeTarget(sim, p) {
  const { world } = sim;
  const c = world.center;
  return findPath(world, hereOf(world, p), {
    match: (i) => {
      if (world.plant[i] !== P.TREE || world.isReserved('plant:' + i, p.id)) return false;
      if (world.marks.has(i)) return true;
      return world.growth[i] >= 0.7 && cheb(world.tx(i), world.ty(i), c.x, c.y) > 5;
    },
    maxNodes: 7000,
  });
}

export function jobChop(sim, p) {
  const { world } = sim;
  // trees can be stood in, so path straight onto the tile
  const r = treeTarget(sim, p);
  if (!r) return null;
  const tile = r.end;
  world.reserve('plant:' + tile, p.id);
  return makeJob('chop', 'Felling a tree', [
    { k: 'goto', tile, adj: true },
    {
      k: 'work', ticks: 110, skill: 'construction',
      done: () => {
        if (world.plant[tile] !== P.TREE) return false;
        const qty = Math.round(4 + world.growth[tile] * 8);
        world.setPlant(tile, P.NONE);
        world.marks.delete(tile);
        p.carry = { type: 'wood', qty };
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobMine(sim, p, wantIron) {
  const { world } = sim;
  const c = world.center;
  const isTarget = (j) => {
    const t = world.terrain[j];
    if (wantIron ? t !== T.ORE : t !== T.ROCK && t !== T.ORE) return false;
    return !world.isReserved('mine:' + j, p.id) && cheb(world.tx(j), world.ty(j), c.x, c.y) < 45;
  };
  // a search that found nothing is not repeated for an hour
  const memo = wantIron ? 'ironMiss' : 'stoneMiss';
  if ((sim.colony[memo] ?? 0) > sim.tick) return null;
  const r = findPath(world, hereOf(world, p), {
    match: (i) => {
      const x = world.tx(i), y = world.ty(i);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!world.inBounds(x + dx, y + dy)) continue;
        if (isTarget(world.idx(x + dx, y + dy))) return true;
      }
      return false;
    },
    maxNodes: 9000,
  });
  if (!r) {
    sim.colony[memo] = sim.tick + 60;
    return null;
  }
  const x = world.tx(r.end), y = world.ty(r.end);
  let rock = -1;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!world.inBounds(x + dx, y + dy)) continue;
    const j = world.idx(x + dx, y + dy);
    if (isTarget(j)) {
      rock = j;
      break;
    }
  }
  if (rock < 0) return null;
  world.reserve('mine:' + rock, p.id);
  return makeJob('mine', 'Mining', [
    { k: 'goto', tile: r.end },
    {
      k: 'work', ticks: 200, skill: 'mining',
      done: () => {
        const t = world.terrain[rock];
        if (t !== T.ROCK && t !== T.ORE) return false;
        world.setTerrain(rock, T.DIRT);
        p.carry = t === T.ORE ? { type: 'iron', qty: 4 } : { type: 'stone', qty: 6 };
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobSow(sim, p) {
  const { world } = sim;
  // in the cold only hardy crops can go in the ground
  const cold = !sim.env.growing;
  if (cold && sim.env.temperature < -4) return null;
  const sowable = (i) => world.farm[i] && (!cold || CROPS[CROP_IDS[world.farm[i]]]?.hardy) && !world.flooded.has(i);
  const r = findPath(world, hereOf(world, p), {
    match: (i) => sowable(i) && world.plant[i] === P.NONE && !world.isReserved('farm:' + i, p.id) && world.fire[i] <= 0,
    maxNodes: 6000,
  });
  if (!r) return null;
  // sow up to 6 adjacent empty tiles in one trip
  const tiles = [r.end];
  const x0 = world.tx(r.end), y0 = world.ty(r.end);
  for (let dy = -2; dy <= 2 && tiles.length < 6; dy++) {
    for (let dx = -2; dx <= 2 && tiles.length < 6; dx++) {
      if (!world.inBounds(x0 + dx, y0 + dy)) continue;
      const i = world.idx(x0 + dx, y0 + dy);
      if (i !== r.end && sowable(i) && world.plant[i] === P.NONE && !world.isReserved('farm:' + i, p.id)) tiles.push(i);
    }
  }
  const toils = [];
  for (const i of tiles) {
    world.reserve('farm:' + i, p.id);
    toils.push({ k: 'goto', tile: i });
    toils.push({
      k: 'work', ticks: 28, skill: 'farming',
      done: () => {
        if (!world.farm[i] || world.plant[i] !== P.NONE) return;
        world.setPlant(i, P.CROP, 0);
      },
    });
  }
  return makeJob('sow', 'Sowing crops', toils);
}

export function jobHarvest(sim, p) {
  const { world } = sim;
  const ripe = (i) => world.farm[i] && world.plant[i] === P.CROP && world.growth[i] >= 1 && !world.isReserved('farm:' + i, p.id);
  const r = findPath(world, hereOf(world, p), { match: ripe, maxNodes: 6000 });
  if (!r) return null;
  const tiles = [r.end];
  const x0 = world.tx(r.end), y0 = world.ty(r.end);
  const crop = world.farm[r.end];
  for (let dy = -2; dy <= 2 && tiles.length < 5; dy++) {
    for (let dx = -2; dx <= 2 && tiles.length < 5; dx++) {
      if (!world.inBounds(x0 + dx, y0 + dy)) continue;
      const i = world.idx(x0 + dx, y0 + dy);
      if (i !== r.end && ripe(i) && world.farm[i] === crop) tiles.push(i);
    }
  }
  const toils = [];
  for (const i of tiles) {
    world.reserve('farm:' + i, p.id);
    toils.push({ k: 'goto', tile: i });
    toils.push({
      k: 'work', ticks: 35, skill: 'farming',
      done: () => {
        if (world.plant[i] !== P.CROP || world.growth[i] < 1) return;
        const cdef = CROPS[CROP_IDS[world.farm[i]]];
        const bonus = world.blessed?.has(i) ? 1.5 : 1;
        const qty = Math.round(cdef.yield * bonus * (knows(sim, 'rotation') ? 1.33 : 1) * (0.8 + p.skills.farming * 0.03));
        world.setPlant(i, P.NONE);
        if (p.carry && p.carry.type === cdef.item) p.carry.qty += qty;
        else if (!p.carry) p.carry = { type: cdef.item, qty };
        else world.dropItem(i, cdef.item, qty);
        sim.stats.harvested += qty;
      },
    });
  }
  toils.push({ k: 'deliver' });
  return makeJob('harvest', 'Harvesting', toils);
}

export function jobForage(sim, p) {
  const { world } = sim;
  const c = world.center;
  const r = findPath(world, hereOf(world, p), {
    match: (i) => world.plant[i] === P.BUSH && world.growth[i] >= 1 && !world.isReserved('plant:' + i, p.id) &&
      cheb(world.tx(i), world.ty(i), c.x, c.y) < 40,
    maxNodes: 6000,
  });
  if (!r) return null;
  world.reserve('plant:' + r.end, p.id);
  return makeJob('forage', 'Gathering berries', [
    { k: 'goto', tile: r.end },
    {
      k: 'work', ticks: 40, skill: 'farming',
      done: () => {
        if (world.plant[r.end] !== P.BUSH || world.growth[r.end] < 1) return false;
        world.growth[r.end] = 0;
        p.carry = { type: 'berries', qty: 5 };
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobHaul(sim, p) {
  const { world } = sim;
  if (!nearestStorage(world, p, 5)) return null;
  let best = null, bd = 50;
  for (const [i, st] of world.items) {
    if (world.isReserved('item:' + i, p.id)) continue;
    const d = cheb(p.x, p.y, world.tx(i), world.ty(i));
    // don't bother hauling items already sitting on a storage tile
    const bid = world.buildingAt[i];
    if (bid >= 0 && BUILDINGS[world.buildings.get(bid)?.type]?.storage) {
      world.inventory[st.type] += st.qty;
      world.items.delete(i);
      continue;
    }
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  if (best == null) return null;
  world.reserve('item:' + best, p.id);
  return makeJob('haul', 'Hauling', [
    { k: 'goto', tile: best },
    {
      k: 'act',
      fn: () => {
        const it = world.takeItem(best, 40);
        if (!it) return false;
        p.carry = it;
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobConstruct(sim, p) {
  const { world } = sim;
  const sites = [...world.buildings.values()].filter((b) => !b.built);
  if (!sites.length) return null;
  sites.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || cheb(p.x, p.y, a.x, a.y) - cheb(p.x, p.y, b.x, b.y));
  for (const site of sites) {
    const def = BUILDINGS[site.type];
    // materials missing?
    let missing = null;
    for (const k in def.cost) {
      const need = def.cost[k] - (site.delivered[k] ?? 0) - (site.incoming?.[k] ?? 0);
      if (need > 0) {
        missing = { k, need };
        break;
      }
    }
    if (missing) {
      if (world.inventory[missing.k] <= 0) continue;
      const storage = nearestStorage(world, p);
      if (!storage) continue;
      const qty = Math.min(missing.need, world.inventory[missing.k], 40);
      site.incoming = site.incoming || {};
      site.incoming[missing.k] = (site.incoming[missing.k] ?? 0) + qty;
      const job = makeJob('deliver', `Bringing ${ITEMS[missing.k].name.toLowerCase()} to ${an(def.name.toLowerCase())}`, [
        ...takeFromStorageToils(sim, p, storage, missing.k, qty),
        { k: 'goto', tile: world.entrance(site), adj: true },
        {
          k: 'act',
          fn: () => {
            if (!world.buildings.has(site.id) || !p.carry) return false;
            site.delivered[p.carry.type] = (site.delivered[p.carry.type] ?? 0) + p.carry.qty;
            p.carry = null;
          },
        },
      ]);
      job.onEnd = () => {
        site.incoming[missing.k] = Math.max(0, (site.incoming[missing.k] ?? 0) - qty);
      };
      return job;
    }
    let complete = true;
    for (const k in def.cost) if ((site.delivered[k] ?? 0) < def.cost[k]) complete = false;
    if (!complete) continue;
    if (world.isReserved('build:' + site.id, p.id)) {
      // allow up to two builders on big sites
      if (def.work < 300 || world.isReserved('build2:' + site.id, p.id)) continue;
      world.reserve('build2:' + site.id, p.id);
    } else world.reserve('build:' + site.id, p.id);
    return makeJob('build', `Building ${an(def.name.toLowerCase())}`, [
      { k: 'goto', tile: world.entrance(site), adj: true },
      {
        k: 'work', skill: 'construction',
        onTick: (s, pp, job, t) => {
          if (!world.buildings.has(site.id)) return FAIL;
          site.progress += workSpeed(p, 'construction');
          if (def.wonder) (site.labour ??= {})[p.id] = (site.labour[p.id] ?? 0) + 1;
          if (site.progress >= def.work) return DONE;
          return RUNNING;
        },
        done: () => {
          if (site.built) return;
          site.built = true;
          site.hp = 100;
          sim.onBuilt(site);
        },
      },
    ]);
  }
  return null;
}

/** Bake grain into bread at the bakery. */
export function jobBake(sim, p) {
  const { world } = sim;
  if (world.inventory.grain < 3) return null;
  const oven = nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].bake && !world.isReserved('cook:' + b.id, p.id));
  if (!oven) return null;
  const storage = nearestStorage(world, p);
  if (!storage) return null;
  world.reserve('cook:' + oven.id, p.id);
  const batch = Math.min(9, world.inventory.grain - (world.inventory.grain % 3));
  return makeJob('bake', 'Baking bread', [
    ...takeFromStorageToils(sim, p, storage, 'grain', batch),
    { k: 'goto', tile: world.entrance(oven), adj: true },
    {
      k: 'work', ticks: 25 * batch, skill: 'cooking',
      done: () => {
        if (!p.carry || p.carry.type !== 'grain') return false;
        p.carry = { type: 'bread', qty: Math.floor((p.carry.qty / 3) * 2) + (p.skills.cooking >= 8 && sim.rng.chance(0.3) ? 1 : 0) };
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobCook(sim, p) {
  const { world } = sim;
  const raw = RAW_FOOD.filter((f) => world.inventory[f] >= 2 && !(f === 'meat' && hasCommandment(sim, 'noMeat'))).sort((a, b) => world.inventory[b] - world.inventory[a])[0];
  if (!raw) return null;
  const stove = nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].cook && !world.isReserved('cook:' + b.id, p.id));
  if (!stove) return null;
  const storage = nearestStorage(world, p);
  if (!storage) return null;
  world.reserve('cook:' + stove.id, p.id);
  const batch = Math.min(6, world.inventory[raw] - (world.inventory[raw] % 2));
  const speed = BUILDINGS[stove.type].cook;
  return makeJob('cook', 'Cooking meals', [
    ...takeFromStorageToils(sim, p, storage, raw, batch),
    { k: 'goto', tile: world.entrance(stove), adj: true },
    {
      k: 'work', ticks: (45 * batch) / speed, skill: 'cooking',
      done: () => {
        if (!p.carry) return false;
        const meals = Math.floor(p.carry.qty / 2) + (p.skills.cooking >= 10 && sim.rng.chance(0.3) ? 1 : 0);
        p.carry = { type: 'meal', qty: meals };
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobCraft(sim, p) {
  const { world } = sim;
  const want = sim.colony.craftWant;
  if (!want) return null;
  // the smithy is preferred for metalwork; parkas are sewn in the workshop
  const smithable = want !== 'parkas' && want !== 'tunics';
  const shop = (smithable && nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].smith && !world.isReserved('craft:' + b.id, p.id))) ||
    nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].craft && !BUILDINGS[b.type].smith && !world.isReserved('craft:' + b.id, p.id));
  if (!shop) return null;
  const recipe = want === 'tools' ? { wood: 6, iron: 3 } : want === 'bows' ? { wood: 8 } : want === 'parkas' ? { hides: 4 } : want === 'tunics' ? { cloth: 2 } : { wood: 5, stone: 3 };
  const speed = BUILDINGS[shop.type].smith ? 2 : 1;
  for (const k in recipe) if (world.inventory[k] < recipe[k]) return null;
  const storage = nearestStorage(world, p);
  if (!storage) return null;
  world.reserve('craft:' + shop.id, p.id);
  return makeJob('craft', `Crafting ${ITEMS[want].name.toLowerCase()}`, [
    { k: 'goto', tile: world.entrance(storage), adj: true },
    {
      k: 'act',
      fn: () => {
        for (const k in recipe) if (world.inventory[k] < recipe[k]) return false;
        for (const k in recipe) world.inventory[k] -= recipe[k];
      },
    },
    { k: 'goto', tile: world.entrance(shop), adj: true },
    {
      k: 'work', ticks: 240 / speed, skill: 'crafting',
      done: () => {
        p.carry = { type: want, qty: 1 };
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobEquip(sim, p) {
  const { world } = sim;
  const want = !p.gear.tool && world.inventory.tools > 0 ? 'tools' : !p.gear.coat && world.inventory.parkas > 0 ? 'parkas' : !p.gear.weapon && world.inventory.weapons > 0 ? 'weapons' : !p.gear.bow && world.inventory.bows > 0 && p.skills.combat >= 3 ? 'bows' : !p.gear.clothes && world.inventory.tunics > 0 ? 'tunics' : null;
  if (!want) return null;
  const storage = nearestStorage(world, p);
  if (!storage) return null;
  return makeJob('equip', `Picking up ${ITEMS[want].name.toLowerCase()}`, [
    { k: 'goto', tile: world.entrance(storage), adj: true },
    {
      k: 'act',
      fn: () => {
        if (world.inventory[want] <= 0) return false;
        world.inventory[want]--;
        if (want === 'tools') p.gear.tool = true;
        else if (want === 'bows') p.gear.bow = true;
        else if (want === 'parkas') p.gear.coat = true;
        else if (want === 'tunics') p.gear.clothes = true;
        else p.gear.weapon = true;
      },
    },
  ]);
}

export function jobHunt(sim, p) {
  const { world } = sim;
  const c = world.center;
  let best = null, bd = 38;
  for (const a of world.pawns) {
    if (a.dead || a.left || a.leaving || a.kind !== 'animal' || a.species === 'wolf' || a.tamed) continue;
    if (SPECIES[a.species].mythic || SPECIES[a.species].pest) continue;
    if (a.species === 'boar' && p.skills.combat < 6 && !p.gear.weapon) continue;
    if (world.isReserved('hunt:' + a.id, p.id)) continue;
    const d = cheb(a.x, a.y, c.x, c.y);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  if (!best) return null;
  world.reserve('hunt:' + best.id, p.id);
  return makeJob('hunt', `Hunting ${an(best.name.toLowerCase())}`, [
    { k: 'attack', target: best.id, range: 4, finish: true, timeout: 1200 },
  ], { targetPawn: best.id });
}

export function jobTend(sim, p) {
  const { world } = sim;
  if (p.skills.medicine < 1 && !p.traits.includes('kind')) return null;
  let best = null, bs = 0;
  for (const o of world.colonists()) {
    if (o.id === p.id && !o.downed) continue;
    if (world.isReserved('tend:' + o.id, p.id)) continue;
    if ((o.lastTended ?? -1e9) > sim.tick - 8 * TICKS_PER_HOUR) continue;
    const need = o.bleeding * 10 + (o.disease ? 6 : 0) + o.injuries.filter((i) => !i.tended).length * 2 + (o.downed ? 5 : 0);
    if (need > bs) {
      bs = need;
      best = o;
    }
  }
  if (!best || bs < 2) return null;
  world.reserve('tend:' + best.id, p.id);
  const target = best;
  return makeJob('tend', `Tending to ${target.first}`, [
    { k: 'gotoPawn', target: target.id, range: 1 },
    {
      k: 'work', ticks: 70, skill: 'medicine',
      done: () => {
        if (target.dead) return false;
        const herbs = world.inventory.herbs > 0;
        if (herbs) world.inventory.herbs--;
        const q = Math.min(1, 0.35 + p.skills.medicine * 0.04 + (herbs ? 0.25 : 0) + (knows(sim, 'medicine') ? 0.2 : 0) + (sim.artifacts?.includes('healerbowl') ? 0.15 : 0) + tendBonus(sim));
        tally(p, 'tend');
        target.bleeding *= 1 - q;
        for (const inj of target.injuries) inj.tended = true;
        target.tendQuality = q;
        target.lastTended = sim.tick;
        if (target.disease) target.disease.immunity += 0.05 + q * 0.1;
        changeOpinion(target, p, 4);
      },
    },
  ]);
}

export function jobFeed(sim, p) {
  const { world } = sim;
  const patient = world.colonists().find((o) => o.id !== p.id && (o.downed || (o.inBed && o.disease)) && o.needs.food < 0.4 &&
    !o.carriedBy && !world.isReserved('feed:' + o.id, p.id));
  if (!patient) return null;
  const storage = nearestStorage(world, p);
  if (!storage) return null;
  const food = world.inventory.meal > 0 ? 'meal' : world.inventory.bread > 0 ? 'bread' : RAW_FOOD.find((f) => world.inventory[f] > 0);
  if (!food) return null;
  world.reserve('feed:' + patient.id, p.id);
  const qty = Math.max(1, Math.ceil((0.9 - patient.needs.food) / ITEMS[food].food));
  return makeJob('feed', `Feeding ${patient.first}`, [
    ...takeFromStorageToils(sim, p, storage, food, qty),
    { k: 'gotoPawn', target: patient.id, range: 1 },
    {
      k: 'work', ticks: 40,
      done: () => {
        if (!p.carry || patient.dead) return false;
        patient.needs.food = Math.min(1, patient.needs.food + ITEMS[p.carry.type].food * p.carry.qty);
        p.carry = null;
        changeOpinion(patient, p, 3);
      },
    },
  ]);
}

/** Seek warmth when cold, or shade when hot. */
export function jobComfort(sim, p) {
  const { world } = sim;
  const cold = (p.feltTemp ?? 15) < 20;
  const place = cold
    ? nearestBuilding(world, p, (b) => b.built && (BUILDINGS[b.type].warmth || BUILDINGS[b.type].shelter))
    : nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].shelter);
  if (!place) return null;
  return makeJob('comfort', cold ? 'Warming up' : 'Sheltering from the heat', [
    { k: 'goto', tile: world.entrance(place), adj: !BUILDINGS[place.type].shelter },
    {
      k: 'work',
      onTick: (s, pp, job, t) => {
        t.ticks2 = (t.ticks2 ?? 0) + 1;
        if (p.needs.warmth > 0.85 || t.ticks2 > 300) return DONE;
        return RUNNING;
      },
    },
  ]);
}

export function jobRescue(sim, p) {
  const { world } = sim;
  const ok = (o) => o.downed && !o.dead && !o.carriedBy && !o.inBed && o.id !== p.id && !world.isReserved('rescue:' + o.id, p.id);
  let target = world.colonists().find(ok);
  // once the fighting is over, fallen raiders are carried in as prisoners (always under Mercy)
  if (!target && !sim.raids.some((r) => !r.over && !r.retreating) && (hasCommandment(sim, 'mercy') || (sim.colony.foodDays ?? 0) > 1.5)) {
    target = world.pawns.find((o) => (o.faction === 'raiders' || o.faction === 'prisoner') && o.kind === 'human' && ok(o));
  }
  if (!target) return null;
  const bed = findBed(sim, target, true);
  if (!bed) return null;
  world.reserve('rescue:' + target.id, p.id);
  world.reserve(bed.key, target.id);
  return makeJob('rescue', target.faction === 'colony' ? `Carrying ${target.first} to bed` : `Taking ${target.first} captive`, [
    { k: 'gotoPawn', target: target.id, range: 1 },
    {
      k: 'act',
      fn: () => {
        if (target.dead || !target.downed) return false;
        target.carriedBy = p.id;
      },
    },
    { k: 'goto', tile: bed.tile },
    {
      k: 'act',
      fn: () => {
        target.carriedBy = null;
        target.x = p.x;
        target.y = p.y;
        target.inBed = bed.b.id;
        if (target.faction === 'raiders') makePrisoner(sim, target);
      },
    },
  ], {
    onEnd: () => {
      if (target.carriedBy === p.id) target.carriedBy = null;
    },
  });
}

export function jobBury(sim, p) {
  const { world } = sim;
  const corpse = world.corpses.find((c) => !c.buried && !world.isReserved('corpse:' + c.id, p.id) && cheb(world.tx(c.tile), world.ty(c.tile), world.center.x, world.center.y) < 45);
  if (!corpse) return null;
  const spot = sim.findGraveSpot();
  if (spot == null) return null;
  world.reserve('corpse:' + corpse.id, p.id);
  world.reserve('grave:' + spot, p.id);
  return makeJob('bury', `Burying ${corpse.name.split(' ')[0]}`, [
    { k: 'goto', tile: corpse.tile },
    {
      k: 'act',
      fn: () => {
        if (corpse.buried) return false;
        corpse.carriedBy = p.id;
      },
    },
    { k: 'goto', tile: spot },
    {
      k: 'work', ticks: 90, skill: 'construction',
      done: () => {
        corpse.carriedBy = null;
        if (!world.canPlace('grave', world.tx(spot), world.ty(spot))) {
          corpse.tile = hereOf(world, p);
          return false;
        }
        const g = world.placeBuilding('grave', world.tx(spot), world.ty(spot), true);
        g.epitaph = corpse.name;
        g.faction = corpse.faction;
        g.died = corpse.tick;
        corpse.buried = true;
        world.corpses = world.corpses.filter((c) => c !== corpse);
        if (corpse.faction === 'colony') {
          const dead = world.getPawn(corpse.id);
          if (dead && (p.opinions[dead.id] ?? 0) > 20) addThought(sim, p, 'buriedFriend');
        }
      },
    },
  ], {
    onEnd: () => {
      if (corpse.carriedBy === p.id) {
        corpse.carriedBy = null;
        corpse.tile = hereOf(world, p);
      }
    },
  });
}

export function jobPray(sim, p) {
  const { world } = sim;
  const shrine = nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].worship);
  if (!shrine) return null;
  return makeJob('pray', 'Praying to the Director', [
    { k: 'goto', tile: world.entrance(shrine), adj: true },
    {
      k: 'work', ticks: 120,
      onTick: () => {
        p.needs.joy = Math.min(1, p.needs.joy + 0.004);
        sim.director.favor = Math.min(sim.director.maxFavor, sim.director.favor + 0.002 * (0.5 + p.faith / 100));
        return RUNNING;
      },
      done: () => {
        p.faith = Math.min(100, p.faith + 2 * traitVal(p, 'faith', 1));
        p.fear = Math.max(0, p.fear - 2);
        p.lastPrayed = sim.tick;
        addThought(sim, p, 'prayed');
      },
    },
  ]);
}

export function jobRelax(sim, p) {
  const { world } = sim;
  const tavern = nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].joy);
  if (tavern && sim.rng.chance(0.7)) return jobTavern(sim, p, tavern);
  const fire = nearestBuilding(world, p, (b) => b.built && (b.type === 'campfire' || b.type === 'shrine'));
  let tile;
  if (fire && sim.rng.chance(0.6)) {
    const tiles = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = fire.x + dx, y = fire.y + dy;
      if (world.inBounds(x, y) && world.passable(world.idx(x, y)) && world.buildingAt[world.idx(x, y)] !== fire.id) tiles.push(world.idx(x, y));
    }
    tile = tiles.length ? sim.rng.pick(tiles) : null;
  }
  if (tile == null) tile = randomNearbyTile(sim, p.x, p.y, 8);
  if (tile == null) return null;
  return makeJob('relax', fire ? 'Relaxing by the fire' : 'Taking a stroll', [
    { k: 'goto', tile },
    {
      k: 'work', ticks: sim.rng.int(90, 200),
      onTick: () => {
        p.needs.joy = Math.min(1, p.needs.joy + 0.0035);
        return RUNNING;
      },
    },
  ]);
}

function jobTavern(sim, p, tavern) {
  const { world } = sim;
  return makeJob('relax', 'Drinking at the tavern', [
    { k: 'goto', tile: world.entrance(tavern), adj: true },
    {
      k: 'work', ticks: sim.rng.int(90, 180),
      onTick: () => {
        p.needs.joy = Math.min(1, p.needs.joy + 0.007);
        return RUNNING;
      },
      done: () => {
        // company at the tavern breeds friendship
        for (const o of world.pawnsNear(p.x, p.y, 3, (q) => q !== p && q.faction === 'colony' && q.job?.label === 'Drinking at the tavern')) {
          changeOpinion(p, o, 2.5);
          changeOpinion(o, p, 2.5);
        }
        addThought(sim, p, 'tavern');
      },
    },
  ]);
}

/** Study at a research desk. */
export function jobResearch(sim, p) {
  const { world } = sim;
  if (!ensureProject(sim)) return null;
  const bench = nearestBuilding(world, p, (b) => b.built && BUILDINGS[b.type].research && !world.isReserved('research:' + b.id, p.id));
  if (!bench) return null;
  world.reserve('research:' + bench.id, p.id);
  return makeJob('research', 'Studying', [
    { k: 'goto', tile: world.entrance(bench), adj: true },
    {
      k: 'work', ticks: 240, skill: 'social',
      onTick: () => {
        addResearch(sim, researchRate(p) * 0.04 * (sim.artifacts?.includes('starchart') ? 1.25 : 1) * wonderEffects.research(sim));
        return RUNNING;
      },
      done: () => gainSkill(p, 'crafting', 0.5),
    },
  ]);
}

/** Fish from a boat on the grounds if one is free, otherwise from the shore. */
export function jobFish(sim, p) {
  const { world } = sim;
  const sea = jobSeaFish(sim, p);
  if (sea) return sea;
  const r = findPath(world, hereOf(world, p), {
    match: (i) => {
      if (world.terrain[i] <= T.WATER || world.isReserved('fish:' + i, p.id)) return false;
      const x = world.tx(i), y = world.ty(i);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (world.inBounds(x + dx, y + dy) && world.terrain[world.idx(x + dx, y + dy)] <= T.WATER) return true;
      }
      return false;
    },
    maxNodes: 5000,
  });
  if (!r) return null;
  world.reserve('fish:' + r.end, p.id);
  return makeJob('fish', 'Fishing', [
    { k: 'goto', tile: r.end },
    {
      k: 'work', ticks: 200,
      done: () => {
        const fishy = (BIOMES[sim.options.biome] ?? BIOMES.temperate).fish;
        const catchQ = Math.max(0, Math.round((sim.rng.range(0.5, 2.5) + p.skills.farming * 0.12 + (sim.season === 3 ? -1 : 0)) * fishy));
        if (catchQ > 0) p.carry = { type: 'fish', qty: catchQ };
      },
    },
    { k: 'deliver' },
  ]);
}

export function jobWander(sim, p, radius = 6, label = 'Wandering') {
  const tile = randomNearbyTile(sim, p.x, p.y, radius);
  if (tile == null) return makeJob('idle', 'Idle', [{ k: 'work', ticks: 30 }]);
  return makeJob('wander', label, [{ k: 'goto', tile }, { k: 'work', ticks: sim.rng.int(20, 80) }]);
}

export function randomNearbyTile(sim, x, y, r) {
  const { world, rng } = sim;
  for (let k = 0; k < 20; k++) {
    const tx = x + rng.int(-r, r), ty = y + rng.int(-r, r);
    if (!world.inBounds(tx, ty)) continue;
    const i = world.idx(tx, ty);
    if (world.passable(i) && world.fire[i] <= 0) return i;
  }
  return null;
}

export function jobFirefight(sim, p) {
  const { world } = sim;
  const c = world.center;
  const r = findPath(world, hereOf(world, p), {
    match: (i) => {
      const x = world.tx(i), y = world.ty(i);
      if (world.fire[i] > 0) return false;
      if (cheb(x, y, c.x, c.y) > 22) return false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!world.inBounds(x + dx, y + dy)) continue;
        const j = world.idx(x + dx, y + dy);
        if (world.fire[j] > 0 && !world.isReserved('fire:' + j, p.id)) return true;
      }
      return false;
    },
    maxNodes: 4000,
  });
  if (!r) return null;
  const x = world.tx(r.end), y = world.ty(r.end);
  const wellNear = world.buildingsOf('well').some((b) => b.built && cheb(b.x, b.y, x, y) <= 12);
  let fireTile = -1;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!world.inBounds(x + dx, y + dy)) continue;
    const j = world.idx(x + dx, y + dy);
    if (world.fire[j] > 0) fireTile = j;
  }
  if (fireTile < 0) return null;
  world.reserve('fire:' + fireTile, p.id);
  return makeJob('firefight', 'Beating out flames', [
    { k: 'goto', tile: r.end },
    {
      k: 'work',
      onTick: () => {
        world.fire[fireTile] -= 0.02 * (1 + p.skills.construction * 0.03) * (wellNear ? 2 : 1);
        if (world.fire[fireTile] <= 0) {
          world.fire[fireTile] = 0;
          return DONE;
        }
        return RUNNING;
      },
    },
  ]);
}

export function jobFight(sim, p, enemy) {
  sim.world.reserve('fightc:' + p.id, p.id);
  const ranged = p.gear.bow ? 6 : p.gear.weapon ? 3 : 1;
  return makeJob('fight', `Fighting ${enemy.first ?? enemy.name}`, [{ k: 'attack', target: enemy.id, range: ranged, timeout: 600 }], { targetPawn: enemy.id, combat: true });
}

export function jobFlee(sim, p, from) {
  const { world } = sim;
  // run toward the far side of the colony, away from the threat
  const dx = p.x - from.x, dy = p.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const tx = Math.round(p.x + (dx / len) * 12), ty = Math.round(p.y + (dy / len) * 12);
  let tile = null;
  for (let k = 0; k < 10 && tile == null; k++) {
    const x = Math.max(0, Math.min(world.w - 1, tx + sim.rng.int(-3, 3)));
    const y = Math.max(0, Math.min(world.h - 1, ty + sim.rng.int(-3, 3)));
    if (world.passable(world.idx(x, y))) tile = world.idx(x, y);
  }
  if (tile == null) return null;
  return makeJob('flee', 'Fleeing', [{ k: 'goto', tile, maxNodes: 3000 }], { combat: true });
}

export { TOILS };
