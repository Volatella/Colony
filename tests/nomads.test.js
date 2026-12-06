import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR, T } from '../src/sim/defs.js';
import { World, generateWorld } from '../src/sim/world.js';
import { RNG } from '../src/sim/rng.js';
import { spawnBand, dailyNomads, hourlyNomads, campedBands, bandMembers, inviteBand } from '../src/sim/nomads.js';
import { mapFromWorld, validateMap, packCells, unpackCells, MAP_W, MAP_H } from '../src/sim/maps.js';
import { encodeWorld, decodeWorld } from '../src/sim/share.js';
import { dailyCouncil } from '../src/sim/council.js';
import { arrive } from '../src/sim/rival.js';
import { chooseAnimalJob } from '../src/sim/ai.js';

function setDay(sim, day, hour = 0) {
  sim.tick = day * TICKS_PER_DAY + hour * TICKS_PER_HOUR;
}

test('no travellers in the first year; a band camps by water in the second, then moves on', () => {
  const sim = new Simulation({ seed: 4, storyteller: 'off' });
  for (let k = 0; k < 6 * TICKS_PER_DAY; k++) sim.step();
  assert.equal(sim.nomads.bands.length, 0);
  setDay(sim, DAYS_PER_YEAR + 1);
  const band = spawnBand(sim);
  assert.ok(band, 'a camp was found');
  const near = (dx, dy) => sim.world.terrain[sim.world.idx(band.camp.x + dx, band.camp.y + dy)];
  let water = false;
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (near(dx, dy) === T.WATER) water = true;
  assert.ok(water, 'the camp is by water');
  assert.ok(bandMembers(sim, band).length >= 3);
  assert.ok(bandMembers(sim, band).every((p) => p.faction === 'nomads'));
  // a hungry colony does not tempt them
  sim.colony.foodDays = 0.5;
  band.welcome = 0;
  sim.tick = band.leaveAt + 1;
  dailyNomads(sim);
  assert.equal(band.state, 'gone');
  assert.ok(sim.chronicle.some((e) => /move on|leave/.test(e.text)));
  // their fires leave richer ground
  assert.equal(sim.world.terrain[sim.world.idx(band.camp.x, band.camp.y)], T.SOIL);
});

test('a feast, a full larder and a dream win a band over, and they join', () => {
  const sim = new Simulation({ seed: 5, storyteller: 'off' });
  setDay(sim, DAYS_PER_YEAR + 3, 12);
  const band = spawnBand(sim);
  band.god = 'director';
  const before = sim.world.colonists().length;
  sim.society.gathering = { type: 'feast', site: null, until: sim.tick + 300, attendees: [] };
  for (let h = 0; h < 4; h++) hourlyNomads(sim);
  sim.society.gathering = null;
  assert.ok(band.feasted > 0);
  assert.ok(sim.chronicle.some((e) => /asked to share the feast/.test(e.text)));
  sim.director.favor = 100;
  assert.equal(inviteBand(sim), null);
  assert.match(inviteBand(sim), /already/);
  assert.equal(sim.director.favor, 80);
  for (const p of sim.world.colonists()) p.faith = 70;
  sim.colony.foodDays = 8;
  sim.tick = band.leaveAt + 1;
  dailyNomads(sim);
  assert.equal(band.state, 'joined');
  assert.equal(sim.world.colonists().length, before + band.members.length);
  assert.ok(sim.legacy.people[band.members[0]], 'they are in the history book');
  assert.equal(sim.nomads.joined, band.members.length);
});

test('the council votes on asking travellers to stay', () => {
  const sim = new Simulation({ seed: 6, storyteller: 'off', colonists: 6 });
  const houses = ['Ashby', 'Brand', 'Cole'];
  sim.world.colonists().forEach((p, i) => {
    p.last = houses[i % 3];
    p.child = false;
    sim.legacy.people[p.id].last = p.last;
    p.mood = 50;
  });
  setDay(sim, DAYS_PER_YEAR);
  dailyCouncil(sim);
  const band = spawnBand(sim);
  band.god = 'director';
  sim.colony.foodDays = 8;
  sim.colony.pop = 6;
  setDay(sim, DAYS_PER_YEAR + 2);
  dailyCouncil(sim);
  assert.equal(sim.council.proposal?.kind, 'welcomeBand');
  const w = band.welcome;
  setDay(sim, DAYS_PER_YEAR + 5);
  dailyCouncil(sim);
  const d = sim.council.decisions.at(-1);
  assert.equal(d.kind, 'welcomeBand');
  assert.equal(band.welcome, w + (d.passed ? 25 : -15));
});

test('a rival\'s neighbours warm to a colony of its followers', () => {
  const sim = new Simulation({ seed: 7, storyteller: 'off' });
  arrive(sim, 'seductive');
  const towns = sim.factions.list.filter((f) => f.kind === 'settlement');
  assert.ok(towns.every((f) => f.god === 'rival' || f.god === 'director'));
  const f = towns[0];
  f.god = 'rival';
  const a0 = f.attitude;
  for (const p of sim.world.colonists()) {
    p.child = false;
    p.faith = 5;
    p.rivalFaith = 90;
  }
  sim.rival.dailyCheck = true;
  for (let d = 0; d < 5; d++) {
    sim.tick += TICKS_PER_DAY;
    sim.daily();
  }
  assert.ok(f.attitude > a0, `attitude rose (${a0} → ${f.attitude})`);
});

test('a drawn map packs, validates, travels in a world code and is played', () => {
  const w = new World(MAP_W, MAP_H);
  generateWorld(w, new RNG(12));
  const map = mapFromWorld(w, 'Test land');
  assert.deepEqual(validateMap(map), []);
  const codes = unpackCells(map.cells, MAP_W * MAP_H);
  assert.equal(packCells(codes), map.cells);
  // paint a lake by the landing site
  for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 4; dx++) codes[(map.start.y + 6 + dy) * MAP_W + map.start.x + dx] = 'b';
  const painted = { ...map, cells: packCells(codes) };
  // and broken ones are refused
  assert.ok(validateMap({ ...map, cells: 'zz' }).length);
  assert.ok(validateMap({ ...map, cells: packCells(codes.map(() => 'd')) }).some((e) => /water/.test(e)));
  assert.ok(validateMap({ ...map, start: { x: 1, y: 1 } }).some((e) => /edge/.test(e)));
  const o = decodeWorld(encodeWorld({ seed: 3, map: painted }));
  assert.equal(o.map.cells, painted.cells);
  const sim = new Simulation({ seed: 3, map: o.map, storyteller: 'off' });
  assert.deepEqual(sim.world.center, painted.start);
  assert.equal(sim.world.terrain[sim.world.idx(painted.start.x + 1, painted.start.y + 7)], T.WATER, 'the painted lake is there');
  for (let k = 0; k < TICKS_PER_DAY; k++) sim.step();
  assert.equal(sim.world.colonists().length, 5);
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.world.terrain[copy.world.idx(painted.start.x + 1, painted.start.y + 7)], T.WATER);
});

test('a creature that cannot reach its home ground roams where it stands for a while', () => {
  const sim = new Simulation({ seed: 8, storyteller: 'off' });
  const wolf = sim.world.pawns.find((a) => a.species === 'wolf');
  wolf.home = { x: wolf.x + 30, y: wolf.y };
  const job = chooseAnimalJob(sim, wolf);
  assert.equal(job.type, 'graze');
  job.onEnd(sim, wolf, 'failed');
  assert.ok(wolf.cutOff > sim.tick);
  for (let k = 0; k < 5; k++) {
    const j = chooseAnimalJob(sim, wolf);
    if (j.type !== 'graze') continue;
    const t = j.toils[0].tile;
    assert.ok(Math.abs(sim.world.tx(t) - wolf.x) <= 10, 'it stays near where it is');
  }
});

test('travellers survive a save', () => {
  const sim = new Simulation({ seed: 9, storyteller: 'off' });
  setDay(sim, DAYS_PER_YEAR + 2, 10);
  spawnBand(sim);
  const copy = Simulation.fromSave(sim.save());
  assert.equal(campedBands(copy).length, 1);
  assert.ok(bandMembers(copy, campedBands(copy)[0]).every((p) => p.faction === 'nomads'));
  for (let k = 0; k < 6 * TICKS_PER_HOUR; k++) copy.step();
});
