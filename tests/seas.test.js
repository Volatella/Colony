import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, T, SPECIES } from '../src/sim/defs.js';
import { findPath } from '../src/sim/path.js';
import {
  findDockSite, berthOf, jobBuildBoat, jobSeaFish, capsize, startSquall, boatsAtSea, MAX_FISH,
} from '../src/sim/seas.js';
import { usePower } from '../src/sim/powers.js';
import { available } from '../src/sim/tech.js';
import { makeAnimal } from '../src/sim/pawn.js';
import { personOf } from '../src/sim/legacy.js';

function run(sim, ticks, until = null) {
  for (let i = 0; i < ticks; i++) {
    sim.step();
    if (until && until()) return i;
  }
  return ticks;
}

function coast(seed) {
  const sim = new Simulation({ seed, biome: 'coast', storyteller: 'off' });
  sim.tech.known.push('boats');
  sim.world.inventory.wood = 300;
  sim.world.inventory.meal = 80;
  return sim;
}

function harbour(sim) {
  const spot = findDockSite(sim);
  assert.ok(spot, 'a dock site on the shore');
  return sim.world.placeBuilding('dock', spot.x, spot.y, true);
}

/** Give a settler a boat-fishing job and run it out. */
function fishOnce(sim, p) {
  p.job = jobSeaFish(sim, p);
  assert.ok(p.job, 'a fishing trip was found');
  p.job.started = sim.tick;
  p.waitUntil = 0;
  return p.job;
}

test('the coastal map has a sea along one edge and a beach', () => {
  for (const seed of [1, 2, 3]) {
    const sim = new Simulation({ seed, biome: 'coast', storyteller: 'off' });
    const { world } = sim;
    const edges = [
      Array.from({ length: world.h }, (_, y) => world.idx(0, y)),
      Array.from({ length: world.h }, (_, y) => world.idx(world.w - 1, y)),
      Array.from({ length: world.w }, (_, x) => world.idx(x, 0)),
      Array.from({ length: world.w }, (_, x) => world.idx(x, world.h - 1)),
    ];
    const wet = edges.map((e) => e.filter((i) => world.terrain[i] <= T.WATER).length / e.length);
    assert.ok(Math.max(...wet) > 0.8, `seed ${seed}: one edge is open sea (${wet.map((v) => v.toFixed(2))})`);
    assert.ok(sim.seas.deep > 600, 'plenty of deep water');
    assert.ok(sim.tech.known.includes('fishing'), 'coast folk start out knowing how to fish');
    let fished = 0;
    for (let i = 0; i < world.fish.length; i++) if (world.fish[i] > 0) fished++;
    assert.equal(fished, sim.seas.deep, 'every deep tile has fish');
    assert.ok(findDockSite(sim), 'there is somewhere for a harbour');
  }
});

test('deep water stops walkers but carries boats', () => {
  const sim = coast(11);
  const { world } = sim;
  const dock = harbour(sim);
  const berth = berthOf(world, dock);
  assert.ok(berth >= 0);
  const home = world.idx(world.center.x, world.center.y);
  // a deep tile a little way out
  const far = findPath(world, berth, { water: true, match: (i) => world.terrain[i] === T.DEEP && Math.abs(world.tx(i) - world.tx(berth)) + Math.abs(world.ty(i) - world.ty(berth)) > 8, maxNodes: 5000 });
  assert.ok(far, 'boats can cross open water');
  assert.ok(far.path.every((i) => world.terrain[i] <= T.WATER), 'a boat never leaves the water');
  assert.equal(findPath(world, home, { goal: far.end, maxNodes: 20000 }), null, 'nobody walks onto deep water');
});

test('boatbuilding needs fishing, and a dock builds boats', () => {
  const sim = new Simulation({ seed: 12, biome: 'temperate', storyteller: 'off' });
  sim.tech.known = sim.tech.known.filter((t) => t !== 'fishing');
  assert.ok(!available(sim).some((t) => t.id === 'boats'), 'boats need fishing first');
  sim.tech.known.push('fishing');
  assert.ok(available(sim).some((t) => t.id === 'boats') || sim.tech.era === 0);

  const c = coast(13);
  assert.equal(jobBuildBoat(c, c.world.colonists()[0]), null, 'no dock, no boat');
  harbour(c);
  const p = c.world.colonists()[0];
  const wood = c.world.inventory.wood;
  p.job = jobBuildBoat(c, p);
  assert.ok(p.job, 'a boat can be built');
  run(c, TICKS_PER_DAY, () => c.seas.boats.length > 0);
  assert.equal(c.seas.boats.length, 1);
  assert.ok(c.world.inventory.wood <= wood - 30, 'the boat cost wood');
  assert.ok(c.chronicle.some((e) => /built a fishing boat/.test(e.text)));
});

test('boats fish the deep grounds for a rich catch, and the grounds thin', () => {
  const sim = coast(14);
  const { world } = sim;
  const dock = harbour(sim);
  sim.seas.boats.push({ id: 1, name: 'Gull', dock: dock.id, crew: null, state: 'docked', away: 0 });
  sim.seas.nextBoat = 2;
  const p = world.colonists()[0];
  p.skills.farming = 6;
  const job = fishOnce(sim, p);
  // remember the ground it is heading for
  const ground = job.toils[2].tile;
  const before = world.fish[ground];
  let wasAfloat = false;
  run(sim, TICKS_PER_DAY, () => {
    if (p.boat != null) {
      wasAfloat = true;
      assert.ok(world.terrain[world.idx(p.x, p.y)] <= T.WATER, 'aboard, the settler stays on the water');
    }
    return p.job !== job;
  });
  assert.ok(wasAfloat, 'the settler went out in the boat');
  assert.equal(p.boat, null, 'and came home');
  assert.ok(world.terrain[world.idx(p.x, p.y)] > T.WATER, 'standing on dry land again');
  assert.ok(sim.seas.catch >= 3, `a good catch (${sim.seas.catch})`);
  assert.ok(world.fish[ground] < before, 'the shoal was thinned');
  assert.equal(sim.seas.boats[0].state, 'docked');
  // a day of regrowth brings some back
  const thin = world.fish[ground];
  sim.tick = Math.ceil(sim.tick / TICKS_PER_DAY) * TICKS_PER_DAY - 1;
  sim.step();
  assert.ok(world.fish[ground] > thin || world.fish[ground] === MAX_FISH);
});

test('a squall can capsize a boat: the crew swims ashore or drowns', () => {
  let swam = 0, drowned = 0;
  for (const seed of [21, 22, 23, 24, 25, 26]) {
    const sim = coast(seed);
    const { world } = sim;
    const dock = harbour(sim);
    sim.seas.boats.push({ id: 1, name: 'Tern', dock: dock.id, crew: null, state: 'docked', away: 0 });
    const p = world.colonists()[0];
    fishOnce(sim, p);
    run(sim, TICKS_PER_DAY, () => p.boat != null && world.terrain[world.idx(p.x, p.y)] === T.DEEP);
    assert.equal(boatsAtSea(sim).length, 1, 'out on the water');
    assert.equal(startSquall(sim), null);
    assert.ok(sim.seas.squall);
    capsize(sim, sim.seas.boats[0]);
    assert.equal(sim.seas.boats.length, 0, 'the boat is lost');
    assert.equal(sim.seas.lost, 1);
    assert.equal(p.boat, null);
    if (p.dead) {
      drowned++;
      assert.ok(sim.chronicle.some((e) => /lost beneath the waves/.test(e.text)));
    } else {
      swam++;
      assert.ok(world.terrain[world.idx(p.x, p.y)] > T.WATER, 'the survivor is on land');
      assert.ok(p.thoughts.some((t) => t.key === 'shipwrecked' || /shipwreck/.test(t.label)));
    }
    // the squall passes on its own
    run(sim, 16 * TICKS_PER_HOUR);
    assert.equal(sim.seas.squall, null);
  }
  assert.equal(swam + drowned, 6);
  assert.ok(swam > 0, 'some swim for it');
});

test('Calm the Waters stills a squall and the Leviathan keeps to the deep', () => {
  const sim = coast(31);
  const { world } = sim;
  sim.director.favor = 500;
  sim.director.unlimited = true;
  assert.equal(usePower(sim, 'squall', {}), null);
  assert.ok(sim.seas.squall);
  assert.equal(usePower(sim, 'calmwaters', {}), null);
  assert.equal(sim.seas.squall, null);
  assert.equal(usePower(sim, 'leviathan', {}), null);
  const beast = world.pawns.find((a) => a.species === 'leviathan');
  assert.ok(beast && SPECIES.leviathan.swims);
  for (let k = 0; k < 6 * TICKS_PER_HOUR; k++) {
    sim.step();
    if (!beast.left && !beast.dead) assert.ok(world.terrain[world.idx(beast.x, beast.y)] <= T.WATER, 'it never comes ashore');
  }
  assert.match(usePower(sim, 'leviathan', {}) ?? '', /legend/);
  // inland there is nowhere for it
  const dry = new Simulation({ seed: 32, biome: 'arid', storyteller: 'off' });
  dry.director.unlimited = true;
  dry.seas.deep = 10;
  assert.match(usePower(dry, 'leviathan', {}) ?? '', /deep water/);
});

test('trade barges tie up at the dock with richer goods', () => {
  const sim = coast(41);
  harbour(sim);
  let barge = null;
  for (let k = 0; k < 10 && !barge; k++) {
    sim.spawnCaravan();
    barge = sim.caravans.find((c) => c.barge);
  }
  assert.ok(barge, 'a barge came');
  assert.ok(sim.chronicle.some((e) => /trade barge/.test(e.text)));
});

test('boats and fish stocks survive a save', () => {
  const sim = coast(51);
  const dock = harbour(sim);
  sim.seas.boats.push({ id: 1, name: 'Seal', dock: dock.id, crew: null, state: 'docked', away: 0 });
  sim.seas.catch = 42;
  const i = sim.world.fish.findIndex((v) => v > 0);
  sim.world.fish[i] = 7;
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.seas.boats[0].name, 'Seal');
  assert.equal(copy.seas.catch, 42);
  assert.equal(copy.world.fish[i], 7);
  assert.equal(copy.seas.deep, sim.seas.deep);
  run(copy, 60);
});

test('archers on the shore can bring down the Leviathan', () => {
  const sim = new Simulation({ seed: 3, biome: 'coast', storyteller: 'off' });
  const { world } = sim;
  // a shore tile near the colony with deep water two tiles out
  let shore = -1, deep = -1;
  for (let r = 1; r < 40 && deep < 0; r++) {
    for (let dy = -r; dy <= r && deep < 0; dy++) {
      for (let dx = -r; dx <= r && deep < 0; dx++) {
        const x = world.center.x + dx, y = world.center.y + dy;
        if (!world.inBounds(x, y)) continue;
        const i = world.idx(x, y);
        if (!world.passable(i) || world.terrain[i] <= T.WATER) continue;
        for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
          if (world.inBounds(x + a, y + b) && world.terrain[world.idx(x + a, y + b)] === T.DEEP) {
            shore = i;
            deep = world.idx(x + a, y + b);
            break;
          }
        }
      }
    }
  }
  assert.ok(deep >= 0);
  const lev = makeAnimal(sim, 'leviathan', world.tx(deep), world.ty(deep));
  lev.manhunter = true;
  lev.leaveAt = sim.tick + 3 * TICKS_PER_DAY;
  world.addPawn(lev);
  for (const p of world.colonists()) {
    p.gear.bow = true;
    p.skills.combat = 8;
    p.x = p.px = world.tx(shore);
    p.y = p.py = world.ty(shore);
  }
  run(sim, TICKS_PER_DAY, () => lev.dead);
  assert.ok(lev.dead, 'the Leviathan was slain');
  assert.equal(sim.stats.leviathans, 1);
  assert.ok(world.colonists().some((p) => personOf(sim, p.id)?.deeds.some((d) => /Leviathan/.test(d.text))), 'a hero is remembered');
});
