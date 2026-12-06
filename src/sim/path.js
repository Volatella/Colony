// Grid pathfinding: A* toward a tile, or Dijkstra toward the nearest tile matching a predicate.
import { DIRS8 } from './world.js';
import { SPECIES } from './defs.js';

/** Creatures that travel by water: settlers aboard a boat, and sea beasts. */
export function afloat(p) {
  return p.boat != null || !!SPECIES[p.species]?.swims;
}

// shallow (1) and deep (0) water are the sailor's road
const waterPass = (world, i) => world.terrain[i] <= 1;

class Heap {
  constructor() {
    this.items = [];
    this.pri = [];
  }
  get size() {
    return this.items.length;
  }
  push(item, p) {
    const a = this.items, q = this.pri;
    a.push(item);
    q.push(p);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (q[parent] <= q[i]) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      [q[parent], q[i]] = [q[i], q[parent]];
      i = parent;
    }
  }
  pop() {
    const a = this.items, q = this.pri;
    const top = a[0];
    const lastA = a.pop(), lastQ = q.pop();
    if (a.length) {
      a[0] = lastA;
      q[0] = lastQ;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && q[l] < q[m]) m = l;
        if (r < a.length && q[r] < q[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        [q[m], q[i]] = [q[i], q[m]];
        i = m;
      }
    }
    return top;
  }
}

let cache = null;
function buffers(n) {
  if (!cache || cache.n !== n) {
    cache = { n, g: new Float32Array(n), from: new Int32Array(n), stamp: new Uint32Array(n), closed: new Uint32Array(n), gen: 0 };
  }
  cache.gen++;
  if (cache.gen > 4e9) {
    cache.stamp.fill(0);
    cache.closed.fill(0);
    cache.gen = 1;
  }
  return cache;
}

export function isAdjacent(world, a, b) {
  const dx = Math.abs(world.tx(a) - world.tx(b));
  const dy = Math.abs(world.ty(a) - world.ty(b));
  return dx <= 1 && dy <= 1;
}

/**
 * Find a path.
 * opts.goal: target tile index (A*). opts.adjacent: accept stopping next to goal.
 * opts.match(i): predicate for nearest-match search (Dijkstra). opts.maxNodes: search budget.
 * opts.avoid(i): extra cost for a tile (e.g. fire). opts.water: travel over water only (boats, sea beasts).
 * Returns { path: [tiles excluding start], end } or null.
 */
export function findPath(world, start, opts) {
  const { w } = world;
  const n = world.w * world.h;
  const B = buffers(n);
  const { g, from, stamp, closed, gen } = B;
  const goal = opts.goal ?? -1;
  const gx = goal >= 0 ? goal % w : 0, gy = goal >= 0 ? (goal / w) | 0 : 0;
  const maxNodes = opts.maxNodes ?? 6000;
  const match = opts.match;
  const adjacent = !!opts.adjacent;
  const isGoal = (i) => {
    if (match) return match(i);
    if (i === goal) return true;
    if (adjacent) {
      const dx = Math.abs((i % w) - gx), dy = Math.abs(((i / w) | 0) - gy);
      return dx <= 1 && dy <= 1;
    }
    return false;
  };
  // snow makes every step dearer; scale the estimate so deep snow doesn't exhaust the search budget
  const water = !!opts.water;
  // walls and gates only enter the search once the colony has built some
  const mover = opts.mover ?? null;
  const pass = water ? (i) => waterPass(world, i) : world.wallCount ? (i) => world.passable(i) && !world.blocks(i, mover) : (i) => world.passable(i);
  const hw = water ? 1 : 1 + (world.snowLevel > 0.3 ? world.snowLevel * 0.6 : 0);
  const h = (i) => {
    if (goal < 0) return 0;
    const dx = Math.abs((i % w) - gx), dy = Math.abs(((i / w) | 0) - gy);
    return (Math.max(dx, dy) + 0.41 * Math.min(dx, dy)) * hw;
  };
  const heap = new Heap();
  stamp[start] = gen;
  g[start] = 0;
  from[start] = -1;
  heap.push(start, h(start));
  let expanded = 0;
  while (heap.size) {
    const cur = heap.pop();
    // stale entries (a cheaper route was found later) are skipped without spending budget
    if (closed[cur] === gen) continue;
    closed[cur] = gen;
    if (isGoal(cur)) {
      const path = [];
      let c = cur;
      while (c !== start && c >= 0) {
        path.push(c);
        c = from[c];
      }
      path.reverse();
      return { path, end: cur };
    }
    if (++expanded > maxNodes) break;
    const cx = cur % w, cy = (cur / w) | 0;
    for (const [dx, dy] of DIRS8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= world.h) continue;
      const ni = ny * w + nx;
      if (!pass(ni) || closed[ni] === gen) continue;
      if (dx && dy && (!pass(cy * w + nx) || !pass(ny * w + cx))) continue;
      let step = (water ? 1 : world.moveCost(ni, mover)) * (dx && dy ? 1.41 : 1);
      if (opts.avoid) step += opts.avoid(ni);
      const ng = g[cur] + step;
      if (stamp[ni] !== gen || ng < g[ni]) {
        stamp[ni] = gen;
        g[ni] = ng;
        from[ni] = cur;
        heap.push(ni, ng + h(ni));
      }
    }
  }
  return null;
}
