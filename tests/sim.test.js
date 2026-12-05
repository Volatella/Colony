import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { POWERS, usePower } from '../src/sim/powers.js';
import { World } from '../src/sim/world.js';
import { findPath } from '../src/sim/path.js';
import { TICKS_PER_DAY, T } from '../src/sim/defs.js';

function run(sim, days) {
  for (let i = 0; i < days * TICKS_PER_DAY; i++) sim.step();
}

test('world generation is deterministic for a seed', () => {
  const a = new Simulation({ seed: 1234, storyteller: 'off' });
  const b = new Simulation({ seed: 1234, storyteller: 'off' });
  assert.deepEqual([...a.world.terrain], [...b.world.terrain]);
  assert.deepEqual(a.world.center, b.world.center);
  assert.equal(a.colonyName, b.colonyName);
});

test('simulation is deterministic over time', () => {
  const a = new Simulation({ seed: 77, storyteller: 'fate' });
  const b = new Simulation({ seed: 77, storyteller: 'fate' });
  run(a, 2);
  run(b, 2);
  const pos = (s) => s.world.pawns.map((p) => `${p.id}:${p.x},${p.y}:${p.dead}`).join('|');
  assert.equal(pos(a), pos(b));
  assert.equal(a.chronicle.length, b.chronicle.length);
});

test('a colony left alone survives and builds for a week', () => {
  const sim = new Simulation({ seed: 42, storyteller: 'off' });
  run(sim, 7);
  const alive = sim.world.colonists().filter((p) => !p.dead);
  assert.ok(alive.length >= 4, `expected settlers to survive, got ${alive.length}`);
  const built = [...sim.world.buildings.values()].filter((b) => b.built).map((b) => b.type);
  for (const t of ['stockpile', 'campfire', 'hut']) assert.ok(built.includes(t), `missing ${t}`);
  assert.ok(sim.farmTiles.size > 0, 'colony should designate fields');
  assert.ok(sim.stats.harvested > 0 || sim.world.inventory.grain > 0, 'colony should produce food');
});

test('several seeds run under a storyteller without errors', () => {
  for (const seed of [1, 2, 3]) {
    const sim = new Simulation({ seed, storyteller: 'ruin' });
    run(sim, 6);
    assert.ok(sim.chronicle.length > 3);
  }
});

test('every Director power can be used', () => {
  const sim = new Simulation({ seed: 9, storyteller: 'off', unlimited: true });
  run(sim, 1);
  const { world } = sim;
  const c = world.center;
  const target = () => {
    const p = world.colonists().find((q) => !q.dead);
    return { pawn: p?.id, tile: world.idx(c.x + 2, c.y + 2) };
  };
  for (const power of POWERS) {
    if (power.id === 'resurrect') continue;
    const err = usePower(sim, power.id, target());
    assert.ok(err === null || typeof err === 'string', `${power.id} returned ${err}`);
    for (let k = 0; k < 120; k++) sim.step();
  }
  run(sim, 1);
});

test('resurrection raises a fallen settler', () => {
  const sim = new Simulation({ seed: 5, storyteller: 'off', unlimited: true });
  run(sim, 0.2);
  const p = sim.world.colonists()[0];
  assert.equal(usePower(sim, 'smite', { pawn: p.id }), null);
  // keep smiting until dead
  for (let k = 0; k < 5 && !p.dead; k++) usePower(sim, 'smite', { pawn: p.id });
  assert.ok(p.dead);
  const corpse = sim.world.corpses.find((c) => c.id === p.id);
  assert.ok(corpse);
  assert.equal(usePower(sim, 'resurrect', { tile: corpse.tile }), null);
  assert.equal(p.dead, false);
});

test('favor is spent and regenerates', () => {
  const sim = new Simulation({ seed: 11, storyteller: 'off' });
  const before = sim.director.favor;
  assert.equal(usePower(sim, 'rain', {}), null);
  assert.ok(sim.director.favor < before);
  const after = sim.director.favor;
  run(sim, 0.25);
  assert.ok(sim.director.favor > after);
  sim.director.favor = 0;
  assert.equal(usePower(sim, 'meteor', { tile: 0 }), 'Not enough Favor');
});

test('pathfinding finds routes and respects walls', () => {
  const w = new World(10, 10);
  w.terrain.fill(T.GRASS);
  for (let y = 0; y < 9; y++) w.terrain[w.idx(5, y)] = T.ROCK;
  const r = findPath(w, w.idx(0, 0), { goal: w.idx(9, 0) });
  assert.ok(r);
  assert.ok(r.path.some((i) => w.ty(i) === 9), 'path must go around the wall');
  for (let y = 0; y < 10; y++) w.terrain[w.idx(5, y)] = T.ROCK;
  assert.equal(findPath(w, w.idx(0, 0), { goal: w.idx(9, 0) }), null);
});

test('save and load round-trips a running colony', () => {
  const sim = new Simulation({ seed: 31, storyteller: 'fate' });
  run(sim, 3);
  const json = sim.save();
  const copy = Simulation.fromSave(json);
  assert.equal(copy.tick, sim.tick);
  assert.equal(copy.colonyName, sim.colonyName);
  // goods being carried go back into the stores on load
  const expected = { ...sim.world.inventory };
  for (const p of sim.world.pawns) if (p.carry && !p.carry.stolen && p.faction === 'colony' && !p.dead) expected[p.carry.type] += p.carry.qty;
  assert.deepEqual(copy.world.inventory, expected);
  assert.deepEqual([...copy.world.terrain], [...sim.world.terrain]);
  assert.equal(copy.world.buildings.size, sim.world.buildings.size);
  assert.equal(copy.world.colonists().length, sim.world.colonists().length);
  assert.equal(copy.chronicle.length, Math.min(400, sim.chronicle.length));
  run(copy, 1);
  assert.ok(copy.world.colonists().some((p) => !p.dead));
  // saving the loaded game works too
  assert.ok(Simulation.fromSave(copy.save()).tick === copy.tick);
});

test('articles read naturally', async () => {
  const { an } = await import('../src/sim/text.js');
  assert.equal(an('infirmary'), 'an infirmary');
  assert.equal(an('hut'), 'a hut');
});
