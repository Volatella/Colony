import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY } from '../src/sim/defs.js';
import { findPath } from '../src/sim/path.js';
import { wantWalls, planWalls, ringStatus, batter, wallReason, raidEnded } from '../src/sim/walls.js';

/** Finish every wall segment on the ring at once. */
function raiseRing(sim, type = 'palisade') {
  const { world } = sim;
  for (const i of sim.defence.ring) {
    if (world.buildingAt[i] >= 0) continue;
    const t = sim.defence.gates.includes(i) ? 'gate' : type;
    world.placeBuilding(t, world.tx(i), world.ty(i), true);
  }
  world.syncWalls();
}

test('a colony that has known only peace builds no wall', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 12 * TICKS_PER_DAY; k++) sim.step();
  assert.equal(sim.defence.want, null);
  assert.equal(wallReason(sim), null);
  assert.equal(sim.world.wallCount, 0);
  assert.ok(![...sim.world.buildings.values()].some((b) => b.type === 'palisade' || b.type === 'gate'));
});

test('after raids the settlers resolve to wall the village, starting on the raid side', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  const c = sim.world.center;
  sim.stats.raids = 2;
  sim.lastRaidFrom = { x: c.x - 30, y: c.y };
  assert.match(wallReason(sim), /raiders have come 2 times/);
  sim.step();
  for (let k = 0; k < TICKS_PER_DAY; k++) sim.step();
  const D = sim.defence;
  assert.ok(D.want, 'the colony wants a wall');
  assert.ok(D.ring.length > 30, 'a ring is marked out');
  assert.ok(D.gates.length >= 2 && D.gates.length <= 4);
  // the first stretch faces the raiders (west)
  const first = D.ring[0];
  assert.ok(sim.world.tx(first) < c.x, 'the ring starts on the side the raiders came from');
  // nothing new is built on the line
  assert.equal(sim.world.buildable(first), false);
  assert.ok(sim.chronicle.some((e) => /resolve to wall/.test(e.text)));
});

test('the planner lays gates first, a few stakes at a time', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  wantWalls(sim, 'a test');
  sim.world.inventory.wood = 500;
  sim.colony.foodDays = 10;
  sim.colony.pop = 8;
  assert.ok(planWalls(sim));
  const st = ringStatus(sim);
  assert.ok(st.rising > 0 && st.rising <= 3);
  const sites = [...sim.world.buildings.values()].filter((b) => !b.built && (b.type === 'gate' || b.type === 'palisade'));
  assert.ok(sites.every((b) => b.type === 'gate'), 'gates come first');
  // a hungry village leaves its wall alone
  const sim2 = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim2.step();
  wantWalls(sim2, 'a test');
  sim2.world.inventory.wood = 500;
  sim2.colony.foodDays = 1;
  assert.equal(planWalls(sim2), false);
});

test('a closed ring lets settlers through its gates and keeps raiders out', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  wantWalls(sim, 'a test');
  raiseRing(sim);
  const { world } = sim;
  const st = ringStatus(sim);
  assert.equal(st.gaps, 0);
  const c = world.center;
  const goal = world.idx(c.x, c.y);
  // find a passable tile well outside the ring
  let outside = -1;
  for (let r = sim.defence.r + 4; r < 40 && outside < 0; r++) {
    for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const x = c.x + dx, y = c.y + dy;
      if (world.inBounds(x, y) && world.passable(world.idx(x, y)) && findPath(world, world.idx(x, y), { goal, adjacent: true, maxNodes: 20000 })) {
        outside = world.idx(x, y);
        break;
      }
    }
  }
  assert.ok(outside >= 0, 'there is open ground outside');
  const settler = world.colonists()[0];
  const raider = { kind: 'human', faction: 'raiders' };
  assert.ok(findPath(world, outside, { goal, adjacent: true, maxNodes: 20000, mover: settler }), 'settlers pass the gates');
  assert.equal(findPath(world, outside, { goal, adjacent: true, maxNodes: 20000, mover: raider }), null, 'raiders are shut out');
  // a retreating raider is let go
  assert.ok(findPath(world, goal, { goal: outside, maxNodes: 20000, mover: { ...raider, retreating: true } }));
});

test('raiders batter a palisade until it gives way; a breach is rebuilt; stone stands longer', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  wantWalls(sim, 'a test');
  raiseRing(sim);
  const { world } = sim;
  const before = world.wallCount;
  const seg = [...world.buildings.values()].find((b) => b.type === 'palisade');
  const raider = { id: -5, first: 'Grisk' };
  let blows = 0;
  while (!batter(sim, seg, raider, 0.25)) blows++;
  assert.ok(blows > 100);
  assert.equal(world.buildings.has(seg.id), false);
  assert.equal(world.wallCount, before - 1);
  assert.equal(sim.defence.breaches, 1);
  assert.equal(ringStatus(sim).gaps, 1);
  // the gap is staked again
  world.inventory.wood = 500;
  sim.colony.foodDays = 10;
  sim.colony.pop = 8;
  assert.ok(planWalls(sim));
  assert.equal(ringStatus(sim).rising, 1);
  // stone takes a third of the damage
  const stone = world.placeBuilding('stonewall', 0, 0, true);
  for (let k = 0; k < 100; k++) batter(sim, stone, raider, 0.25);
  assert.ok(stone.hp > 90);
});

test('in the age of masonry the most battered stakes are rebuilt in stone', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  wantWalls(sim, 'a test');
  raiseRing(sim);
  const { world } = sim;
  const worst = [...world.buildings.values()].find((b) => b.type === 'palisade');
  worst.hits = 40;
  const at = world.idx(worst.x, worst.y);
  sim.tech.known.push('masonry');
  world.inventory.stone = 100;
  sim.colony.foodDays = 10;
  sim.colony.pop = 8;
  assert.ok(planWalls(sim));
  const now = world.buildings.get(world.buildingAt[at]);
  assert.equal(now.type, 'stonewall');
  assert.equal(now.built, false);
  assert.equal(sim.defence.upgraded, 1);
});

test('a wall that holds is remembered', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  wantWalls(sim, 'a test');
  raidEnded(sim, { gang: 'the Ash Wolves', members: [], wallHits: 50, breached: false });
  assert.equal(sim.defence.held, 1);
  assert.ok(sim.chronicle.some((e) => /wall held/.test(e.text)));
  assert.ok(sim.lore.myths.some((m) => m.title === 'The Night the Wall Held'));
});

test('walls and their plan survive a save', () => {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  wantWalls(sim, 'a test');
  raiseRing(sim);
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.defence.ring.length, sim.defence.ring.length);
  assert.equal(copy.world.wallCount, sim.world.wallCount);
  assert.equal(copy.world.ringTiles.size, sim.world.ringTiles.size);
  assert.deepEqual(ringStatus(copy), ringStatus(sim));
  for (let k = 0; k < TICKS_PER_DAY; k++) copy.step();
});
