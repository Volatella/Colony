// Walls that grow from need. A colony that has known only peace never builds one. After raids,
// after settlers or herds are lost to raiders and wolves, or when the council says so, the
// settlers resolve to wall the village. They trace a ring a few tiles beyond their buildings,
// set gates where their feet already wear paths, and raise the palisade a few stakes at a
// time, starting on the side the trouble came from. Wood runs short and gaps are left; raiders
// hack through and gaps are made; in the Bronze Age the most-battered stretches are rebuilt in
// stone. A wall that holds becomes a tale.
import { BUILDINGS, TERRAIN, TICKS_PER_DAY } from './defs.js';
import { addDeed } from './legacy.js';

const MIN_R = 7, MAX_R = 13;
const AT_ONCE = 2; // segments under construction at any time

export function makeDefence() {
  return { want: null, reason: null, ring: [], gates: [], r: 0, cx: 0, cy: 0, breaches: 0, held: 0, upgraded: 0 };
}

/** Why the colony wants a wall now, or null. Read from what it has lived through. */
export function wallReason(sim) {
  const s = sim.stats;
  if ((s.slainByFoes ?? 0) >= 1) return (s.slainByFoesLast ?? 'raiders') === 'wolves' ? 'wolves took one of their own' : 'raiders killed one of their own';
  if ((s.raids ?? 0) >= 2) return `raiders have come ${s.raids} times`;
  if ((s.livestockLost ?? 0) >= 2) return 'wolves have been at the herds';
  return null;
}

/** The colony resolves to build a wall (from need, or the council's vote). */
export function wantWalls(sim, reason) {
  const D = sim.defence;
  if (D.want) return false;
  D.want = sim.tick;
  D.reason = reason;
  planRing(sim);
  sim.log(`The settlers resolve to wall the village, for ${reason}. They mark out a ring of stakes.`, 'info');
  return true;
}

/** Trace the ring: a circle a few tiles beyond the outermost building. */
export function planRing(sim) {
  const { world } = sim;
  const D = sim.defence;
  const c = world.center;
  let reach = 4;
  for (const b of world.buildings.values()) {
    const d = BUILDINGS[b.type];
    if (d.defence || b.type === 'grave' || b.type === 'barricade' || d.coastal) continue;
    for (const [x, y] of [[b.x, b.y], [b.x + b.w - 1, b.y + b.h - 1], [b.x, b.y + b.h - 1], [b.x + b.w - 1, b.y]]) reach = Math.max(reach, Math.hypot(x - c.x, y - c.y));
  }
  // the ring must close inside the known world
  const room = Math.min(c.x, c.y, world.w - 1 - c.x, world.h - 1 - c.y) - 1;
  const want = Math.max(Math.min(MIN_R, room), Math.min(MAX_R, room, Math.ceil(reach) + 2));
  // the line is walked out so it runs between the houses, not through them
  let ring = null, r = want, fewest = Infinity;
  for (const cand of [want, want + 1, want - 1, want + 2, want - 2]) {
    if (cand < 4 || cand > Math.min(MAX_R, room)) continue;
    const tiles = ringTiles(world, c, cand);
    const through = tiles.filter((i) => world.buildingAt[i] >= 0).length;
    if (through < fewest) {
      fewest = through;
      ring = tiles;
      r = cand;
    }
    if (!through) break;
  }
  ring ??= ringTiles(world, c, want);
  // the side the trouble came from is walled first
  const from = sim.lastRaidFrom ?? { x: c.x + 10, y: c.y };
  const toward = Math.atan2(from.y - c.y, from.x - c.x);
  const angle = (i) => {
    const a = Math.atan2(world.ty(i) - c.y, world.tx(i) - c.x) - toward;
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  };
  ring.sort((a, b) => angle(a) - angle(b) || a - b);
  // gates where feet already go: the most-walked ring tile in each quarter
  const gates = [];
  for (let q = 0; q < 4; q++) {
    const arc = ring.filter((i) => {
      const a = Math.atan2(world.ty(i) - c.y, world.tx(i) - c.x);
      return Math.floor(((a + Math.PI * 1.25) % (Math.PI * 2)) / (Math.PI / 2)) === q;
    });
    if (!arc.length) continue;
    const best = [...arc].sort((a, b) => world.wear[b] + world.foot[b] - world.wear[a] - world.foot[a] || a - b)[0];
    gates.push(best);
  }
  Object.assign(D, { ring, gates, r, cx: c.x, cy: c.y });
  world.ringTiles = new Set(ring);
  world.syncWalls();
}

function ringTiles(world, c, r) {
  const ring = [];
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    for (let dx = -r - 1; dx <= r + 1; dx++) {
      if (Math.round(Math.hypot(dx, dy)) !== r) continue;
      const x = c.x + dx, y = c.y + dy;
      if (!world.inBounds(x, y)) continue;
      const i = world.idx(x, y);
      // rock and deep water are walls already; stakes can be driven into shallows and marsh
      if (!TERRAIN[world.terrain[i]].passable) continue;
      ring.push(i);
    }
  }
  return ring;
}

function segmentAt(world, i) {
  const id = world.buildingAt[i];
  if (id < 0) return null;
  const b = world.buildings.get(id);
  return b && BUILDINGS[b.type].defence ? b : null;
}

/** How far along the ring is: built segments, sites, and open gaps. */
export function ringStatus(sim) {
  const D = sim.defence;
  const { world } = sim;
  let built = 0, rising = 0, gaps = 0, gates = 0, stone = 0;
  for (const i of D.ring) {
    const b = segmentAt(world, i);
    if (!b && world.buildingAt[i] >= 0) continue; // a house stands in the line
    if (!b) gaps++;
    else if (!b.built) rising++;
    else {
      built++;
      if (b.type === 'gate') gates++;
      if (b.type === 'stonewall') stone++;
    }
  }
  return { built, rising, gaps, gates, stone, total: built + rising + gaps };
}

/** Planner hook: lay a few more stakes, gates first; rebuild breaches; upgrade to stone. */
export function planWalls(sim) {
  const D = sim.defence;
  if (!D?.want || !D.ring.length) return false;
  const { world } = sim;
  // only hands and wood the colony can spare: a hungry village leaves its wall half-built
  if ((sim.colony.foodDays ?? 0) < 5 || (sim.colony.pop ?? 0) < 4) return false;
  // in harvest and winter the hands go to the fields and the woodpile, unless the stores are full
  if (sim.season >= 2 && (sim.colony.foodDays ?? 0) < 20) return false;
  const sites = D.ring.filter((i) => segmentAt(world, i) && !segmentAt(world, i).built).length;
  if (sites >= AT_ONCE) return false;
  const inv = world.inventory;
  let placed = 0;
  // gates first, so no one is ever shut out
  for (const i of D.gates) {
    if (placed + sites >= AT_ONCE) break;
    if (segmentAt(world, i) || inv.wood < 12) continue;
    if (put(sim, 'gate', i)) placed++;
  }
  if (D.gates.some((i) => !segmentAt(world, i))) return placed > 0;
  for (const i of D.ring) {
    if (placed + sites >= AT_ONCE || inv.wood < 40) break;
    if (segmentAt(world, i)) continue;
    if (put(sim, 'palisade', i)) placed++;
  }
  if (placed) return true;
  // the ring is whole: in the age of masonry, the most battered stakes are rebuilt in stone
  if (sim.tech.known.includes('masonry') && inv.stone >= 40 && !sites) {
    const old = D.ring.map((i) => segmentAt(world, i)).filter((b) => b && b.built && b.type === 'palisade')
      .sort((a, b) => (b.hits ?? 0) - (a.hits ?? 0) || a.id - b.id)[0];
    if (old) {
      const i = world.idx(old.x, old.y);
      world.removeBuilding(old);
      put(sim, 'stonewall', i);
      if (!D.upgraded++) sim.log('The settlers begin to rebuild the palisade in stone, stretch by stretch.', 'info');
      return true;
    }
  }
  return false;
}

function put(sim, type, i) {
  const { world } = sim;
  if (world.buildingAt[i] >= 0 || world.fire[i] > 0) return null;
  // a wall may run over a field; the crop there is lost
  if (world.farm[i]) {
    world.farm[i] = 0;
    sim.farmTiles.delete(i);
  }
  const b = world.placeBuilding(type, world.tx(i), world.ty(i), false);
  b.priority = type === 'gate' ? 6 : 8;
  return b;
}

export function onWallBuilt(sim, b) {
  sim.world.syncWalls();
  const D = sim.defence;
  if (!D?.want) return;
  const st = ringStatus(sim);
  if (!D.closed && st.gaps === 0 && st.rising === 0) {
    D.closed = sim.tick;
    sim.log(`The last stake is driven home: a wall now rings ${sim.colonyName}, with ${st.gates} gate${st.gates === 1 ? '' : 's'}.`, 'good');
  }
}

/** A raider batters a wall: returns true when it gives way. */
export function batter(sim, b, p, dmg) {
  b.hp -= dmg * (b.type === 'stonewall' ? 0.3 : 1);
  b.hits = (b.hits ?? 0) + 1;
  const raid = sim.raids.find((r) => r.members.includes(p.id));
  if (raid) raid.wallHits = (raid.wallHits ?? 0) + 1;
  if (b.hp > 0) return false;
  const D = sim.defence;
  D.breaches++;
  if (raid) raid.breached = true;
  sim.destroyBuilding(b, `broken through by ${p.first} of ${raid?.gang ?? 'the raiders'}`);
  return true;
}

/** Daily: resolve to build when need is felt; keep the ring's plan in step; tell of walls that held. */
export function dailyWalls(sim) {
  const D = sim.defence;
  if (!D.want) {
    const why = wallReason(sim);
    if (why) wantWalls(sim, why);
    return;
  }
}

/** When a raid ends against a wall that held, it is remembered. */
export function raidEnded(sim, raid) {
  const D = sim.defence;
  if (!D?.want || !raid.wallHits || raid.breached) return;
  D.held++;
  const defenders = sim.world.colonists().filter((p) => !p.child && !p.dead);
  for (const p of defenders) addDeed(sim, p, 'Held the wall against the raiders', 2);
  sim.log(`The wall held. ${capitalize(raid.gang)} hacked at it for hours and went away with nothing.`, 'good');
  const L = sim.lore;
  if (L && !L.myths.some((m) => m.title === 'The Night the Wall Held')) {
    L.myths.push({ id: L.nextMyth++, kind: 'hero', title: 'The Night the Wall Held', text: `${capitalize(raid.gang)} broke themselves on the wall of ${sim.colonyName} in Year ${sim.year}.`, day: sim.day, doy: 0, tellings: 0, believers: 0, hero: null });
  }
}

export function wallMood(sim, p, add) {
  const D = sim.defence;
  if (!D?.closed || p.faction !== 'colony') return;
  if (p.fear > 25) add('Safe behind the walls', 3);
  else if (sim.tick - D.closed < 10 * TICKS_PER_DAY) add('Proud of our wall', 2);
}

const capitalize = (s) => s[0].toUpperCase() + s.slice(1);

/**
 * A raider with no way in hacks at the wall: the nearest finished segment, gates first (they
 * are weaker). Returns a job, or null when the way is open. Checked at most every 90 ticks.
 */
export function siegeJob(sim, r, { makeJob, findPath, hereOf, RUNNING, DONE, FAIL }) {
  const { world } = sim;
  if (!world.wallCount || !sim.defence?.ring.length) return null;
  if (!(r.siegeCheck > sim.tick)) {
    r.siegeCheck = sim.tick + 90;
    const c = world.center;
    r.siegeBlocked = !findPath(world, hereOf(world, r), { goal: world.idx(c.x, c.y), adjacent: true, maxNodes: 6000, mover: r });
  }
  if (!r.siegeBlocked) return null;
  let best = null, bd = Infinity;
  for (const i of sim.defence.ring) {
    const b = segmentAt(world, i);
    if (!b || !b.built) continue;
    const d = Math.hypot(b.x - r.x, b.y - r.y) - (b.type === 'gate' ? 4 : 0) + (b.type === 'stonewall' ? 6 : 0);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  if (!best) return null;
  const tile = world.idx(best.x, best.y);
  const dmg = r.gear.weapon ? 0.25 : 0.15;
  return makeJob('breach', `Hacking at the ${BUILDINGS[best.type].name.toLowerCase()}`, [
    { k: 'goto', tile, adj: true, maxNodes: 4000 },
    {
      k: 'work', ticks: 300,
      onTick: () => {
        if (!world.buildings.has(best.id)) return DONE;
        if (batter(sim, best, r, dmg)) {
          r.siegeCheck = 0;
          return DONE;
        }
        return RUNNING;
      },
      done: () => {
        if (BUILDINGS[best.type]?.flammable && world.buildings.has(best.id) && sim.rng.chance(0.1)) sim.ignite(tile, 0.6);
      },
    },
  ], { combat: true });
}
