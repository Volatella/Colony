// World state: the tile grid, buildings, items, creatures and colony inventory.
import { T, TERRAIN, P, BUILDINGS, ITEMS, CROPS } from './defs.js';
import { makeNoise } from './rng.js';
import { applyMap } from './maps.js';

export const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const CROP_IDS = [null, 'grain', 'herbs', 'cabbage', 'flax', 'millet'];

const FRIENDS = new Set(['colony', 'traders', 'visitors', 'allies', 'nomads']);

export class World {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    const n = w * h;
    this.terrain = new Uint8Array(n);
    this.plant = new Uint8Array(n);
    this.growth = new Float32Array(n);
    this.farm = new Uint8Array(n); // 0 = none, else index into CROP_IDS
    this.fire = new Float32Array(n);
    this.irrigated = new Uint8Array(n); // irrigation ditches dug along fields
    this.fish = new Uint8Array(n); // fish stocks on deep water (0-90)
    this.snowLevel = 0;
    this.buildingAt = new Int32Array(n).fill(-1);
    this.items = new Map(); // tile index -> { type, qty }
    this.corpses = [];
    this.buildings = new Map();
    this.pawns = [];
    this.nextId = 1;
    this.inventory = {};
    for (const k of Object.keys(ITEMS)) this.inventory[k] = 0;
    this.reservations = new Map();
    this.dirty = new Set(); // tile indexes whose base look changed
    this.allDirty = true;
    this.center = { x: w >> 1, y: h >> 1 };
    this.marks = new Set(); // trees marked for clearing
    this.blessed = new Set(); // tiles blessed by the Director (crops grow faster, yield more)
    this.flooded = new Map(); // tile index -> tick the flood water recedes
    this.ruins = []; // { id, x, y, explored, style } — 2x2 remains of an older age
    this.ruinTiles = new Set();
    this.foot = new Uint16Array(n); // settlers' steps on each tile since the last daily roll (see roads.js)
    this.wear = new Float32Array(n); // footfall worn into the ground, fading daily
    this.path = new Uint8Array(n); // 1 = a trodden path, 2 = a paved road
    this.pathCount = 0;
    this.wall = new Uint8Array(n); // 1 = a finished wall, 2 = a finished gate (derived from buildings)
    this.wallCount = 0;
    this.ringTiles = new Set(); // tiles kept clear for the colony's planned wall
  }

  /** Recount finished walls and gates from the buildings (after building, razing or loading). */
  syncWalls() {
    this.wall.fill(0);
    this.wallCount = 0;
    for (const b of this.buildings.values()) {
      const d = BUILDINGS[b.type];
      if (!b.built || !(d.wall || d.gate)) continue;
      this.wall[this.idx(b.x, b.y)] = d.gate ? 2 : 1;
      this.wallCount++;
    }
    // a house that stands on the line of the ring serves as wall: its folk go through, raiders do not
    if (!this.wallCount) return;
    for (const i of this.ringTiles) if (!this.wall[i] && this.buildingAt[i] >= 0) this.wall[i] = 2;
  }

  /** Whether a finished wall or a closed gate stops this creature. */
  blocks(i, p = null) {
    const w = this.wall[i];
    if (!w) return false;
    if (w === 1) return true;
    if (!p) return false;
    if (p.kind === 'animal') return !p.tamed;
    return p.faction === 'raiders' && !p.retreating;
  }

  idx(x, y) {
    return y * this.w + x;
  }
  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  tx(i) {
    return i % this.w;
  }
  ty(i) {
    return (i / this.w) | 0;
  }
  newId() {
    return this.nextId++;
  }

  passable(i) {
    return TERRAIN[this.terrain[i]].passable;
  }
  moveCost(i, mover = null) {
    let c = TERRAIN[this.terrain[i]].cost;
    if (this.plant[i] === P.TREE) c += 0.5;
    if (this.snowLevel > 0.3 && this.terrain[i] > 1) c += this.snowLevel * 0.6;
    // the colony's own paths speed its own people, not raiders and wolves
    if (this.pathCount && this.path[i] && mover && FRIENDS.has(mover.faction)) c *= this.path[i] === 2 ? 0.55 : 0.75;
    if (this.flooded.size && this.flooded.has(i)) c += 2;
    return c;
  }
  buildable(i) {
    return TERRAIN[this.terrain[i]].buildable && this.buildingAt[i] < 0 && this.farm[i] === 0 && !this.ruinTiles.has(i) && !this.ringTiles.has(i);
  }
  setTerrain(i, t) {
    if (this.terrain[i] === t) return;
    this.terrain[i] = t;
    this.dirty.add(i);
  }
  setPlant(i, p, g = 0) {
    this.plant[i] = p;
    this.growth[i] = g;
  }

  // ------------------------------------------------------------ items
  dropItem(i, type, qty) {
    if (qty <= 0) return;
    // find a tile without a different stack, spiralling outward
    const x0 = this.tx(i), y0 = this.ty(i);
    for (let r = 0; r < 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = x0 + dx, y = y0 + dy;
          if (!this.inBounds(x, y)) continue;
          const j = this.idx(x, y);
          if (!this.passable(j)) continue;
          const st = this.items.get(j);
          if (!st) {
            this.items.set(j, { type, qty });
            return j;
          }
          if (st.type === type) {
            st.qty += qty;
            return j;
          }
        }
      }
    }
    return -1;
  }
  takeItem(i, max) {
    const st = this.items.get(i);
    if (!st) return null;
    const q = Math.min(max, st.qty);
    st.qty -= q;
    if (st.qty <= 0) this.items.delete(i);
    return { type: st.type, qty: q };
  }

  // ------------------------------------------------------------ inventory
  storageCapacity() {
    let cap = 0;
    for (const b of this.buildings.values()) if (b.built && BUILDINGS[b.type].storage) cap += BUILDINGS[b.type].storage;
    return cap;
  }
  storedTotal() {
    let s = 0;
    for (const k in this.inventory) if (!ITEMS[k]?.compact) s += this.inventory[k];
    return s;
  }
  storageFree() {
    return this.storageCapacity() - this.storedTotal();
  }
  foodStock() {
    let f = 0;
    for (const k in this.inventory) if (ITEMS[k].food) f += this.inventory[k] * ITEMS[k].food;
    return f;
  }

  // ------------------------------------------------------------ reservations
  reserve(key, pawnId) {
    const cur = this.reservations.get(key);
    if (cur !== undefined && cur !== pawnId) return false;
    this.reservations.set(key, pawnId);
    return true;
  }
  isReserved(key, pawnId) {
    const cur = this.reservations.get(key);
    return cur !== undefined && cur !== pawnId;
  }
  releaseAll(pawnId) {
    for (const [k, v] of this.reservations) if (v === pawnId) this.reservations.delete(k);
  }

  // ------------------------------------------------------------ buildings
  canPlace(type, x, y, margin = 0) {
    const d = BUILDINGS[type];
    for (let yy = y - margin; yy < y + d.h + margin; yy++) {
      for (let xx = x - margin; xx < x + d.w + margin; xx++) {
        if (!this.inBounds(xx, yy)) return false;
        const i = this.idx(xx, yy);
        const inside = xx >= x && yy >= y && xx < x + d.w && yy < y + d.h;
        if (inside) {
          if (!this.buildable(i) || this.plant[i] === P.TREE || this.fire[i] > 0) return false;
        } else if (this.buildingAt[i] >= 0 && this.buildings.get(this.buildingAt[i])?.type !== 'grave') {
          return false;
        }
      }
    }
    return true;
  }
  placeBuilding(type, x, y, built = false) {
    const d = BUILDINGS[type];
    const b = {
      id: this.newId(),
      type,
      x,
      y,
      w: d.w,
      h: d.h,
      built,
      progress: built ? d.work : 0,
      delivered: {},
      hp: built ? 100 : 30,
      cookProgress: 0,
      craftProgress: 0,
    };
    for (const k in d.cost) b.delivered[k] = built ? d.cost[k] : 0;
    this.buildings.set(b.id, b);
    for (let yy = y; yy < y + d.h; yy++) {
      for (let xx = x; xx < x + d.w; xx++) {
        const i = this.idx(xx, yy);
        this.buildingAt[i] = b.id;
        this.plant[i] = P.NONE;
        this.dirty.add(i);
      }
    }
    return b;
  }
  removeBuilding(b) {
    for (let yy = b.y; yy < b.y + b.h; yy++) {
      for (let xx = b.x; xx < b.x + b.w; xx++) {
        const i = this.idx(xx, yy);
        if (this.buildingAt[i] === b.id) this.buildingAt[i] = -1;
        this.dirty.add(i);
      }
    }
    this.buildings.delete(b.id);
    if (this.wallCount && (BUILDINGS[b.type].wall || BUILDINGS[b.type].gate || this.ringTiles.size)) this.syncWalls();
  }
  buildingsOf(type, builtOnly = true) {
    const out = [];
    for (const b of this.buildings.values()) if (b.type === type && (!builtOnly || b.built)) out.push(b);
    return out;
  }
  countBuildings(pred) {
    let c = 0;
    for (const b of this.buildings.values()) if (pred(b)) c++;
    return c;
  }
  /** Interaction tile for a building (its centre-ish tile). */
  entrance(b) {
    return this.idx(b.x + (b.w >> 1), b.y + (b.h >> 1));
  }
  buildingTiles(b) {
    const out = [];
    for (let yy = b.y; yy < b.y + b.h; yy++) for (let xx = b.x; xx < b.x + b.w; xx++) out.push(this.idx(xx, yy));
    return out;
  }

  // ------------------------------------------------------------ creatures
  addPawn(p) {
    this.pawns.push(p);
    return p;
  }
  getPawn(id) {
    return this.pawns.find((p) => p.id === id);
  }
  colonists(includeDowned = true) {
    return this.pawns.filter((p) => !p.dead && p.faction === 'colony' && (includeDowned || !p.downed));
  }
  pawnsNear(x, y, r, pred) {
    const out = [];
    const r2 = r * r;
    for (const p of this.pawns) {
      if (p.dead) continue;
      const dx = p.x - x, dy = p.y - y;
      if (dx * dx + dy * dy <= r2 && (!pred || pred(p))) out.push(p);
    }
    return out;
  }

  /** Temperature modifier from nearby heat sources (campfires, kitchens). */
  warmthAt(x, y) {
    let w = 0;
    for (const b of this.buildings.values()) {
      const d = BUILDINGS[b.type];
      if (!b.built || !d.warmth) continue;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const dist = Math.hypot(cx - x - 0.5, cy - y - 0.5);
      if (dist < 6) w = Math.max(w, d.warmth * (1 - dist / 6));
    }
    return w;
  }
  shelterAt(i) {
    const id = this.buildingAt[i];
    if (id < 0) return null;
    const b = this.buildings.get(id);
    return b && b.built && BUILDINGS[b.type].shelter ? b : null;
  }
}

// ================================================================ worldgen

export function generateWorld(world, rng, biome = null, map = null) {
  const bElev = biome?.elev ?? 0, bMoist = biome?.moist ?? 0, bTrees = biome?.trees ?? 1;
  const { w, h } = world;
  const elev = makeNoise(rng.int(1, 1e9));
  const moist = makeNoise(rng.int(1, 1e9));
  const ore = makeNoise(rng.int(1, 1e9));
  const forest = makeNoise(rng.int(1, 1e9));
  // a mountain range along one side, a lake/river somewhere else
  const mountainSide = rng.int(0, 3);
  const sea = !!biome?.sea;
  // the sea lies across the river's course, so the river runs down into it
  const seaSide = sea ? (mountainSide < 2 ? 2 : 0) + rng.int(0, 1) : -1;
  const riverAxis = rng.chance(0.6) || sea;
  const riverOffset = rng.range(0.25, 0.75);
  const riverNoise = makeNoise(rng.int(1, 1e9));

  if (map) applyMap(world, rng, map);
  else for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = world.idx(x, y);
      const nx = x / w, ny = y / h;
      let e = elev(nx * 5, ny * 5, 5);
      // edge bias toward mountains on one side
      const side = [nx, 1 - nx, ny, 1 - ny][mountainSide];
      e += Math.max(0, 0.28 - side) * 1.6 + bElev;
      const sd = sea ? [nx, 1 - nx, ny, 1 - ny][seaSide] : 1;
      if (sea) e -= Math.max(0, 0.24 - sd) * 2.2;
      const m = moist(nx * 4 + 10, ny * 4 + 10, 4) + bMoist;
      let t = T.GRASS;
      if (e < 0.3) t = T.DEEP;
      else if (e < 0.35) t = T.WATER;
      else if (e < 0.38) t = T.SAND;
      else if (e > 0.72) t = ore(nx * 12, ny * 12, 2) > 0.66 ? T.ORE : T.ROCK;
      else if (e > 0.68) t = T.DIRT;
      else if (m > 0.62 && e < 0.45) t = T.MARSH;
      else if (m > 0.56) t = T.SOIL;
      else if (m < 0.33) t = T.SAND;
      // a long beach above the tideline
      if (sea && sd < 0.175 && (t === T.GRASS || t === T.SOIL || t === T.DIRT || t === T.MARSH)) t = T.SAND;
      // river
      if (riverAxis && t !== T.ROCK && t !== T.ORE) {
        const along = mountainSide < 2 ? ny : nx;
        const across = mountainSide < 2 ? nx : ny;
        const centre = riverOffset + (riverNoise(along * 3, 0.5, 3) - 0.5) * 0.35;
        const d = Math.abs(across - centre) * (mountainSide < 2 ? w : h);
        if (d < 1.4) t = T.DEEP;
        else if (d < 2.6) t = T.WATER;
        else if (d < 3.6 && t !== T.MARSH) t = rng.chance(0.5) ? T.SAND : T.SOIL;
      }
      world.terrain[i] = t;
      // vegetation
      if (t === T.GRASS || t === T.SOIL || t === T.MARSH) {
        const f = forest(nx * 7 + 3, ny * 7 + 3, 4);
        if (f > 0.56 && rng.chance(0.6 * bTrees)) world.setPlant(i, P.TREE, rng.range(0.6, 1));
        else if (f > 0.47 && rng.chance(0.08 * bTrees)) world.setPlant(i, P.TREE, rng.range(0.3, 1));
        else if (rng.chance(0.012)) world.setPlant(i, P.BUSH, rng.range(0, 1));
      }
    }
  }

  // choose a landing site: lots of buildable land, near the middle
  let best = map?.start ? { x: map.start.x, y: map.start.y } : null, bestScore = -Infinity;
  const tries = best ? 0 : 400;
  for (let k = 0; k < tries; k++) {
    const x = rng.int(12, w - 13), y = rng.int(10, h - 11);
    let score = 0;
    for (let dy = -7; dy <= 7; dy++) {
      for (let dx = -7; dx <= 7; dx++) {
        const i = world.idx(x + dx, y + dy);
        if (TERRAIN[world.terrain[i]].buildable) score += 1;
        if (world.terrain[i] === T.SOIL) score += 0.4;
        if (world.plant[i] === P.TREE) score -= 0.3;
      }
    }
    score -= Math.hypot(x - w / 2, y - h / 2) * 0.6;
    // a coastal colony settles within sight of the sea
    // ...and not so far from the hills that there is no stone to be had
    if (sea && !map) score -= Math.abs([x / w, 1 - x / w, y / h, 1 - y / h][seaSide] - 0.33) * 90 + Math.max(0, [x / w, 1 - x / w, y / h, 1 - y / h][mountainSide] - 0.4) * 120;
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  world.center = best;
  // clear the landing site
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const i = world.idx(best.x + dx, best.y + dy);
      if (world.plant[i] === P.TREE) world.setPlant(i, P.NONE);
      if (!TERRAIN[world.terrain[i]].buildable && dx * dx + dy * dy < 10) world.terrain[i] = T.GRASS;
    }
  }
  world.allDirty = true;
}

export function cropOf(world, i) {
  const c = CROP_IDS[world.farm[i]];
  return c ? CROPS[c] : null;
}
