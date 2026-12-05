// Seas and rivers: docks and fishing boats, fishing grounds, squalls, the lighthouse, trade by
// water (barges and sea voyages), raiders who land on the beach, and the Leviathan.
// A boat is crewed by one settler: while aboard (`p.boat`), the settler paths over water.
import { TICKS_PER_HOUR, TICKS_PER_DAY, T, SPECIES, BUILDINGS } from './defs.js';
import { wonderEffects } from './wonders.js';
import { DIRS4, DIRS8 } from './world.js';
import { findPath } from './path.js';
import { makeJob, nearestStorage, takeFromStorageToils, hereOf, cheb, nearestBuilding } from './jobs.js';
import { addThought, damage, kill, gainSkill, makeAnimal } from './pawn.js';
import { knows } from './tech.js';
import { setWeather } from './environment.js';
import { biomeOf } from './catastrophes.js';
import { makeNoise, RNG } from './rng.js';

export const BOAT_COST = 30;
export const MAX_FISH = 90;
const BOAT_NAMES = ['Gull', 'Heron', 'Otter', 'Tern', 'Pike', 'Swan', 'Cormorant', 'Salmon', 'Kestrel', 'Seal', 'Petrel', 'Grayling'];

export function makeSeas() {
  return { boats: [], nextBoat: 1, squall: null, built: 0, lost: 0, catch: 0, voyages: 0, deep: 0 };
}

const isWater = (world, i) => world.terrain[i] <= T.WATER;

// ------------------------------------------------------------------ fishing grounds

/** Seed the fish stocks of every deep-water tile. Shoals gather where the noise runs high. */
export function initFish(sim) {
  const { world } = sim;
  // a stream of its own, so the fish never shift the world's other dice
  const noise = makeNoise(new RNG((sim.seed ^ 0x9e3779b9) >>> 0).int(1, 1e9));
  if (!world.fish || world.fish.length !== world.w * world.h) world.fish = new Uint8Array(world.w * world.h);
  let deep = 0;
  for (let i = 0; i < world.fish.length; i++) {
    if (world.terrain[i] !== T.DEEP) {
      world.fish[i] = 0;
      continue;
    }
    deep++;
    const v = noise((world.tx(i) / world.w) * 6, (world.ty(i) / world.h) * 6, 3);
    world.fish[i] = Math.round(20 + Math.max(0, Math.min(1, v)) * 70);
  }
  sim.seas.deep = deep;
}

function countDeep(world) {
  let n = 0;
  for (let i = 0; i < world.terrain.length; i++) if (world.terrain[i] === T.DEEP) n++;
  return n;
}

/** Fish come back to the grounds a little every day. */
function regrowFish(sim) {
  const { world } = sim;
  if (!world.fish) return;
  const winter = sim.season === 3;
  for (let i = 0; i < world.fish.length; i++) {
    if (world.terrain[i] !== T.DEEP) continue;
    if (world.fish[i] < MAX_FISH) world.fish[i] = Math.min(MAX_FISH, world.fish[i] + (winter ? 1 : 3));
  }
}

// ------------------------------------------------------------------ docks

/** The water tile a dock's boats are moored at, or -1. */
export function berthOf(world, b) {
  let best = -1, bd = Infinity;
  for (let yy = b.y - 1; yy <= b.y + b.h; yy++) {
    for (let xx = b.x - 1; xx <= b.x + b.w; xx++) {
      if (!world.inBounds(xx, yy)) continue;
      const i = world.idx(xx, yy);
      if (!isWater(world, i)) continue;
      const d = world.terrain[i] === T.DEEP ? 0 : 1;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  }
  return best;
}

/** The dock tile next to the berth, where settlers step aboard. */
export function quayOf(world, b) {
  const berth = berthOf(world, b);
  if (berth < 0) return world.entrance(b);
  const bx = world.tx(berth), by = world.ty(berth);
  let best = world.entrance(b), bd = Infinity;
  for (const i of world.buildingTiles(b)) {
    const d = cheb(world.tx(i), world.ty(i), bx, by);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Enough deep water reachable from this tile for boats to be worth building. */
export function openWater(world, start, need = 40) {
  const seen = new Set([start]);
  const queue = [start];
  let deep = 0;
  for (let q = 0; q < queue.length && q < 900; q++) {
    const i = queue[q];
    if (world.terrain[i] === T.DEEP && ++deep >= need) return true;
    const x = world.tx(i), y = world.ty(i);
    for (const [dx, dy] of DIRS4) {
      if (!world.inBounds(x + dx, y + dy)) continue;
      const j = world.idx(x + dx, y + dy);
      if (!seen.has(j) && isWater(world, j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  return false;
}

/** A shore site for a dock: land that touches open water, as near the colony as can be found. */
export function findDockSite(sim, type = 'dock', maxR = 34) {
  const { world } = sim;
  const { x: cx, y: cy } = world.center;
  const d = BUILDINGS[type];
  for (let r = 3; r < maxR; r++) {
    const cands = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx, y = cy + dy;
        if (!world.canPlace(type, x, y, 0)) continue;
        const berth = berthOf(world, { x, y, w: d.w, h: d.h });
        if (berth < 0 || !openWater(world, berth)) continue;
        cands.push({ x, y });
        if (cands.length >= 6) break;
      }
    }
    // the settlers must be able to walk there (not on the far bank of the river)
    const home = world.idx(cx, cy);
    const ok = cands.filter((c) => findPath(world, home, { goal: world.idx(c.x, c.y), adjacent: true, maxNodes: 12000 }));
    // the nearest good site (no dice: asking where the harbour could go must not change fate)
    if (ok.length) return ok[0];
  }
  return null;
}

/** Is there open water anywhere near enough to the colony for a harbour? Cached per game. */
export function hasCoast(sim) {
  if (sim.seas.coastal == null) sim.seas.coastal = !!findDockSite(sim);
  return sim.seas.coastal;
}

export function docks(world) {
  return world.buildingsOf('dock').filter((b) => berthOf(world, b) >= 0);
}

export function boatOf(sim, p) {
  return p.boat != null ? sim.seas.boats.find((b) => b.id === p.boat) ?? null : null;
}

export function boatsAtSea(sim) {
  return sim.seas.boats.filter((b) => b.state === 'out');
}

// ------------------------------------------------------------------ boats

function addBoat(sim, dock) {
  const s = sim.seas;
  const used = new Set(s.boats.map((b) => b.name));
  const name = BOAT_NAMES.find((n) => !used.has(n)) ?? `Boat ${s.nextBoat}`;
  const boat = { id: s.nextBoat++, name, dock: dock.id, crew: null, state: 'docked', away: 0 };
  s.boats.push(boat);
  s.built++;
  return boat;
}

export function wantBoat(sim) {
  if (!knows(sim, 'boats')) return null;
  const { world } = sim;
  const ds = docks(world).filter((b) => b.built);
  if (!ds.length) return null;
  const want = Math.min(ds.length * 2, Math.max(1, Math.ceil((sim.colony.pop ?? 0) / 5)), 4);
  if (sim.seas.boats.length >= want) return null;
  if ((world.inventory.wood ?? 0) < BOAT_COST + 15) return null;
  return ds.find((b) => !world.isReserved('boatyard:' + b.id)) ?? null;
}

/** Build a fishing boat at the dock. */
export function jobBuildBoat(sim, p) {
  const { world } = sim;
  const dock = wantBoat(sim);
  if (!dock || world.isReserved('boatyard:' + dock.id, p.id)) return null;
  const storage = nearestStorage(world, p);
  if (!storage) return null;
  world.reserve('boatyard:' + dock.id, p.id);
  return makeJob('boatbuild', 'Building a boat', [
    ...takeFromStorageToils(sim, p, storage, 'wood', BOAT_COST),
    { k: 'goto', tile: quayOf(world, dock), adj: true },
    { k: 'act', fn: () => { p.carry = null; } },
    {
      k: 'work', ticks: 420, skill: 'construction',
      done: () => {
        if (!world.buildings.has(dock.id)) return false;
        const boat = addBoat(sim, dock);
        sim.log(`${p.first} has built a fishing boat, the ${boat.name}. It rides at the dock.`, 'good', p.id);
        gainSkill(p, 'construction', 0.6);
        sim.onBoatBuilt?.(boat);
      },
    },
  ]);
}

function board(sim, p, boat, berth) {
  const { world } = sim;
  if (boat.crew != null && boat.crew !== p.id) return false;
  boat.crew = p.id;
  boat.state = 'out';
  p.boat = boat.id;
  p.px = p.x; p.py = p.y;
  p.x = world.tx(berth); p.y = world.ty(berth);
  p.path = null;
  return true;
}

/** Step ashore at the boat's dock (or the nearest land, if the dock is gone). */
export function disembark(sim, p, boat) {
  const { world } = sim;
  const dock = boat ? world.buildings.get(boat.dock) : null;
  const land = dock ? quayOf(world, dock) : nearestLand(world, world.idx(p.x, p.y), world.idx(world.center.x, world.center.y));
  if (boat) {
    boat.crew = null;
    boat.state = dock ? 'docked' : 'adrift';
  }
  p.boat = null;
  if (land >= 0) {
    p.px = p.x; p.py = p.y;
    p.x = world.tx(land); p.y = world.ty(land);
  }
  p.path = null;
}

/** The nearest dry land; given `home`, the nearest from which home can be reached on foot. */
export function nearestLand(world, start, home = -1) {
  const seen = new Set([start]);
  const queue = [start];
  let first = -1, tries = 0;
  for (let q = 0; q < queue.length && q < 6000; q++) {
    const i = queue[q];
    if (world.passable(i) && !isWater(world, i)) {
      if (home < 0) return i;
      if (first < 0) first = i;
      if (findPath(world, i, { goal: home, adjacent: true, maxNodes: 9000 })) return i;
      if (++tries >= 6) return first;
      continue;
    }
    const x = world.tx(i), y = world.ty(i);
    for (const [dx, dy] of DIRS8) {
      if (!world.inBounds(x + dx, y + dy)) continue;
      const j = world.idx(x + dx, y + dy);
      if (!seen.has(j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  return first;
}

/** Take a boat out to the fishing grounds. Returns null if no boat is free or no ground is near. */
export function jobSeaFish(sim, p) {
  const { world } = sim;
  if (!knows(sim, 'boats') || sim.seas.squall || p.child) return null;
  const boat = sim.seas.boats.find((b) => b.state === 'docked' && b.crew == null && !world.isReserved('boat:' + b.id, p.id) && world.buildings.get(b.dock)?.built);
  if (!boat) return null;
  const dock = world.buildings.get(boat.dock);
  const berth = berthOf(world, dock);
  if (berth < 0) return null;
  const ground = findPath(world, berth, {
    water: true,
    maxNodes: 3500,
    match: (i) => world.terrain[i] === T.DEEP && world.fish[i] >= 30 && !world.isReserved('ground:' + i, p.id) && cheb(world.tx(i), world.ty(i), world.tx(berth), world.ty(berth)) >= 3,
  });
  if (!ground) return null;
  world.reserve('boat:' + boat.id, p.id);
  world.reserve('ground:' + ground.end, p.id);
  return makeJob('seafish', `Fishing aboard the ${boat.name}`, [
    { k: 'goto', tile: quayOf(world, dock), adj: true },
    { k: 'act', fn: () => board(sim, p, boat, berth) },
    { k: 'goto', tile: ground.end, maxNodes: 4000 },
    {
      k: 'work', ticks: 260, skill: 'farming',
      done: () => {
        const here = hereOf(world, p);
        const stock = world.fish[here] ?? 0;
        const fishy = biomeOf(sim).fish;
        const q = Math.max(1, Math.round((sim.rng.range(3, 6) + p.skills.farming * 0.2 + (sim.season === 3 ? -1.5 : 0)) * fishy * Math.min(1, stock / 55)));
        p.carry = { type: 'fish', qty: q };
        sim.seas.catch += q;
        // the shoal thins where the nets were cast
        const x = world.tx(here), y = world.ty(here);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!world.inBounds(x + dx, y + dy)) continue;
          const j = world.idx(x + dx, y + dy);
          if (world.fish[j]) world.fish[j] = Math.max(0, world.fish[j] - (dx || dy ? 4 : 12));
        }
        gainSkill(p, 'farming', 0.3);
      },
    },
    { k: 'goto', tile: berth, maxNodes: 4000 },
    { k: 'act', fn: () => disembark(sim, p, boat) },
    { k: 'deliver' },
  ]);
}

/** A settler left afloat (their job was cut short) rows back to the dock. */
export function jobRowHome(sim, p) {
  const { world } = sim;
  const boat = boatOf(sim, p);
  const dock = boat ? world.buildings.get(boat.dock) : null;
  const berth = dock ? berthOf(world, dock) : -1;
  const here = hereOf(world, p);
  if (berth >= 0 && (here === berth || findPath(world, here, { goal: berth, water: true, maxNodes: 4000 }))) {
    return makeJob('rowhome', boat ? `Rowing the ${boat.name} home` : 'Rowing home', [
      { k: 'goto', tile: berth, maxNodes: 4000 },
      { k: 'act', fn: () => disembark(sim, p, boat) },
      { k: 'deliver' },
    ]);
  }
  // no way back to the dock: the current carries them to the nearest shore
  disembark(sim, p, boat);
  if (boat) {
    sim.seas.boats = sim.seas.boats.filter((b) => b !== boat);
    sim.log(`${p.first} cannot bring the ${boat.name} home and leaves it on a far shore.`, 'info', p.id);
  }
  return null;
}

// ------------------------------------------------------------------ squalls

/** A squall blows in off the water. */
export function startSquall(sim, hours = null) {
  const { rng, world } = sim;
  if (!sim.seas.deep) return 'There is no open water for a squall to rage over.';
  const h = hours ?? rng.int(8, 14);
  sim.seas.squall = { until: sim.tick + h * TICKS_PER_HOUR, capsized: 0 };
  // a squall is wind and water; in the cold it comes as driving snow, not a killing blizzard
  setWeather(sim, sim.env.temperature < 0 ? 'snow' : 'storm', h);
  sim.env.wind = { x: rng.chance(0.5) ? 1 : -1, y: rng.int(-1, 1) };
  const out = boatsAtSea(sim);
  const lighthouse = world.buildingsOf('lighthouse').some((b) => b.built);
  sim.log(`A squall blows in off the water!${out.length ? ` ${out.length === 1 ? 'A boat is' : `${out.length} boats are`} still out.` : ''}`, 'bad');
  if (out.length && lighthouse) sim.log('The lighthouse flashes its warning, and the boats make for harbour.', 'info');
  // warned or not, the crews turn for home
  for (const b of out) {
    const p = world.getPawn(b.crew);
    if (p && p.job && p.job.type === 'seafish') sim.endJob(p, 'interrupted');
  }
  // the waves batter the docks and scatter the shoals
  for (const d of world.buildingsOf('dock', false)) {
    d.hp -= rng.int(4, 14);
    if (d.hp <= 0) sim.destroyBuilding(d, 'smashed by the waves');
  }
  for (let i = 0; i < world.fish.length; i++) if (world.fish[i] && rng.chance(0.3)) world.fish[i] = Math.round(world.fish[i] * 0.5);
  sim.stats.catastrophes = (sim.stats.catastrophes ?? 0) + 1;
  sim.stats.squalls = (sim.stats.squalls ?? 0) + 1;
  return null;
}

/** The boat goes down. The crew swims for it. */
export function capsize(sim, boat, cause = 'the squall') {
  const { world, rng } = sim;
  const p = boat.crew != null ? world.getPawn(boat.crew) : null;
  sim.seas.boats = sim.seas.boats.filter((b) => b !== boat);
  sim.seas.lost++;
  if (sim.seas.squall) sim.seas.squall.capsized++;
  if (!p || p.dead) {
    sim.log(`The ${boat.name} is lost to ${cause}.`, 'bad');
    return;
  }
  if (p.job) {
    p.carry = null;
    sim.endJob(p, 'interrupted');
  }
  p.boat = null;
  const land = nearestLand(world, world.idx(p.x, p.y), world.idx(world.center.x, world.center.y));
  const dist = land >= 0 ? cheb(p.x, p.y, world.tx(land), world.ty(land)) : 99;
  // a strong swimmer close to shore makes it; the cold and the distance take the rest
  const survive = 0.92 - dist * 0.035 - (sim.env.temperature < 5 ? 0.15 : 0) - (p.hp < 50 ? 0.2 : 0) + (p.skills.combat ?? 0) * 0.01;
  if (land >= 0 && rng.chance(survive)) {
    p.px = p.x; p.py = p.y;
    p.x = world.tx(land); p.y = world.ty(land);
    p.needs.warmth = Math.max(0, (p.needs.warmth ?? 1) - 0.35);
    damage(sim, p, rng.range(4, 12), 'nearly drowning', 'blunt');
    addThought(sim, p, 'shipwrecked');
    sim.log(`The ${boat.name} capsizes in ${cause}! ${p.first} swims ${dist > 8 ? 'a long, cold way ' : ''}to shore, half drowned.`, 'bad', p.id);
  } else {
    if (land >= 0) {
      p.x = world.tx(land); p.y = world.ty(land);
    }
    sim.log(`The ${boat.name} capsizes in ${cause}, and ${p.first} is lost beneath the waves.`, 'bad', p.id);
    kill(sim, p, 'drowning');
  }
}

function tickSquall(sim) {
  const s = sim.seas.squall;
  if (!s) return;
  const { world, rng } = sim;
  if (sim.tick >= s.until) {
    sim.seas.squall = null;
    sim.log(s.capsized ? 'The squall passes. The sea gives back only wreckage.' : 'The squall blows itself out, and the water stills.', s.capsized ? 'bad' : 'info');
    return;
  }
  if (sim.tick % 30 !== 0) return;
  const lighthouse = world.buildingsOf('lighthouse').some((b) => b.built);
  for (const b of boatsAtSea(sim)) {
    const p = world.getPawn(b.crew);
    const deep = p && world.terrain[world.idx(p.x, p.y)] === T.DEEP;
    if (rng.chance((deep ? 0.05 : 0.02) * (lighthouse ? 0.25 : 1) * wonderEffects.seaRisk(sim))) capsize(sim, b);
  }
}

// ------------------------------------------------------------------ voyages (market day)

/** On market day a boat may carry the goods to a distant neighbour for a better price. */
export function voyageBoat(sim) {
  if (!knows(sim, 'navigation') || sim.seas.squall) return null;
  return sim.seas.boats.find((b) => b.state === 'docked' && b.crew == null) ?? null;
}

export function sendVoyage(sim, boat, to) {
  boat.state = 'voyage';
  boat.away = sim.tick + Math.round(sim.rng.range(1, 2) * TICKS_PER_DAY);
  boat.to = to;
  sim.seas.voyages++;
}

function tickVoyages(sim) {
  for (const b of [...sim.seas.boats]) {
    if (b.state !== 'voyage' || sim.tick < b.away) continue;
    const dock = sim.world.buildings.get(b.dock);
    const lighthouse = sim.world.buildingsOf('lighthouse').some((x) => x.built);
    if (!dock || sim.rng.chance((lighthouse ? 0.03 : 0.07) * wonderEffects.seaRisk(sim))) {
      sim.seas.boats = sim.seas.boats.filter((x) => x !== b);
      sim.seas.lost++;
      sim.log(`The ${b.name} never comes home from ${b.to ?? 'its voyage'}. The sea has taken it.`, 'bad');
      continue;
    }
    b.state = 'docked';
    b.away = 0;
    sim.log(`The ${b.name} sails home from ${b.to ?? 'its voyage'}, low in the water with the goods.`, 'good');
  }
}

// ------------------------------------------------------------------ trade barges

/** Where a barge's merchants step ashore: beside a dock, if the colony has one. */
export function bargeLanding(sim) {
  const ds = docks(sim.world).filter((b) => b.built);
  if (!ds.length) return null;
  return quayOf(sim.world, sim.rng.pick(ds));
}

// ------------------------------------------------------------------ raiders from the sea

/** A beach a raiding party could row up to: sand or grass beside open water, with a way in. */
export function findBeach(sim) {
  const { world, rng } = sim;
  if ((sim.seas.deep ?? 0) < 200) return null;
  const c = world.idx(world.center.x, world.center.y);
  for (let k = 0; k < 400; k++) {
    const i = rng.int(0, world.w * world.h - 1);
    if (!world.passable(i) || isWater(world, i)) continue;
    const x = world.tx(i), y = world.ty(i);
    if (cheb(x, y, world.center.x, world.center.y) < 16) continue;
    let deep = false;
    for (const [dx, dy] of DIRS8) {
      if (world.inBounds(x + dx, y + dy) && world.terrain[world.idx(x + dx, y + dy)] === T.DEEP) deep = true;
    }
    if (!deep || !openWater(world, i, 60)) continue;
    if (findPath(world, i, { goal: c, adjacent: true, maxNodes: 30000 })) return i;
  }
  return null;
}

// ------------------------------------------------------------------ the Leviathan

/** Raise the Leviathan from the deep, far from the colony. */
export function spawnLeviathan(sim) {
  const { world, rng } = sim;
  if ((sim.seas.deep ?? 0) < 250) return null;
  let best = -1, bd = -1;
  for (let k = 0; k < 300; k++) {
    const i = rng.int(0, world.w * world.h - 1);
    if (world.terrain[i] !== T.DEEP || !openWater(world, i, 120)) continue;
    const d = cheb(world.tx(i), world.ty(i), world.center.x, world.center.y);
    if (d > bd && d < 60) {
      bd = d;
      best = i;
    }
  }
  if (best < 0) return null;
  const a = makeAnimal(sim, 'leviathan', world.tx(best), world.ty(best));
  a.home = { x: a.x, y: a.y };
  a.manhunter = true;
  a.leaveAt = sim.tick + rng.int(3, 5) * TICKS_PER_DAY;
  world.addPawn(a);
  return a;
}

/** The sea beast hunts boats and anyone standing at the water's edge; otherwise it circles. */
export function seaBeastJob(sim, a) {
  const { world, rng } = sim;
  if (a.leaving) {
    a.left = true;
    return null;
  }
  const target = world.pawns
    .filter((o) => !o.dead && !o.left && o.kind === 'human' && o.faction === 'colony' && !o.downed && (o.boat != null || nearWater(world, o.x, o.y)))
    .sort((x, y) => cheb(a.x, a.y, x.x, x.y) - cheb(a.x, a.y, y.x, y.y))[0];
  if (target && cheb(a.x, a.y, target.x, target.y) < 30 && !(a.unreachable?.[target.id] > sim.tick)) {
    const r = findPath(world, hereOf(world, a), { goal: world.idx(target.x, target.y), adjacent: true, water: true, maxNodes: 3000 });
    if (r) return makeJob('hunt', 'Hunting', [{ k: 'attack', target: target.id, timeout: 600 }], { combat: true });
    a.unreachable = { ...(a.unreachable ?? {}), [target.id]: sim.tick + 6 * TICKS_PER_HOUR };
  }
  for (let k = 0; k < 20; k++) {
    const x = a.x + rng.int(-10, 10), y = a.y + rng.int(-10, 10);
    if (world.inBounds(x, y) && world.terrain[world.idx(x, y)] === T.DEEP) {
      return makeJob('wander', 'Circling', [{ k: 'goto', tile: world.idx(x, y) }, { k: 'work', ticks: rng.int(30, 90) }]);
    }
  }
  return makeJob('idle', 'Lurking', [{ k: 'work', ticks: 60 }]);
}

function nearWater(world, x, y) {
  for (const [dx, dy] of DIRS8) {
    if (world.inBounds(x + dx, y + dy) && world.terrain[world.idx(x + dx, y + dy)] === T.DEEP) return true;
  }
  return false;
}

function tickLeviathan(sim) {
  if (sim.tick % 10 !== 0) return;
  const { world, rng } = sim;
  for (const a of world.pawns) {
    if (a.dead || a.left || !SPECIES[a.species]?.swims) continue;
    // it rams any boat that comes close
    for (const b of boatsAtSea(sim)) {
      const p = world.getPawn(b.crew);
      if (p && cheb(p.x, p.y, a.x, a.y) <= 1 && rng.chance(0.08)) capsize(sim, b, 'the jaws of the Leviathan');
    }
  }
}

// ------------------------------------------------------------------ daily and tick

export function tickSeas(sim) {
  tickSquall(sim);
  tickLeviathan(sim);
  if (sim.tick % 60 === 0) tickVoyages(sim);
  if (sim.tick % 120 === 0) tendBoats(sim);
}

/** Boats whose crew died or vanished drift home empty; downed crews are carried ashore. */
function tendBoats(sim) {
  const { world } = sim;
  for (const b of [...sim.seas.boats]) {
    if (b.state !== 'out') continue;
    const p = b.crew != null ? world.getPawn(b.crew) : null;
    if (!p || p.dead || p.left || p.boat !== b.id) {
      if (p && p.boat === b.id) p.boat = null;
      b.crew = null;
      b.state = world.buildings.has(b.dock) ? 'docked' : 'adrift';
      if (b.state === 'docked') sim.log(`The ${b.name} drifts back to the dock with no one aboard.`, 'bad');
      continue;
    }
    if (p.downed) {
      disembark(sim, p, b);
      sim.log(`The current carries the ${b.name} to shore with ${p.first} senseless in the bottom.`, 'bad', p.id);
    }
  }
  sim.seas.boats = sim.seas.boats.filter((b) => b.state !== 'adrift');
}

export function dailySeas(sim) {
  regrowFish(sim);
  if (!sim.seas.deep) sim.seas.deep = countDeep(sim.world);
}
