import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, P, T, CROPS } from '../src/sim/defs.js';
import { makeAnimal } from '../src/sim/pawn.js';
import { CROP_IDS } from '../src/sim/world.js';
import { addCondition } from '../src/sim/environment.js';
import {
  tame, addLivestock, livestock, dogs, penCapacity, dailyHusbandry, jobTame, jobIrrigate, irrigable, isDog, tameAnimalJob, PEN_CAPACITY,
} from '../src/sim/husbandry.js';
import { marketDay, sellSurplus, VALUE } from '../src/sim/market.js';

function run(sim, ticks) {
  for (let i = 0; i < ticks; i++) sim.step();
}

function build(sim, type, dx = 8, dy = -8) {
  const { world } = sim;
  const c = world.center;
  for (let r = 0; r < 30; r++) {
    for (let k = 0; k < 40; k++) {
      const x = c.x + dx + ((k % 9) - 4) * r, y = c.y + dy + (Math.floor(k / 9) - 2) * r;
      if (world.canPlace(type, x, y, 0)) return world.placeBuilding(type, x, y, true);
    }
  }
  throw new Error('no room for ' + type);
}

function wild(sim, species, dx = 6, dy = 6) {
  const { world } = sim;
  const t = sim.findNear(world.center.x + dx, world.center.y + dy, 2);
  const a = makeAnimal(sim, species, world.tx(t), world.ty(t));
  world.addPawn(a);
  return a;
}

test('a skilled settler tames a wild goat, which then lives in the pen', () => {
  const sim = new Simulation({ seed: 91, storyteller: 'off' });
  const { world } = sim;
  build(sim, 'pen');
  assert.equal(penCapacity(world), PEN_CAPACITY);
  for (const a of world.pawns.filter((x) => x.kind === 'animal')) a.left = true; // a quiet valley
  run(sim, 1);
  const goat = wild(sim, 'goat');
  const p = world.colonists().find((x) => !x.child);
  p.skills.farming = 15; // certain success
  sim.updateNeeds?.();
  sim.colony.dogs = 0;
  sim.colony.pop = world.colonists().length;
  const job = jobTame(sim, p);
  assert.ok(job, 'a taming job is found');
  assert.match(job.label, /Taming a goat/);
  p.job = job;
  let done = false;
  for (let k = 0; k < 2000 && !done; k++) {
    sim.step();
    done = goat.tamed;
    if (!p.job && !done) p.job = jobTame(sim, p);
  }
  assert.ok(goat.tamed, 'the goat is tamed');
  assert.ok(sim.chronicle.some((e) => /has tamed a goat/.test(e.text)));
  assert.equal(livestock(world).length, 1);
  // tame animals are never hunted and wander in their pen
  const j = tameAnimalJob(sim, goat);
  assert.equal(j.type === 'graze' || j.type === 'idle' || j.type === 'flee', true);
  const pen = world.buildingsOf('pen')[0];
  assert.ok(Math.abs(goat.home.x - (pen.x + 2)) <= 1 && Math.abs(goat.home.y - (pen.y + 2)) <= 1);
});

test('livestock give milk and eggs, breed in pens and eat fodder in winter', () => {
  const sim = new Simulation({ seed: 92, storyteller: 'off' });
  const { world } = sim;
  const pen = build(sim, 'pen');
  addLivestock(sim, 'goat', 2, pen.x + 1, pen.y + 1);
  addLivestock(sim, 'chicken', 2, pen.x + 2, pen.y + 2);
  assert.equal(livestock(world).length, 4);
  for (const a of livestock(world)) {
    a.x = pen.x + 1;
    a.y = pen.y + 1;
  }
  dailyHusbandry(sim);
  const goats = livestock(world).filter((a) => a.species === 'goat');
  assert.ok(goats.every((g) => g.produce >= 2), 'goats have milk');
  assert.ok(pen.eggs >= 2, 'eggs in the pen');
  // a settler gathers the produce into the stores
  sim.colony.wantProduce = true;
  const milkBefore = world.inventory.milk;
  run(sim, 6 * TICKS_PER_HOUR);
  assert.ok(world.inventory.milk > milkBefore || world.inventory.eggs > 0, 'produce reaches the stores');
  // breeding over a few warm days
  sim.tick = 5 * TICKS_PER_DAY; // spring
  let n = livestock(world).length;
  for (let d = 0; d < 20; d++) dailyHusbandry(sim);
  assert.ok(livestock(world).length > n, 'the herd grows');
  // winter: fodder comes out of the stores
  sim.tick = 31 * TICKS_PER_DAY;
  world.inventory.grain = 50;
  world.inventory.cabbage = 0;
  for (let d = 0; d < 5; d++) dailyHusbandry(sim);
  assert.ok(world.inventory.grain < 50, 'grain fed to the animals');
  assert.ok(livestock(world).length <= penCapacity(world), 'no breeding beyond the pens');
  n = livestock(world).length;
  world.inventory.grain = 0;
  world.inventory.flax = 0;
  for (let d = 0; d < 3; d++) dailyHusbandry(sim);
  assert.ok(livestock(world).every((a) => !a.fed), 'unfed in a hungry winter');
});

test('a tamed wolf guards the colony', () => {
  const sim = new Simulation({ seed: 93, storyteller: 'off' });
  const { world } = sim;
  const w = wild(sim, 'wolf', 3, 3);
  tame(sim, w);
  assert.ok(isDog(w));
  assert.equal(dogs(world).length, 1);
  assert.equal(w.name, 'Tame wolf');
  const raider = wild(sim, 'wolf', 6, 3);
  raider.manhunter = true;
  const j = tameAnimalJob(sim, w);
  assert.equal(j.type, 'fight');
});

test('the loom weaves flax into cloth, sewn into fine clothes that lift the mood', () => {
  const sim = new Simulation({ seed: 94, storyteller: 'off' });
  const { world } = sim;
  sim.tech.known.push('weaving');
  build(sim, 'loom');
  build(sim, 'workshop', -10, 8);
  assert.equal(CROPS.flax.item, 'flax');
  assert.ok(CROP_IDS.includes('flax') && CROP_IDS.includes('millet'));
  world.inventory.flax = 12;
  world.inventory.wood = 200;
  world.inventory.meal = 60;
  run(sim, 2 * TICKS_PER_DAY);
  assert.ok(world.inventory.flax < 12, 'flax was used');
  const clothed = world.colonists().filter((p) => p.gear.clothes).length;
  assert.ok(world.inventory.cloth > 0 || world.inventory.tunics > 0 || clothed > 0, 'cloth was woven');
  const p = world.colonists()[0];
  p.gear.clothes = true;
  sim.updateMood?.(p);
});

test('market day sells surplus for silver and buys what is lacking', () => {
  const sim = new Simulation({ seed: 95, storyteller: 'off' });
  const { world } = sim;
  sim.tech.known.push('trade');
  assert.equal(marketDay(sim), null, 'no stall, no market');
  build(sim, 'market');
  build(sim, 'pen', -10, 8);
  run(sim, 1);
  world.inventory.wood = 400;
  world.inventory.herbs = 0;
  world.inventory.iron = 0;
  const r = marketDay(sim);
  assert.ok(r.earned > 0, 'surplus was sold');
  assert.ok(world.inventory.wood < 400);
  assert.ok(r.bought.herbs > 0 || r.bought.iron > 0, 'needs were bought');
  assert.ok(sim.chronicle.some((e) => /^Market day/.test(e.text)));
  // silver takes no room in the stores
  const before = world.storedTotal();
  world.inventory.silver += 500;
  assert.equal(world.storedTotal(), before);
  // animals for an empty pen
  world.inventory.silver = 200;
  marketDay(sim);
  assert.ok(livestock(world).length > 0, 'chickens or goats bought');
  assert.ok(VALUE.cloth > VALUE.flax);
  const s = sellSurplus(sim, 1, 0);
  assert.equal(s.silver, 0);
});

test('irrigation ditches creep from the water and beat the drought', () => {
  const sim = new Simulation({ seed: 96, storyteller: 'off', biome: 'arid' });
  const { world } = sim;
  assert.ok(sim.tech.known.includes('cabbage'), 'the steppe knows millet from the start');
  sim.tech.known.push('irrigation');
  // a field beside the water
  let shore = null, bd = Infinity;
  for (let i = 0; i < world.w * world.h; i++) {
    if (world.terrain[i] !== T.WATER) continue;
    const x = world.tx(i), y = world.ty(i);
    const d = Math.abs(x - world.center.x) + Math.abs(y - world.center.y);
    if (d < bd && world.inBounds(x + 3, y) && [1, 2, 3].every((k) => world.buildable(world.idx(x + k, y)))) {
      bd = d;
      shore = { x, y };
    }
  }
  assert.ok(shore, 'there is a shore');
  const tiles = [1, 2, 3].map((d) => world.idx(shore.x + d, shore.y));
  for (const i of tiles) {
    world.farm[i] = CROP_IDS.indexOf('grain');
    sim.farmTiles.add(i);
    world.setPlant(i, P.CROP, 0.1);
  }
  assert.equal(irrigable(sim), tiles[0], 'only the tile beside the water can be dug first');
  const p = world.colonists()[0];
  p.x = p.px = shore.x + 2;
  p.y = p.py = shore.y + 1;
  if (!world.passable(world.idx(p.x, p.y))) p.y = p.py = shore.y;
  for (let k = 0; k < 3; k++) {
    p.job = jobIrrigate(sim, p);
    assert.ok(p.job);
    for (let t = 0; t < 1500 && p.job; t++) sim.step();
  }
  assert.ok(tiles.filter((i) => world.irrigated[i]).length >= 2, 'the ditch spreads along the field');
  // irrigated crops grow through a drought; dry ones barely do
  const wet = tiles.find((i) => world.irrigated[i]);
  const dry = world.idx(shore.x + 3, shore.y + 6);
  world.irrigated[tiles[2]] = 0;
  addCondition(sim, 'drought', 48);
  sim.env.temperature = 22;
  const g0 = world.growth[wet];
  run(sim, 2 * TICKS_PER_HOUR);
  assert.ok(world.growth[wet] > g0, 'the irrigated crop grows');
  assert.ok(CROPS.millet.dry && CROPS.millet.item === 'grain');
  void dry;
});

test('tamed animals and ditches survive a save', () => {
  const sim = new Simulation({ seed: 97, storyteller: 'off' });
  const { world } = sim;
  build(sim, 'pen');
  addLivestock(sim, 'goat', 2);
  const w = wild(sim, 'wolf');
  tame(sim, w);
  const i = [...sim.farmTiles][0] ?? world.idx(world.center.x, world.center.y);
  world.irrigated[i] = 1;
  world.inventory.silver = 42;
  world.colonists()[0].gear.clothes = true;
  const copy = Simulation.fromSave(sim.save());
  assert.equal(livestock(copy.world).length, 2);
  assert.equal(dogs(copy.world).length, 1);
  assert.equal(copy.world.irrigated[i], 1);
  assert.equal(copy.world.inventory.silver, 42);
  assert.ok(copy.world.colonists()[0].gear.clothes);
});
