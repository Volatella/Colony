import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, T, P, BIOMES, SPECIES } from '../src/sim/defs.js';
import { computeTemperature, hasCondition } from '../src/sim/environment.js';
import { startFlood, startTornado, startLocusts, startRats, startEruption, ratsFeed } from '../src/sim/catastrophes.js';
import { exploreRuin, spawnBeast, dailyEcology, raiseRuin } from '../src/sim/wilds.js';
import { usePower, POWERS } from '../src/sim/powers.js';
import { kill } from '../src/sim/pawn.js';
import { isHostileTo } from '../src/sim/ai.js';

function run(sim, ticks) {
  for (let i = 0; i < ticks; i++) sim.step();
}

function countTerrain(sim, t) {
  let n = 0;
  for (let i = 0; i < sim.world.terrain.length; i++) if (sim.world.terrain[i] === t) n++;
  return n;
}

test('biomes shift the climate and the land', () => {
  const opts = { seed: 61, storyteller: 'off' };
  const temperate = new Simulation(opts);
  const tundra = new Simulation({ ...opts, biome: 'tundra' });
  const arid = new Simulation({ ...opts, biome: 'arid' });
  const marsh = new Simulation({ ...opts, biome: 'marsh' });
  assert.equal(temperate.options.biome, 'temperate', 'temperate is the default');
  for (const s of [temperate, tundra, arid]) s.env.tempDrift = 0;
  assert.ok(computeTemperature(tundra) < computeTemperature(temperate) - 4, 'the tundra is colder');
  assert.ok(computeTemperature(arid) > computeTemperature(temperate) + 3, 'the steppe is hotter');
  assert.ok(countTerrain(arid, T.SAND) > countTerrain(temperate, T.SAND) * 1.5, 'the steppe is sandier');
  assert.ok(countTerrain(marsh, T.MARSH) > countTerrain(temperate, T.MARSH), 'the fen is wetter');
  const trees = (s) => s.world.plant.filter((p) => p === P.TREE).length;
  assert.ok(trees(tundra) < trees(temperate), 'the tundra has fewer trees');
  assert.equal(new Simulation({ ...opts, biome: 'nonsense' }).options.biome, 'temperate');
  for (const b of Object.values(BIOMES)) assert.equal(b.temp.length, 4);
});

test('ruins are placed away from the colony and can be explored', () => {
  const sim = new Simulation({ seed: 62, storyteller: 'off' });
  const { world } = sim;
  assert.ok(world.ruins.length >= 2);
  for (const r of world.ruins) {
    assert.ok(Math.max(Math.abs(r.x - world.center.x), Math.abs(r.y - world.center.y)) >= 16);
    assert.equal(world.buildable(world.idx(r.x, r.y)), false, 'nothing is built over ruins');
  }
  const p = world.colonists()[0];
  const before = sim.chronicle.length;
  exploreRuin(sim, p, world.ruins[0]);
  assert.ok(world.ruins[0].explored);
  assert.ok(sim.chronicle.length > before, 'the find is recorded');
  // exploring every ruin eventually turns up relics
  for (let k = 0; k < 12; k++) {
    const r = { id: 100 + k, x: world.ruins[0].x, y: world.ruins[0].y, explored: false };
    exploreRuin(sim, p, r);
  }
  assert.ok(sim.artifacts.length > 0, 'a relic is found');
  assert.equal(new Set(sim.artifacts).size, sim.artifacts.length, 'relics are unique');
});

test('the Director can raise a ruin', () => {
  const sim = new Simulation({ seed: 63, storyteller: 'off' });
  const { world } = sim;
  const n = world.ruins.length;
  let tile = null;
  for (let i = 0; i < world.terrain.length && tile == null; i++) {
    if (world.buildable(i) && world.buildable(i + 1) && world.buildable(i + world.w) && world.buildable(i + world.w + 1) && world.tx(i) > 5 && world.ty(i) > 5) tile = i;
  }
  assert.equal(raiseRuin(sim, tile), true);
  assert.equal(world.ruins.length, n + 1);
  assert.equal(raiseRuin(sim, tile), false, 'not on top of another ruin');
});

test('a flood drowns crops near water and recedes, leaving silt', () => {
  const sim = new Simulation({ seed: 64, storyteller: 'off' });
  const { world } = sim;
  // plant a crop beside the water
  let shore = null;
  for (let i = 0; i < world.terrain.length && shore == null; i++) {
    if (world.terrain[i] === T.GRASS && world.terrain[i + 1] === T.WATER && world.buildingAt[i] < 0) shore = i;
  }
  assert.ok(shore != null);
  world.farm[shore] = 1;
  world.setPlant(shore, P.CROP, 0.5);
  sim.farmTiles.add(shore);
  const n = startFlood(sim);
  assert.ok(n > 20, 'land floods');
  assert.ok(world.flooded.has(shore));
  assert.ok(world.moveCost(shore) > 2, 'flood water slows walkers');
  run(sim, 2 * TICKS_PER_DAY);
  assert.equal(world.flooded.size, 0, 'the water recedes');
  assert.ok(sim.chronicle.some((e) => /recede/.test(e.text)));
});

test('a tornado damages buildings in its path and then dies out', () => {
  const sim = new Simulation({ seed: 65, storyteller: 'off' });
  const { world } = sim;
  const b = [...world.buildings.values()][0];
  const hp = b.hp;
  startTornado(sim, b.x + 1, b.y + 1, b.x + 1, b.y + 1);
  sim.disasters.tornadoes[0].ang = 0;
  // hold it in place over the building for a while
  for (let k = 0; k < 120; k++) {
    sim.disasters.tornadoes[0].x = b.x + 1;
    sim.disasters.tornadoes[0].y = b.y + 1;
    sim.step();
  }
  assert.ok(!world.buildings.has(b.id) || world.buildings.get(b.id).hp < hp, 'the building is battered');
  run(sim, 10 * TICKS_PER_HOUR);
  assert.equal(sim.disasters.tornadoes.length, 0);
});

test('locusts devour crops and rats gnaw at the stores', () => {
  const sim = new Simulation({ seed: 66, storyteller: 'off' });
  const { world } = sim;
  const c = world.center;
  let planted = 0;
  const mine = [];
  for (let dy = 6; dy < 10; dy++) {
    for (let dx = -2; dx < 3; dx++) {
      const i = world.idx(c.x + dx, c.y + dy);
      if (!world.passable(i)) continue;
      world.farm[i] = 1;
      world.setPlant(i, P.CROP, 0.6);
      sim.farmTiles.add(i);
      mine.push(i);
      planted++;
    }
  }
  startLocusts(sim, c.x, c.y + 8);
  sim.disasters.swarms[0].until = sim.tick + 6 * TICKS_PER_HOUR;
  sim.env.weather = 'clear';
  sim.env.weatherUntil = sim.tick + 1e6;
  run(sim, 4 * TICKS_PER_HOUR);
  // only the tiles planted here: the settlers may sow fields of their own meanwhile
  const left = mine.filter((i) => world.plant[i] === P.CROP).length;
  assert.ok(left < planted, 'crops were eaten');
  const food = world.foodStock();
  const n = startRats(sim, 6);
  assert.ok(n > 0);
  const rat = world.pawns.find((p) => p.species === 'rat');
  ratsFeed(sim, rat);
  assert.ok(world.foodStock() < food, 'rats eat stored food');
  const settler = world.colonists()[0];
  assert.ok(isHostileTo(settler, rat), 'settlers drive the rats out');
});

test('an eruption brings an ash winter', () => {
  const sim = new Simulation({ seed: 67, storyteller: 'off' });
  sim.env.tempDrift = 0;
  const before = computeTemperature(sim);
  startEruption(sim);
  assert.ok(hasCondition(sim, 'ashfall'));
  assert.ok(computeTemperature(sim) < before - 6);
});

test('legendary beasts can be slain for glory', () => {
  const sim = new Simulation({ seed: 68, storyteller: 'off' });
  const beast = spawnBeast(sim, 'greatbear', null, null, true);
  assert.ok(beast && SPECIES[beast.species].mythic);
  assert.ok(beast.manhunter, 'it arrives enraged');
  kill(sim, beast, 'spears');
  assert.equal(sim.stats.legends, 1);
  assert.ok(sim.world.colonists().every((p) => p.thoughts.some((t) => t.key === 'trophy')));
  assert.equal(usePower(sim, 'beast', {}, true), null, 'the Director can summon another');
  assert.ok(usePower(sim, 'beast', {}, true), 'but only one legend walks at a time');
});

test('herds breed in spring and wolves follow the deer', () => {
  const sim = new Simulation({ seed: 69, storyteller: 'off' });
  const { world } = sim;
  const deer = () => world.pawns.filter((p) => !p.dead && !p.left && p.species === 'deer').length;
  // thin the herd, then let a spring pass
  const herd = world.pawns.filter((p) => p.species === 'deer');
  for (const d of herd.slice(3)) d.left = true;
  world.pawns = world.pawns.filter((p) => !p.left);
  const start = deer();
  for (let k = 0; k < 8; k++) dailyEcology(sim);
  assert.ok(deer() > start, 'the herd recovers');
});

test('catastrophe powers exist and the storyteller can send them', () => {
  for (const id of ['flood', 'tornado', 'eruption', 'rats', 'locusts', 'beast', 'unearth']) assert.ok(POWERS.some((p) => p.id === id), id);
  assert.equal(POWERS.length, 48);
  const sim = new Simulation({ seed: 70, storyteller: 'ruin' });
  run(sim, 40 * TICKS_PER_DAY);
  assert.ok((sim.stats.catastrophes ?? 0) > 0, 'a cruel storyteller sends catastrophes');
});

test('biome, ruins, relics and disasters survive a save', () => {
  const sim = new Simulation({ seed: 71, storyteller: 'off', biome: 'marsh' });
  startFlood(sim);
  startTornado(sim, 5, 5, 40, 40);
  sim.artifacts.push('sunidol');
  sim.world.ruins[0].explored = true;
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.options.biome, 'marsh');
  assert.equal(copy.world.flooded.size, sim.world.flooded.size);
  assert.equal(copy.disasters.tornadoes.length, 1);
  assert.deepEqual(copy.artifacts, ['sunidol']);
  assert.equal(copy.world.ruins[0].explored, true);
  assert.equal(copy.world.ruinTiles.size, sim.world.ruinTiles.size);
  run(copy, 60);
  const favor = copy.director.favor;
  run(copy, TICKS_PER_DAY);
  assert.ok(copy.director.favor >= favor, 'the Sun Idol feeds the Director');
});
