// Saving and loading a simulation as JSON. Jobs hold closures, so they are dropped:
// every creature simply chooses a fresh job after loading.
import { makeDomains } from './director.js';
import { initFish } from './seas.js';

export const SAVE_VERSION = 1;

const TYPED = { Uint8Array, Int32Array, Float32Array, Uint32Array };

function encodeTyped(ta) {
  const bytes = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength);
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return { $t: ta.constructor.name, b64: btoa(s) };
}

function decodeTyped(o) {
  const s = atob(o.b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  const Ctor = TYPED[o.$t];
  return new Ctor(bytes.buffer);
}

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

export function serialize(sim) {
  const w = sim.world;
  const pawns = w.pawns.map((p) => {
    const { job, path, ...rest } = p;
    return clone(rest);
  });
  const buildings = [...w.buildings.values()].map((b) => {
    const { incoming, ...rest } = b;
    return clone(rest);
  });
  const data = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    options: { ...sim.options, skipInit: undefined },
    seed: sim.seed,
    rng: sim.rng.s,
    tick: sim.tick,
    colonyName: sim.colonyName,
    extinct: sim.extinct,
    env: clone(sim.env),
    colony: clone(sim.colony),
    director: clone(sim.director),
    storyteller: clone(sim.storyteller),
    society: clone(sim.society),
    factions: clone(sim.factions),
    tech: clone(sim.tech),
    disasters: clone(sim.disasters),
    legacy: clone(sim.legacy),
    seas: clone(sim.seas),
    lore: clone(sim.lore),
    council: clone(sim.council),
    rival: clone(sim.rival),
    nomads: clone(sim.nomads),
    defence: clone(sim.defence),
    roads: clone(sim.roads),
    crafts: clone(sim.crafts),
    fronts: clone(sim.fronts),
    artifacts: [...sim.artifacts],
    goal: clone(sim.goal),
    lastRaidFrom: sim.lastRaidFrom ?? null,
    chronicle: sim.chronicle.slice(-400),
    farmTiles: [...sim.farmTiles],
    pendingMeteors: clone(sim.pendingMeteors),
    raids: clone(sim.raids),
    caravans: clone(sim.caravans),
    stats: clone(sim.stats),
    graveyard: sim.graveyard ?? null,
    world: {
      w: w.w,
      h: w.h,
      terrain: encodeTyped(w.terrain),
      plant: encodeTyped(w.plant),
      growth: encodeTyped(w.growth),
      farm: encodeTyped(w.farm),
      fire: encodeTyped(w.fire),
      irrigated: encodeTyped(w.irrigated),
      fish: encodeTyped(w.fish),
      buildingAt: encodeTyped(w.buildingAt),
      wear: encodeTyped(w.wear),
      path: encodeTyped(w.path),
      items: [...w.items.entries()],
      corpses: clone(w.corpses),
      buildings,
      pawns,
      nextId: w.nextId,
      inventory: { ...w.inventory },
      center: { ...w.center },
      marks: [...w.marks],
      blessed: [...w.blessed],
      flooded: [...w.flooded.entries()],
      ruins: clone(w.ruins),
      ruinTiles: [...w.ruinTiles],
      snowLevel: w.snowLevel,
    },
  };
  return JSON.stringify(data);
}

/** Restore saved state into a freshly constructed (uninitialised) Simulation. */
export function restoreInto(sim, json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  if (!d || d.version !== SAVE_VERSION) throw new Error('Incompatible save');
  sim.options = { ...sim.options, ...d.options };
  sim.seed = d.seed;
  sim.rng.s = d.rng;
  sim.tick = d.tick;
  sim.colonyName = d.colonyName;
  sim.extinct = d.extinct;
  sim.env = d.env;
  sim.colony = d.colony;
  sim.director = d.director;
  sim.storyteller = d.storyteller;
  if (d.society) sim.society = d.society;
  if (d.factions) sim.factions = d.factions;
  if (d.tech) sim.tech = d.tech;
  if (d.disasters) sim.disasters = d.disasters;
  if (d.legacy) sim.legacy = d.legacy;
  if (d.seas) sim.seas = d.seas;
  if (d.lore) sim.lore = d.lore;
  if (d.council) sim.council = d.council;
  sim.rival = d.rival ?? null;
  if (d.nomads) sim.nomads = d.nomads;
  if (d.defence) sim.defence = d.defence;
  if (d.roads) sim.roads = d.roads;
  if (d.crafts) sim.crafts = d.crafts;
  if (d.fronts) sim.fronts = d.fronts;
  sim.artifacts = d.artifacts ?? [];
  if (d.goal) sim.goal = d.goal;
  if (!sim.director.domains) sim.director.domains = makeDomains();
  if (!sim.director.milestones) sim.director.milestones = [];
  sim.lastRaidFrom = d.lastRaidFrom ?? undefined;
  sim.chronicle = d.chronicle;
  sim.farmTiles = new Set(d.farmTiles);
  sim.pendingMeteors = d.pendingMeteors ?? [];
  sim.raids = d.raids ?? [];
  sim.caravans = d.caravans ?? [];
  sim.stats = d.stats;
  sim.graveyard = d.graveyard ?? undefined;
  sim.effects = [];
  const w = sim.world;
  const s = d.world;
  if (w.w !== s.w || w.h !== s.h) throw new Error('World size mismatch');
  w.terrain = decodeTyped(s.terrain);
  w.plant = decodeTyped(s.plant);
  w.growth = decodeTyped(s.growth);
  w.farm = decodeTyped(s.farm);
  w.fire = decodeTyped(s.fire);
  if (s.irrigated) w.irrigated = decodeTyped(s.irrigated);
  if (s.fish) w.fish = decodeTyped(s.fish);
  else initFish(sim);
  w.buildingAt = decodeTyped(s.buildingAt);
  if (s.wear) w.wear = decodeTyped(s.wear);
  if (s.path) w.path = decodeTyped(s.path);
  w.pathCount = 0;
  for (let i = 0; i < w.path.length; i++) if (w.path[i]) w.pathCount++;
  w.items = new Map(s.items);
  w.corpses = s.corpses;
  w.buildings = new Map(s.buildings.map((b) => [b.id, { ...b, incoming: {} }]));
  w.nextId = s.nextId;
  w.inventory = { ...w.inventory, ...s.inventory };
  w.center = s.center;
  w.marks = new Set(s.marks);
  w.blessed = new Set(s.blessed);
  w.flooded = new Map(s.flooded ?? []);
  w.ruins = s.ruins ?? [];
  w.ruinTiles = new Set(s.ruinTiles ?? []);
  w.snowLevel = s.snowLevel;
  w.reservations = new Map();
  w.allDirty = true;
  w.dirty = new Set();
  w.pawns = s.pawns.map((p) => {
    const q = { ...p, gear: { tool: false, weapon: false, bow: false, coat: false, clothes: false, ...p.gear }, job: null, path: null, asleep: false, moveT: 1, px: p.x, py: p.y, waitUntil: 0, carriedBy: null };
    if (q.carry && !q.carry.stolen && q.faction === 'colony' && !q.dead) {
      w.inventory[q.carry.type] = (w.inventory[q.carry.type] ?? 0) + q.carry.qty;
      q.carry = null;
    }
    return q;
  });
  for (const c of w.corpses) c.carriedBy = null;
  // beds held by patients must be reserved again
  for (const p of w.pawns) {
    if (p.inBed && !p.dead) {
      const b = w.buildings.get(p.inBed);
      if (!b) p.inBed = null;
    }
  }
  sim.world.ringTiles = new Set(sim.defence?.ring ?? []);
  sim.world.syncWalls();
  return sim;
}
