import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../src/sim/defs.js';
import { hourlyFronts, rainAt, frontLightning, stormHaste, frontNews, frontsActive } from '../src/sim/fronts.js';
import { setWeather } from '../src/sim/environment.js';

function young() {
  const sim = new Simulation({ seed: 3, storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  return sim;
}

function later(sim) {
  sim.tick = 14 * TICKS_PER_DAY;
  sim.env.temperature = 15;
  return sim;
}

test('no fronts in the first season; they never touch the main random stream', () => {
  const sim = young();
  assert.equal(frontsActive(sim), false);
  hourlyFronts(sim);
  assert.equal(sim.fronts.list.length, 0);
  later(sim);
  const before = sim.rng.s;
  for (let h = 0; h < 200; h++) {
    sim.tick += TICKS_PER_HOUR;
    hourlyFronts(sim);
  }
  assert.equal(sim.rng.s, before, 'fronts draw only from the sky stream');
  assert.ok(sim.fronts.next > 1, 'fronts formed over 200 hours');
});

test('a front drifts across the land and fades', () => {
  const sim = later(young());
  sim.fronts.list = [{ id: 99, type: 'rain', x: 10, y: 40, r: 12, vx: 2, vy: 0, strength: 1, born: sim.tick }];
  hourlyFronts(sim);
  const f = sim.fronts.list.find((x) => x.id === 99);
  assert.equal(f.x, 12);
  assert.ok(f.strength < 1);
  for (let h = 0; h < 200 && sim.fronts.list.some((x) => x.id === 99); h++) hourlyFronts(sim);
  assert.ok(!sim.fronts.list.some((x) => x.id === 99), 'it passes off the map or fades away');
});

test('rain falls only under a front; a power\'s rain falls everywhere', () => {
  const sim = later(young());
  const { world } = sim;
  const c = world.center;
  sim.fronts.list = [{ id: 1, type: 'rain', x: c.x, y: c.y, r: 10, vx: 0, vy: 0, strength: 1, born: sim.tick }];
  sim.fronts.sky = 7;
  hourlyFronts(sim);
  assert.equal(sim.env.weather, 'rain', 'the colony is under the front');
  assert.equal(sim.env.forced, false);
  const here = world.idx(c.x, c.y);
  const far = world.idx(c.x > 60 ? 2 : world.w - 3, c.y);
  assert.ok(rainAt(sim, here) > 0.4);
  assert.equal(rainAt(sim, far), 0, 'it is dry beyond the front');
  // a summoned rain is not a front
  setWeather(sim, 'rain', 4);
  assert.equal(sim.env.forced, true);
  assert.ok(rainAt(sim, far) > 0);
});

test('a storm is seen coming, and the settlers hurry the harvest in', () => {
  const sim = later(young());
  const c = sim.world.center;
  assert.equal(stormHaste(sim), false);
  sim.fronts.list = [{ id: 5, type: 'storm', x: c.x - 30, y: c.y, r: 12, vx: 2, vy: 0, strength: 1, born: sim.tick }];
  hourlyFronts(sim);
  assert.ok(stormHaste(sim));
  assert.ok(sim.chronicle.some((e) => /Dark clouds are building in the west/.test(e.text)));
  assert.match(frontNews(sim), /storm to the west, coming this way/i);
  // warned once per storm
  const n = sim.chronicle.length;
  hourlyFronts(sim);
  assert.equal(sim.chronicle.filter((e) => /Dark clouds/.test(e.text)).length, 1);
  assert.ok(sim.chronicle.length >= n);
});

test('lightning strikes only beneath a storm', () => {
  const sim = later(young());
  const strikes = [];
  sim.lightning = (x, y) => strikes.push([x, y]);
  sim.fronts.list = [{ id: 2, type: 'storm', x: 30, y: 30, r: 8, vx: 0, vy: 0, strength: 1, born: sim.tick }];
  for (let k = 0; k < 4000; k++) frontLightning(sim);
  assert.ok(strikes.length > 3);
  assert.ok(strikes.every(([x, y]) => Math.hypot(x - 30, y - 30) <= 9));
  // rain fronts carry no lightning
  strikes.length = 0;
  sim.fronts.list = [{ id: 3, type: 'rain', x: 30, y: 30, r: 8, vx: 0, vy: 0, strength: 1, born: sim.tick }];
  for (let k = 0; k < 4000; k++) frontLightning(sim);
  assert.equal(strikes.length, 0);
});

test('fronts survive a save', () => {
  const sim = later(young());
  sim.fronts.list = [{ id: 4, type: 'rain', x: 40, y: 20, r: 14, vx: 1, vy: 0.5, strength: 0.9, born: sim.tick }];
  const copy = Simulation.fromSave(sim.save());
  assert.deepEqual(copy.fronts.list, sim.fronts.list);
  assert.equal(copy.fronts.sky, sim.fronts.sky);
  for (let k = 0; k < 3 * TICKS_PER_HOUR; k++) copy.step();
});
