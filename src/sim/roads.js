// Roads that no one planned. Every step a settler takes wears the ground a little; each night
// the wear fades a little. Where feet keep going, the grass gives up and a trodden path
// appears; where they stop, it grows back. Once masonry is known, settlers with nothing better to
// do lay flat stones along the busiest paths, a few at a time, so the paved road starts by the
// stores and creeps outward. Daughter villages walk those roads home: every week or two a
// caravan of kin comes with news and gifts.
import { TERRAIN, T, TICKS_PER_DAY } from './defs.js';
import { statusOf, changeAttitude } from './factions.js';
import { addThought } from './pawn.js';

export const WEAR_FADE = 0.9; // wear kept from one day to the next
export const PATH_AT = 14; // wear at which a trodden path appears (about 1.4 steps a day)
export const PATH_GONE = 5; // wear below which an unpaved path grows over
const PATHS_FROM_DAY = 13; // a season of feet before the first path shows
const PAVE_STONE = 1;
const PAVE_WORK = 90;

export function makeRoads() {
  return { first: null, paths: 0, paved: 0, pave: [], firstPaved: null, kin: 0 };
}

function canPath(world, i) {
  const t = world.terrain[i];
  return TERRAIN[t].passable && t !== T.WATER && t !== T.DEEP && !world.farm[i] && world.buildingAt[i] < 0;
}

/** Daily: wear fades and is added to; paths form and grow over; paving candidates; kin caravans. */
export function dailyRoads(sim) {
  const { world } = sim;
  const R = sim.roads;
  const { foot, wear, path } = world;
  const forming = sim.day >= PATHS_FROM_DAY;
  let formed = 0;
  for (let i = 0; i < wear.length; i++) {
    const f = foot[i];
    const w = wear[i];
    if (!f && !w) continue;
    wear[i] = w * WEAR_FADE + f;
    foot[i] = 0;
    if (!forming) continue;
    if (!path[i]) {
      if (wear[i] >= PATH_AT && canPath(world, i)) {
        path[i] = 1;
        formed++;
        world.dirty.add(i);
      }
    } else if (path[i] === 1 && (wear[i] < PATH_GONE || !canPath(world, i))) {
      path[i] = 0;
      world.dirty.add(i);
    }
  }
  if (forming) recount(sim);
  if (formed && R.first == null) {
    R.first = sim.tick;
    sim.log('Feet have worn the first paths between the houses, where the settlers walk most.', 'info');
  }
  // the busiest unpaved stretches, nearest the stores first, wait for stone
  R.pave = [];
  if (sim.tech.known.includes('masonry') && world.pathCount) {
    const store = storeTile(sim);
    const sx = world.tx(store), sy = world.ty(store);
    const cand = [];
    for (let i = 0; i < path.length; i++) {
      if (path[i] !== 1) continue;
      // paving grows outward: next to the stores or to stones already laid
      if (Math.max(Math.abs(world.tx(i) - sx), Math.abs(world.ty(i) - sy)) > 3 && !nextToPaved(world, i)) continue;
      cand.push(i);
    }
    cand.sort((a, b) => wear[b] - wear[a] || a - b);
    R.pave = cand.slice(0, 12);
  }
  kinCaravans(sim);
}

function recount(sim) {
  const { path } = sim.world;
  let paths = 0, paved = 0;
  for (let i = 0; i < path.length; i++) {
    if (path[i] === 1) paths++;
    else if (path[i] === 2) paved++;
  }
  sim.world.pathCount = paths + paved;
  sim.roads.paths = paths;
  sim.roads.paved = paved;
}

function nextToPaved(world, i) {
  const x = world.tx(i), y = world.ty(i);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && world.inBounds(x + dx, y + dy) && world.path[world.idx(x + dx, y + dy)] === 2) return true;
    }
  }
  return false;
}

function storeTile(sim) {
  const { world } = sim;
  for (const b of world.buildings.values()) if (b.built && b.type === 'stockpile') return world.idx(b.x, b.y);
  return world.idx(world.center.x, world.center.y);
}

/** An idle settler lays flat stones on a busy path. Returns a job, or null. */
export function jobPave(sim, p, { makeJob, DONE }) {
  const { world } = sim;
  const R = sim.roads;
  if (!R?.pave.length || (world.inventory.stone ?? 0) < 20) return null;
  const taken = new Set(world.pawns.filter((o) => o.job?.type === 'pave').map((o) => o.job.tile));
  let best = null, bd = Infinity;
  for (const i of R.pave) {
    if (taken.has(i) || world.path[i] !== 1) continue;
    const d = Math.abs(world.tx(i) - p.x) + Math.abs(world.ty(i) - p.y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  if (best == null || bd > 40) return null;
  return makeJob('pave', 'Paving the road', [
    { k: 'goto', tile: best },
    {
      k: 'work', ticks: PAVE_WORK,
      done: () => {
        if (world.path[best] !== 1 || (world.inventory.stone ?? 0) < PAVE_STONE) return;
        world.inventory.stone -= PAVE_STONE;
        world.path[best] = 2;
        world.dirty.add(best);
        R.paved++;
        R.paths = Math.max(0, R.paths - 1);
        R.pave = R.pave.filter((i) => i !== best);
        if (R.firstPaved == null) {
          R.firstPaved = sim.tick;
          sim.log(`${p.first} lays the first flat stones on the path by the stores. A road begins.`, 'good', p.id);
        }
        return DONE;
      },
    },
  ], { tile: best });
}

// ------------------------------------------------------------------ kin caravans

/** Every week or two, each friendly daughter village sends kin with news and gifts. */
function kinCaravans(sim) {
  const daughters = (sim.factions?.list ?? []).filter((f) => f.daughter && statusOf(f) !== 'hostile');
  for (const f of daughters) {
    f.nextKin ??= (f.founded ?? sim.tick) + sim.rng.int(8, 15) * TICKS_PER_DAY;
    if (sim.tick < f.nextKin) continue;
    f.nextKin = sim.tick + sim.rng.int(8, 15) * TICKS_PER_DAY;
    if (sim.season === 3 || !sim.world.colonists().length) continue;
    if (sim.spawnCaravan(f)) {
      const cv = sim.caravans[sim.caravans.length - 1];
      cv.kin = true;
      sim.roads.kin++;
    }
  }
}

/** When a kin caravan reaches the stores: gifts, news, and a reunion for parted families. */
export function kinArrive(sim, cv) {
  const f = sim.factions?.list.find((x) => x.id === cv.factionId);
  if (!f) return;
  const { world, rng } = sim;
  const gift = rng.pick([['grain', rng.int(10, 25)], ['berries', rng.int(10, 20)], ['herbs', rng.int(3, 8)], ['hides', rng.int(3, 8)], ['wood', rng.int(20, 40)]]);
  world.inventory[gift[0]] = (world.inventory[gift[0]] ?? 0) + gift[1];
  changeAttitude(sim, f, 3, 'kin visited');
  // who left for that village
  const away = Object.values(sim.legacy?.people ?? {}).filter((r) => r.left?.to === f.name);
  const met = [];
  for (const p of world.colonists()) {
    // a child, a parent or a sibling who left
    const kin = away.find((r) => r.parents.includes(p.id) || (p.parents ?? []).includes(r.id) || r.parents.some((q) => (p.parents ?? []).includes(q)));
    if (kin) {
      addThought(sim, p, 'kinVisit');
      met.push(p);
    } else addThought(sim, p, 'kinNews');
  }
  const reunion = met.length ? ` ${met[0].first}${met.length > 1 ? ` and ${met.length - 1} other${met.length > 2 ? 's' : ''}` : ''} embrace${met.length > 1 ? '' : 's'} kin not seen since they left.` : '';
  sim.log(`Kin from ${f.name} come up the road with news and a gift of ${gift[1]} ${gift[0]}.${reunion}`, 'good');
}
