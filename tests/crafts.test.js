import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY } from '../src/sim/defs.js';
import { CRAFTS, dailyCrafts, discover, tally, spoilFactor, clothesBonus, tendBonus, trinketSilver, sellTrinkets } from '../src/sim/crafts.js';
import { dailySpoilage } from '../src/sim/environment.js';
import { TOILS } from '../src/sim/jobs.js';

function young(opts = {}) {
  const sim = new Simulation({ seed: 3, storyteller: 'off', ...opts });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  return sim;
}

test('hands keep count of what they deliver', () => {
  const sim = young();
  const p = sim.world.colonists()[0];
  const before = p.handled?.berries ?? 0;
  p.carry = { type: 'berries', qty: 5 };
  const store = [...sim.world.buildings.values()].find((b) => b.type === 'stockpile');
  // stand at the stores and deliver
  p.x = store.x;
  p.y = store.y;
  const t = { k: 'deliver' };
  for (let k = 0; k < 50 && p.carry; k++) TOILS.deliver(sim, p, { toils: [t], i: 0 }, t);
  assert.equal(p.carry, null);
  assert.equal(p.handled.berries, before + 5);
  // wood is not counted; raiders' hands are not counted
  tally({ faction: 'raiders' }, 'stone', 99);
  assert.equal(p.handled.wood, undefined);
});

test('no discoveries in the first season, and none without practised hands', () => {
  const sim = young();
  for (let k = 0; k < 10 * TICKS_PER_DAY; k++) sim.step();
  assert.deepEqual(sim.crafts.known, {});
  sim.tick = 20 * TICKS_PER_DAY;
  for (const p of sim.world.colonists()) p.handled = {};
  for (let d = 0; d < 30; d++) dailyCrafts(sim);
  assert.deepEqual(sim.crafts.known, {});
});

test('a practised settler stumbles on a craft, is named for it, and gains renown', () => {
  const sim = young();
  sim.tick = 20 * TICKS_PER_DAY;
  const p = sim.world.colonists().find((c) => !c.child);
  p.handled = { berries: 200 };
  for (let d = 0; d < 200 && !sim.crafts.known.dyes; d++) {
    sim.tick += TICKS_PER_DAY;
    dailyCrafts(sim);
  }
  const k = sim.crafts.known.dyes;
  assert.ok(k, 'dyes were found');
  assert.equal(k.by, p.id);
  assert.ok(sim.chronicle.some((e) => /colours/.test(e.text) && e.text.includes(p.first)));
  assert.ok(sim.legacy.people[p.id].deeds.some((d) => /dyes/.test(d.text ?? d)));
  assert.equal(clothesBonus(sim), 2);
  // one discovery at a time
  p.handled.stone = 500;
  const last = sim.crafts.last;
  sim.tick = last + TICKS_PER_DAY;
  for (let d = 0; d < 3; d++) dailyCrafts(sim);
  assert.equal(sim.crafts.known.pottery, undefined, 'no second discovery within five days');
  assert.equal(sim.crafts.last, last);
});

test('pottery and smoking slow spoilage', () => {
  const sim = young();
  assert.equal(spoilFactor(sim, 'fish'), 1);
  const p = sim.world.colonists()[0];
  discover(sim, 'pottery', p);
  assert.equal(spoilFactor(sim, 'grain'), 0.75);
  discover(sim, 'smoking', p);
  assert.ok(spoilFactor(sim, 'fish') < 0.35);
  assert.equal(spoilFactor(sim, 'grain'), 0.75);
  // in the stores, smoked fish keeps far better than it did
  const a = young();
  const b = young();
  discover(b, 'smoking', b.world.colonists()[0]);
  for (const s of [a, b]) {
    s.env.temperature = 18;
    s.world.inventory.fish = 400;
    for (let d = 0; d < 5; d++) dailySpoilage(s);
  }
  assert.ok(b.world.inventory.fish > a.world.inventory.fish + 20);
});

test('herb lore, and shell trinkets on the coast', () => {
  const sim = young();
  assert.equal(tendBonus(sim), 0);
  discover(sim, 'herblore', sim.world.colonists()[0]);
  assert.ok(tendBonus(sim) > 0);
  // trinkets are only found by the sea
  assert.equal(CRAFTS.trinkets.where(sim), false);
  const coast = young({ biome: 'coast' });
  assert.equal(CRAFTS.trinkets.where(coast), true);
  discover(coast, 'trinkets', coast.world.colonists()[0]);
  const s = trinketSilver(coast);
  assert.ok(s > 0);
  const silver = coast.world.inventory.silver ?? 0;
  sellTrinkets(coast, {});
  assert.equal(coast.world.inventory.silver, silver + s);
});

test('crafts and tallies survive a save', () => {
  const sim = young();
  const p = sim.world.colonists()[0];
  p.handled = { fish: 33 };
  discover(sim, 'smoking', p);
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.crafts.known.smoking.by, p.id);
  assert.equal(copy.world.getPawn(p.id).handled.fish, 33);
  for (let k = 0; k < TICKS_PER_DAY; k++) copy.step();
});
