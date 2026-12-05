// The wild world beyond the colony: ruins of an older age, the relics they hide, legendary
// beasts, and an ecology whose herds breed, migrate and can be hunted out.
import { TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, T, P, TERRAIN, SPECIES, ARTIFACTS, MODDED } from './defs.js';
import { RNG } from './rng.js';
import { makeJob, cheb } from './jobs.js';
import { addThought } from './pawn.js';
import { addResearch } from './tech.js';
import { biomeOf } from './catastrophes.js';

export function hasArtifact(sim, id) {
  return !!sim.artifacts?.includes(id);
}

// ------------------------------------------------------------------ ruins

/** Scatter a few ruins over the land. Uses its own RNG stream so world generation is unchanged. */
export function placeRuins(sim) {
  const { world } = sim;
  const rng = new RNG((sim.seed ^ 0x2545f491) >>> 0);
  const want = rng.int(2, 4);
  let id = 1;
  for (let k = 0; k < 300 && world.ruins.length < want; k++) {
    const x = rng.int(3, world.w - 5), y = rng.int(3, world.h - 5);
    if (cheb(x, y, world.center.x, world.center.y) < 16) continue;
    if (world.ruins.some((r) => cheb(r.x, r.y, x, y) < 14)) continue;
    let ok = true;
    for (let dy = 0; dy < 2 && ok; dy++) {
      for (let dx = 0; dx < 2 && ok; dx++) {
        const i = world.idx(x + dx, y + dy);
        if (!TERRAIN[world.terrain[i]].buildable || world.buildingAt[i] >= 0) ok = false;
      }
    }
    if (!ok) continue;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const i = world.idx(x + dx, y + dy);
        world.setPlant(i, P.NONE);
        world.ruinTiles.add(i);
      }
    }
    world.ruins.push({ id: id++, x, y, explored: false, style: rng.int(0, 2) });
  }
}

/** The Director raises a new ruin from the earth at a tile. Returns false if the ground is unsuitable. */
export function raiseRuin(sim, tile) {
  const { world } = sim;
  const x = world.tx(tile), y = world.ty(tile);
  if (x < 1 || y < 1 || x > world.w - 3 || y > world.h - 3) return false;
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const i = world.idx(x + dx, y + dy);
      if (!TERRAIN[world.terrain[i]].buildable || world.buildingAt[i] >= 0 || world.farm[i] || world.ruinTiles.has(i)) return false;
    }
  }
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const i = world.idx(x + dx, y + dy);
      world.setPlant(i, P.NONE);
      world.items.delete(i);
      world.ruinTiles.add(i);
      world.dirty.add(i);
    }
  }
  const id = world.ruins.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  world.ruins.push({ id, x, y, explored: false, style: sim.rng.int(0, 2) });
  sim.env.shake = 30;
  sim.log('The ground groans and splits. The broken walls of a forgotten age rise from the earth.', 'divine');
  return true;
}

export function ruinAtTile(world, i) {
  if (!world.ruinTiles.has(i)) return null;
  const x = world.tx(i), y = world.ty(i);
  return world.ruins.find((r) => x >= r.x && x < r.x + 2 && y >= r.y && y < r.y + 2) ?? null;
}

/** A settler goes to search an unexplored ruin. */
export function jobExplore(sim, p) {
  const { world } = sim;
  let best = null, bd = Infinity;
  for (const r of world.ruins) {
    if (r.explored || (r.blockedUntil ?? 0) > sim.tick || world.isReserved('ruin:' + r.id, p.id)) continue;
    const d = cheb(p.x, p.y, r.x, r.y);
    if (d < bd) {
      bd = d;
      best = r;
    }
  }
  if (!best) return null;
  // stand beside the ruin
  let tile = null;
  for (const [dx, dy] of [[-1, 0], [2, 0], [0, -1], [0, 2], [-1, 1], [2, 1], [1, -1], [1, 2]]) {
    const x = best.x + dx, y = best.y + dy;
    if (world.inBounds(x, y) && world.passable(world.idx(x, y))) {
      tile = world.idx(x, y);
      break;
    }
  }
  if (tile == null) return null;
  world.reserve('ruin:' + best.id, p.id);
  const r = best;
  return makeJob('explore', 'Searching the ruins', [
    { k: 'goto', tile, maxNodes: 6000 },
    { k: 'work', ticks: 260, skill: 'social', done: () => exploreRuin(sim, p, r) },
  ], {
    onEnd: (s, _p, reason) => {
      // a ruin across the water or behind rock is left alone for a while
      if (reason === 'failed') r.blockedUntil = s.tick + 2 * TICKS_PER_DAY;
    },
  });
}

export function exploreRuin(sim, p, r) {
  if (r.explored) return;
  const { world, rng } = sim;
  r.explored = true;
  world.dirty.add(world.idx(r.x, r.y));
  const missing = Object.keys(ARTIFACTS).filter((k) => !hasArtifact(sim, k));
  const roll = rng.next();
  const guardianOk = sim.day >= 15 && (sim.colony.pop ?? 0) >= 6 && !world.pawns.some((a) => !a.dead && SPECIES[a.species]?.mythic);
  if (roll < 0.5 && missing.length) {
    const id = rng.pick(missing);
    sim.artifacts.push(id);
    const a = ARTIFACTS[id];
    sim.log(`${p.first} returns from the ruins with an ancient relic: the ${a.name}! ${a.desc}`, 'good', p.id);
    for (const o of world.colonists()) addThought(sim, o, 'artifact');
  } else if (roll < 0.8 || !guardianOk) {
    const kind = rng.pick(['iron', 'tools', 'scroll', 'stone']);
    const here = world.idx(p.x, p.y);
    if (kind === 'iron') world.dropItem(here, 'iron', rng.int(15, 30));
    else if (kind === 'tools') world.dropItem(here, 'tools', rng.int(2, 3));
    else if (kind === 'stone') world.dropItem(here, 'stone', rng.int(30, 50));
    else addResearch(sim, rng.int(40, 80));
    const what = { iron: 'a cache of old iron', tools: 'a chest of well-made tools', scroll: 'crumbling scrolls full of forgotten knowledge', stone: 'a heap of dressed stone' }[kind];
    sim.log(`${p.first} searches the ruins and finds ${what}.`, 'good', p.id);
  } else {
    const species = rng.chance(0.6) ? 'greatbear' : 'wyrm';
    const beast = spawnBeast(sim, species, r.x, r.y, true);
    sim.log(`${p.first} disturbs something in the ruins. The ${SPECIES[species].name} awakens!`, 'bad', beast?.id ?? p.id);
  }
}

// ------------------------------------------------------------------ legendary beasts

/** Bring a legendary beast into the world. Enraged beasts hunt settlers for half a day. */
export function spawnBeast(sim, species, x = null, y = null, enraged = true) {
  const n = sim.spawnAnimals(species, 1, x, y, enraged);
  if (!n) return null;
  const beast = sim.world.pawns[sim.world.pawns.length - 1];
  beast.leaveAt = sim.tick + sim.rng.int(3, 5) * TICKS_PER_DAY;
  if (enraged) beast.manhunterUntil = sim.tick + sim.rng.int(6, 10) * TICKS_PER_HOUR;
  return beast;
}

/** Called when a legendary beast dies. */
export function beastSlain(sim, a) {
  const sp = SPECIES[a.species];
  sim.stats.legends = (sim.stats.legends ?? 0) + 1;
  sim.log(`The ${sp.name} has been slain! Its hide and bones will be told of for generations.`, 'good');
  for (const p of sim.world.colonists()) addThought(sim, p, 'trophy');
}

function tickBeasts(sim) {
  const { world, rng } = sim;
  for (const a of world.pawns) {
    if (a.dead || a.left || a.kind !== 'animal') continue;
    const sp = SPECIES[a.species];
    if (!sp.mythic && !sp.pest) continue;
    if (a.leaveAt && sim.tick >= a.leaveAt && !a.leaving) {
      a.leaving = true;
      a.manhunter = false;
      if (a.job) sim.endJob(a, 'leave');
      if (sp.mythic) sim.log(sp.swims ? `The ${sp.name} sinks back into the deep.` : `The ${sp.name} has wandered back into the wilds.`, 'info');
    }
    // the wyrm scorches the ground it crawls over
    if (sp.burns && sim.tick % 30 === 0 && rng.chance(0.12)) {
      const i = world.idx(a.x, a.y);
      if (world.plant[i] !== P.NONE || world.terrain[i] === T.GRASS) sim.ignite(i, 0.4);
    }
  }
}

function dailyBeasts(sim) {
  const { world, rng } = sim;
  for (const a of world.pawns) {
    if (a.dead || a.left || a.leaving || !SPECIES[a.species]?.mythic) continue;
    // old hunger stirs again
    if (!a.manhunter && rng.chance(0.2)) {
      a.manhunter = true;
      a.manhunterUntil = sim.tick + rng.int(6, 10) * TICKS_PER_HOUR;
      sim.log(`The ${SPECIES[a.species].name} is on the prowl again.`, 'bad', a.id);
    }
  }
}

// ------------------------------------------------------------------ ecology

const CAPACITY = { deer: 16, boar: 6, wolf: 4, goat: 6 };

function countOf(world, species) {
  let n = 0;
  for (const p of world.pawns) if (!p.dead && !p.left && !p.tamed && p.species === species) n++;
  return n;
}

/** Herds breed in the warm seasons, migrate with the year and recover slowly once hunted out. */
export function dailyEcology(sim) {
  const { world, rng } = sim;
  const biome = biomeOf(sim);
  const winter = sim.season === 3;
  const cap = (s) => Math.round(CAPACITY[s] * (biome.animals[s] ?? 1) * (winter ? 0.7 : 1));
  const deer = countOf(world, 'deer');
  for (const species of ['deer', 'boar', 'goat']) {
    const n = species === 'deer' ? deer : countOf(world, species);
    const k = cap(species);
    if (!k) continue;
    const breeding = sim.season <= 1;
    if (n >= 2 && n < k && breeding && rng.chance(species === 'deer' ? 0.4 : 0.25)) {
      const parent = rng.pick(world.pawns.filter((p) => !p.dead && !p.left && !p.tamed && p.species === species));
      sim.spawnAnimals(species, rng.int(1, 2), parent.x, parent.y, false, true);
    } else if (n < (species === 'deer' ? 6 : 3) && rng.chance(species === 'deer' ? 0.3 : 0.1) && k > 0) {
      // a few stragglers wander in from the wider land
      sim.spawnAnimals(species, rng.int(2, 3), null, null, false, true);
    }
  }
  // creatures that mods bring roam and breed like the herds
  for (const species of MODDED.fauna) {
    const wild = SPECIES[species].wild;
    const n = countOf(world, species);
    const k = Math.round(wild.capacity * (biome.animals[species] ?? 1) * (winter ? 0.7 : 1));
    if (n < k && rng.chance(n >= 2 && sim.season <= 1 ? 0.3 : 0.08)) sim.spawnAnimals(species, rng.int(...(wild.herd ?? [1, 2])), null, null, false, true);
  }
  // wolves follow the deer: they thrive where the herds do and drift after them
  const wolves = world.pawns.filter((p) => !p.dead && !p.left && !p.tamed && p.species === 'wolf');
  if (wolves.length < cap('wolf') && deer >= 6 && rng.chance(wolves.length < 2 ? 0.15 : 0.06)) {
    sim.spawnAnimals('wolf', wolves.length < 2 ? 2 : 1, null, null, false, true);
  }
  const herd = world.pawns.filter((p) => !p.dead && !p.left && p.species === 'deer');
  if (herd.length) {
    for (const w of wolves) {
      if (rng.chance(0.4)) {
        const d = rng.pick(herd);
        w.home = { x: d.x, y: d.y };
      }
    }
  }
  // seasonal migration: some deer leave before winter, a herd returns each spring
  if (sim.dayOfSeason === 0 && sim.day > 0) {
    if (sim.season === 3 && sim.options.biome !== 'tundra') {
      let gone = 0;
      for (const d of herd) {
        if (rng.chance(0.2)) {
          d.leaving = true;
          gone++;
        }
      }
      if (gone >= 3) sim.log(`${gone} deer drift south ahead of the winter.`, 'info');
    } else if (sim.season === 0) {
      const n = sim.spawnAnimals('deer', rng.int(3, 6), null, null, false, true);
      if (n) sim.log(`A herd of ${n} deer returns with the spring.`, 'info');
    }
  }
}

// ------------------------------------------------------------------ artifacts

function dailyArtifacts(sim) {
  if (hasArtifact(sim, 'sunidol')) {
    for (const p of sim.world.colonists()) p.faith = Math.min(100, p.faith + 1.5);
    sim.director.favor = Math.min(sim.director.maxFavor, sim.director.favor + 3);
  }
}

// ------------------------------------------------------------------ hooks

export function tickWilds(sim) {
  if (sim.tick % 10 === 0) tickBeasts(sim);
}

export function dailyWilds(sim) {
  dailyEcology(sim);
  dailyBeasts(sim);
  dailyArtifacts(sim);
}

