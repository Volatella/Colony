import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TERRAIN, T } from '../src/sim/defs.js';
import { dailyRoads, jobPave, kinArrive, PATH_AT } from '../src/sim/roads.js';
import { makeJob, DONE } from '../src/sim/jobs.js';

function young() {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  return sim;
}

/** An open tile near the centre with nothing on it. */
function openTile(sim, dx = 3) {
  const { world } = sim;
  const c = world.center;
  for (let r = dx; r < 20; r++) {
    for (const [x, y] of [[c.x + r, c.y], [c.x - r, c.y], [c.x, c.y + r], [c.x, c.y - r]]) {
      const i = world.idx(x, y);
      const t = world.terrain[i];
      if (TERRAIN[t].passable && t !== T.WATER && t !== T.DEEP && !world.farm[i] && world.buildingAt[i] < 0) return i;
    }
  }
  throw new Error('no open tile');
}

test('feet wear a path after the first season; unused, it grows back', () => {
  const sim = young();
  const { world } = sim;
  const i = openTile(sim);
  // in the first days the ground is only worn, not yet a path
  world.foot[i] = 40;
  dailyRoads(sim);
  assert.equal(world.path[i], 0);
  assert.ok(world.wear[i] >= 40);
  assert.equal(world.foot[i], 0, 'the day\'s steps are rolled into wear');
  sim.tick = 14 * TICKS_PER_DAY;
  dailyRoads(sim);
  assert.equal(world.path[i], 1);
  assert.ok(sim.roads.paths >= 1 && world.pathCount >= 1);
  assert.ok(sim.chronicle.some((e) => /worn the first paths/.test(e.text)));
  // a path is quicker to walk
  const before = TERRAIN[world.terrain[i]].cost;
  assert.ok(world.moveCost(i, world.colonists()[0]) < before);
  assert.equal(world.moveCost(i, { faction: 'raiders' }), before);
  // a little traffic keeps it, none lets the grass back
  for (let d = 0; d < 40 && world.path[i]; d++) dailyRoads(sim);
  assert.equal(world.path[i], 0);
  assert.ok(PATH_AT > 5);
});

test('in the age of masonry idle hands pave the busiest path, starting by the stores', () => {
  const sim = young();
  const { world } = sim;
  const store = [...world.buildings.values()].find((b) => b.type === 'stockpile');
  assert.ok(store, 'the colony has a stockpile');
  // a worn path right by the stores, and another far away
  let near = -1;
  for (let dx = -2; dx <= 2 && near < 0; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const x = store.x + dx, y = store.y + dy;
      const i = world.idx(x, y);
      if (world.buildingAt[i] < 0 && !world.farm[i] && TERRAIN[world.terrain[i]].passable && world.terrain[i] > T.WATER) {
        near = i;
        break;
      }
    }
  }
  assert.ok(near >= 0);
  const far = openTile(sim, 14);
  sim.tick = 14 * TICKS_PER_DAY;
  world.foot[near] = 60;
  world.foot[far] = 80;
  dailyRoads(sim);
  assert.equal(world.path[near], 1);
  assert.equal(world.path[far], 1);
  assert.equal(sim.roads.pave.length, 0, 'no paving before masonry');
  sim.tech.known.push('masonry');
  world.inventory.stone = 100;
  world.foot[near] = 20;
  world.foot[far] = 20;
  dailyRoads(sim);
  assert.ok(sim.roads.pave.includes(near));
  assert.ok(!sim.roads.pave.includes(far), 'paving grows out from the stores');
  const p = world.colonists()[0];
  const job = jobPave(sim, p, { makeJob, DONE });
  assert.ok(job);
  assert.equal(job.tile, near);
  job.toils[1].done();
  assert.equal(world.path[near], 2);
  assert.equal(world.inventory.stone, 99);
  assert.ok(world.moveCost(near, p) < TERRAIN[world.terrain[near]].cost * 0.6);
  assert.ok(sim.chronicle.some((e) => /first flat stones/.test(e.text)));
  // a paved road does not grow over
  for (let d = 0; d < 40; d++) dailyRoads(sim);
  assert.equal(world.path[near], 2);
  // and survives a save
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.world.path[near], 2);
  assert.equal(copy.roads.paved, sim.roads.paved);
  assert.equal(copy.world.pathCount, sim.world.pathCount);
  for (let k = 0; k < TICKS_PER_DAY; k++) copy.step();
});

test('a daughter village sends kin up the road, and parted families meet', () => {
  const sim = young();
  const { world } = sim;
  const f = {
    id: 'd1', name: 'Hope', kind: 'settlement', daughter: true, attitude: 40, base: 40, leader: 'Someone', color: '#8fd49a',
    allied: false, captives: [], lastEvent: sim.tick, peaceUntil: sim.tick, founded: sim.tick, pop: 4,
  };
  sim.factions.list.push(f);
  dailyRoads(sim);
  assert.ok(f.nextKin > sim.tick, 'the first visit is a week or two away');
  assert.equal(sim.caravans.length, 0);
  sim.tick = f.nextKin;
  dailyRoads(sim);
  const cv = sim.caravans.find((c) => c.kin);
  assert.ok(cv, 'a kin caravan sets out');
  assert.equal(cv.factionId, 'd1');
  assert.equal(sim.roads.kin, 1);
  assert.ok(sim.chronicle.some((e) => /folk of Hope are on the road/.test(e.text)));
  // a mother whose son left for Hope
  const mum = world.colonists()[0];
  sim.legacy.people[9999] = { id: 9999, first: 'Tam', last: 'Away', parents: [mum.id], left: { tick: 0, to: 'Hope' }, deeds: [], renown: 0, gen: 2 };
  const att = f.attitude;
  kinArrive(sim, cv);
  assert.ok(mum.thoughts.some((t) => t.key === 'kinVisit'));
  assert.ok(world.colonists().slice(1).every((p) => p.thoughts.some((t) => t.key === 'kinNews' || t.key === 'kinVisit')));
  assert.ok(f.attitude > att);
  assert.ok(sim.chronicle.some((e) => /Kin from Hope come up the road/.test(e.text) && /embrace/.test(e.text)));
});
