// Catastrophes: floods, tornadoes, ash winters, plague rats and locust swarms.
// Each can be sent by the storyteller or called down by the Director.
import { TICKS_PER_HOUR, TICKS_PER_DAY, T, P, BUILDINGS, BIOMES } from './defs.js';
import { DIRS4 } from './world.js';
import { addThought, damage } from './pawn.js';
import { addCondition, hasCondition, WEATHER } from './environment.js';

export function makeDisasters() {
  return { tornadoes: [], swarms: [] };
}

export function biomeOf(sim) {
  return BIOMES[sim.options.biome] ?? BIOMES.temperate;
}

function landColony(sim, kind) {
  for (const p of sim.world.colonists()) addThought(sim, p, kind);
}

// ------------------------------------------------------------------ flood

/** The rivers and lakes burst their banks. Returns the number of flooded tiles (0 = no water). */
export function startFlood(sim, depthBonus = 0) {
  const { world, rng } = sim;
  const n = world.w * world.h;
  const dist = new Int16Array(n).fill(-1);
  const queue = [];
  for (let i = 0; i < n; i++) {
    if (world.terrain[i] > T.WATER) continue;
    const x = world.tx(i), y = world.ty(i);
    // seed only from water that touches land
    for (const [dx, dy] of DIRS4) {
      if (!world.inBounds(x + dx, y + dy)) continue;
      if (world.terrain[world.idx(x + dx, y + dy)] > T.WATER) {
        dist[i] = 0;
        queue.push(i);
        break;
      }
    }
  }
  if (!queue.length) return 0;
  const depth = rng.int(2, 3) + depthBonus + (sim.options.biome === 'marsh' ? 1 : 0);
  const flooded = [];
  const cap = 650 + depthBonus * 250;
  for (let q = 0; q < queue.length && flooded.length < cap; q++) {
    const i = queue[q];
    const d = dist[i];
    if (d >= depth) continue;
    const x = world.tx(i), y = world.ty(i);
    for (const [dx, dy] of DIRS4) {
      if (!world.inBounds(x + dx, y + dy)) continue;
      const j = world.idx(x + dx, y + dy);
      if (dist[j] >= 0) continue;
      const t = world.terrain[j];
      if (t === T.ROCK || t === T.ORE || t <= T.WATER) continue;
      // the water reaches less far up dry, high ground (bare earth sits near the hills)
      if (t === T.DIRT && rng.chance(0.5)) continue;
      dist[j] = d + 1;
      queue.push(j);
      flooded.push(j);
    }
  }
  let crops = 0, items = 0, wet = 0;
  for (const i of flooded) {
    const until = sim.tick + Math.round((rng.range(14, 30) - dist[i] * 3) * TICKS_PER_HOUR);
    world.flooded.set(i, Math.max(world.flooded.get(i) ?? 0, until));
    world.dirty.add(i);
    world.fire[i] = 0;
    if (world.farm[i] && world.plant[i] === P.CROP && rng.chance(0.8)) {
      world.setPlant(i, P.NONE);
      crops++;
    }
    const st = world.items.get(i);
    if (st && rng.chance(0.6)) {
      world.items.delete(i);
      items += st.qty;
    }
    const bid = world.buildingAt[i];
    if (bid >= 0) {
      const b = world.buildings.get(bid);
      if (b && BUILDINGS[b.type].flammable) {
        b.hp -= 4;
        wet++;
        if (b.hp <= 0) sim.destroyBuilding(b, 'washed away by the flood');
      }
    }
  }
  // stores standing in the water lose some of what they hold
  const soaked = [...world.buildings.values()].filter((b) => b.built && BUILDINGS[b.type].storage && world.flooded.has(world.idx(b.x + 1, b.y + 1)));
  let spoiled = 0;
  if (soaked.length) {
    const share = soaked.length / Math.max(1, world.countBuildings((b) => b.built && BUILDINGS[b.type].storage));
    for (const k of ['grain', 'berries', 'meal', 'bread', 'cabbage', 'wood']) {
      const lost = Math.floor((world.inventory[k] ?? 0) * 0.25 * share);
      world.inventory[k] -= lost;
      spoiled += lost;
    }
  }
  const where = flooded.length > 450 ? 'Wide swathes of the land' : 'The low ground';
  sim.log(`The waters rise! ${where} near the river and shore flood. ` +
    `${crops ? `${crops} crops drowned` : 'No crops were lost'}${items + spoiled ? `, and ${items + spoiled} goods were swept away or spoiled` : ''}.`, 'bad');
  if (crops + items + spoiled + wet > 4) landColony(sim, 'flooded');
  sim.stats.catastrophes = (sim.stats.catastrophes ?? 0) + 1;
  return flooded.length;
}

function tickFloods(sim) {
  const { world, rng } = sim;
  if (!world.flooded.size || sim.tick % 30 !== 0) return;
  let receded = 0;
  for (const [i, until] of world.flooded) {
    world.fire[i] = 0;
    if (until > sim.tick) continue;
    world.flooded.delete(i);
    world.dirty.add(i);
    receded++;
    // the flood leaves rich silt behind
    const t = world.terrain[i];
    if ((t === T.GRASS || t === T.DIRT || t === T.SAND) && world.buildingAt[i] < 0 && rng.chance(0.3)) world.setTerrain(i, T.SOIL);
  }
  if (receded && !world.flooded.size) sim.log('The flood waters recede, leaving rich silt on the fields.', 'info');
}

// ------------------------------------------------------------------ tornado

/** A whirlwind touches down at (x, y), drifting toward (tx, ty). */
export function startTornado(sim, x, y, tx, ty) {
  const { rng } = sim;
  const ang = Math.atan2(ty - y, tx - x) + rng.range(-0.4, 0.4);
  sim.disasters.tornadoes.push({ x, y, ang, until: sim.tick + rng.int(5, 9) * TICKS_PER_HOUR, hits: 0 });
  sim.log('A tornado touches down! The settlers run for cover.', 'bad');
  sim.stats.catastrophes = (sim.stats.catastrophes ?? 0) + 1;
}

function tickTornadoes(sim) {
  const list = sim.disasters.tornadoes;
  if (!list.length) return;
  const { world, rng } = sim;
  for (const tw of list) {
    tw.x += Math.cos(tw.ang) * 0.06;
    tw.y += Math.sin(tw.ang) * 0.06;
    if (sim.tick % 10 === 0) tw.ang += rng.range(-0.25, 0.25);
    if (sim.tick % 4 !== 0) continue;
    const cx = Math.round(tw.x), cy = Math.round(tw.y);
    const hitBuildings = new Set();
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy > 5) continue;
        const x = cx + dx, y = cy + dy;
        if (!world.inBounds(x, y)) continue;
        const i = world.idx(x, y);
        world.fire[i] = 0;
        const bid = world.buildingAt[i];
        if (bid >= 0) hitBuildings.add(bid);
        if (world.plant[i] === P.TREE && rng.chance(0.08)) {
          world.setPlant(i, P.NONE);
          world.dropItem(world.idx(Math.max(0, Math.min(world.w - 1, x + rng.int(-3, 3))), Math.max(0, Math.min(world.h - 1, y + rng.int(-3, 3)))), 'wood', rng.int(2, 5));
        } else if (world.plant[i] === P.CROP && rng.chance(0.25)) {
          world.setPlant(i, P.NONE);
        } else if (world.plant[i] === P.BUSH && rng.chance(0.15)) world.setPlant(i, P.NONE);
        const st = world.items.get(i);
        if (st && rng.chance(0.3)) {
          world.items.delete(i);
          const nx = Math.max(0, Math.min(world.w - 1, x + rng.int(-7, 7))), ny = Math.max(0, Math.min(world.h - 1, y + rng.int(-7, 7)));
          const j = world.idx(nx, ny);
          if (world.passable(j)) world.dropItem(j, st.type, Math.ceil(st.qty * 0.7));
        }
      }
    }
    for (const bid of hitBuildings) {
      const b = world.buildings.get(bid);
      if (!b || b.type === 'grave') continue;
      b.hp -= rng.int(2, 6) * (BUILDINGS[b.type].flammable ? 1 : 0.4);
      tw.hits++;
      if (b.hp <= 0) sim.destroyBuilding(b, 'torn apart by a tornado');
    }
    for (const p of world.pawnsNear(cx, cy, 1, (o) => !o.dead && !o.left)) {
      if (rng.chance(0.12)) damage(sim, p, rng.range(3, 9), 'a tornado', 'blunt');
    }
    if (sim.tick % 40 === 0) sim.effects.push({ type: 'dust', x: tw.x, y: tw.y, t: 0, life: 30 });
  }
  const done = list.filter((tw) => tw.until <= sim.tick || tw.x < -3 || tw.y < -3 || tw.x > world.w + 3 || tw.y > world.h + 3);
  for (const tw of done) {
    sim.log('The tornado blows itself out.', 'info');
    if (tw.hits > 8) landColony(sim, 'tornado');
  }
  sim.disasters.tornadoes = list.filter((tw) => !done.includes(tw));
}

/** The nearest active tornado within r tiles, for settlers to flee from. */
export function tornadoNear(sim, p, r) {
  for (const tw of sim.disasters.tornadoes) {
    if (Math.abs(tw.x - p.x) <= r && Math.abs(tw.y - p.y) <= r) return tw;
  }
  return null;
}

// ------------------------------------------------------------------ ash winter

export function startEruption(sim) {
  addCondition(sim, 'ashfall', sim.rng.int(60, 108));
  sim.env.shake = 60;
  sim.log('Far away a mountain splits open with a roar. Ash darkens the sky, and the air turns bitter cold.', 'bad');
  sim.stats.catastrophes = (sim.stats.catastrophes ?? 0) + 1;
}

// ------------------------------------------------------------------ plague rats

export function startRats(sim, n) {
  const count = sim.spawnAnimals('rat', n);
  if (!count) return 0;
  for (const a of sim.world.pawns) if (a.species === 'rat' && !a.leaveAt) a.leaveAt = sim.tick + sim.rng.int(30, 54) * TICKS_PER_HOUR;
  sim.log(`A swarm of ${count} plague rats scurries toward the stores!`, 'bad');
  landColony(sim, 'pests');
  sim.stats.catastrophes = (sim.stats.catastrophes ?? 0) + 1;
  return count;
}

/** Rats gnaw at whatever food is kept in this store; now and then they carry fever. */
export function ratsFeed(sim, rat) {
  const { world, rng } = sim;
  const order = ['grain', 'bread', 'berries', 'cabbage', 'meal', 'meat', 'fish'];
  let ate = 0;
  for (const k of order) {
    if ((world.inventory[k] ?? 0) > 0) {
      const n = Math.min(world.inventory[k], rng.int(1, 3));
      world.inventory[k] -= n;
      ate += n;
      if (ate >= 2) break;
    }
  }
  sim.stats.ratEaten = (sim.stats.ratEaten ?? 0) + ate;
  if (rng.chance(0.025)) {
    const near = world.colonists().filter((p) => !p.disease && Math.max(Math.abs(p.x - rat.x), Math.abs(p.y - rat.y)) <= 8);
    if (near.length) {
      const p = rng.pick(near);
      sim.infect(p, 'flu', true);
      sim.log(`${p.first} has caught a fever from the rats.`, 'bad', p.id);
    }
  }
  return ate;
}

// ------------------------------------------------------------------ locusts

export function startLocusts(sim, x, y) {
  sim.disasters.swarms.push({ x, y, until: sim.tick + sim.rng.int(14, 26) * TICKS_PER_HOUR, eaten: 0 });
  sim.log('The sky hums. A locust swarm descends on the land!', 'bad');
  sim.stats.catastrophes = (sim.stats.catastrophes ?? 0) + 1;
}

function tickSwarms(sim) {
  const list = sim.disasters.swarms;
  if (!list.length || sim.tick % 10 !== 0) return;
  const { world, rng } = sim;
  const heavyRain = WEATHER[sim.env.weather].rain >= 0.6;
  for (const s of list) {
    // drift toward the nearest field, otherwise with the wind
    let target = null, bd = Infinity;
    for (const i of sim.farmTiles) {
      if (world.plant[i] !== P.CROP) continue;
      const d = Math.abs(world.tx(i) - s.x) + Math.abs(world.ty(i) - s.y);
      if (d < bd) {
        bd = d;
        target = i;
      }
    }
    if (target != null && bd < 80) {
      const tx = world.tx(target), ty = world.ty(target);
      const len = Math.hypot(tx - s.x, ty - s.y) || 1;
      const step = Math.min(len, 0.9);
      s.x += ((tx - s.x) / len) * step + rng.range(-0.4, 0.4);
      s.y += ((ty - s.y) / len) * step + rng.range(-0.4, 0.4);
    } else {
      s.x += sim.env.wind.x * 0.8 + rng.range(-0.6, 0.6);
      s.y += sim.env.wind.y * 0.8 + rng.range(-0.6, 0.6);
    }
    const cx = Math.round(s.x), cy = Math.round(s.y);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = cx + dx, y = cy + dy;
        if (!world.inBounds(x, y)) continue;
        const i = world.idx(x, y);
        if (world.plant[i] === P.CROP && rng.chance(0.18)) {
          world.setPlant(i, P.NONE);
          s.eaten++;
        } else if (world.plant[i] === P.BUSH && world.growth[i] > 0.2 && rng.chance(0.1)) world.growth[i] = 0;
      }
    }
    if (heavyRain) s.until = Math.min(s.until, sim.tick + 2 * TICKS_PER_HOUR);
  }
  const done = list.filter((s) => s.until <= sim.tick || s.x < -6 || s.y < -6 || s.x > world.w + 6 || s.y > world.h + 6);
  for (const s of done) sim.log(`The locusts move on${s.eaten ? `, having devoured ${s.eaten} crops` : ''}.`, s.eaten > 10 ? 'bad' : 'info');
  sim.disasters.swarms = list.filter((s) => !done.includes(s));
}

// ------------------------------------------------------------------ tick

export function tickDisasters(sim) {
  tickFloods(sim);
  tickTornadoes(sim);
  tickSwarms(sim);
  if (sim.tick % TICKS_PER_DAY === 0 && hasCondition(sim, 'ashfall')) landColony(sim, 'ashsky');
}
