import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../src/sim/defs.js';
import { issueCommandment, COMMANDMENT_COST, leaderOf, tryRepent, backstoryOf } from '../src/sim/society.js';
import { makeRaider } from '../src/sim/pawn.js';

function run(sim, ticks) {
  for (let i = 0; i < ticks; i++) sim.step();
}

test('settlers have backstories and a leader', () => {
  const sim = new Simulation({ seed: 5, storyteller: 'off' });
  const adults = sim.world.colonists().filter((p) => !p.child);
  for (const p of adults) assert.ok(backstoryOf(p)?.childhood, `${p.name} lacks a backstory`);
  assert.ok(leaderOf(sim), 'a leader is chosen at founding');
});

test('commandments cost Favor and stand until replaced', () => {
  const sim = new Simulation({ seed: 6, storyteller: 'off' });
  sim.director.favor = 50;
  assert.equal(issueCommandment(sim, 'peace'), null);
  assert.equal(sim.director.favor, 50 - COMMANDMENT_COST);
  assert.equal(sim.society.commandment.id, 'peace');
  assert.ok(issueCommandment(sim, 'peace'), 'repeating the same commandment is refused');
  sim.director.favor = 5;
  assert.ok(issueCommandment(sim, 'mercy'), 'too little Favor is refused');
});

test('the faithful gather to worship at a shrine', () => {
  const sim = new Simulation({ seed: 11, storyteller: 'off' });
  const c = sim.world.center;
  const shrine = sim.world.placeBuilding('shrine', c.x + 6, c.y + 6, true) ?? sim.world.placeBuilding('shrine', c.x - 8, c.y - 6, true);
  assert.ok(shrine, 'shrine placed');
  for (const p of sim.world.colonists()) p.faith = 70;
  sim.society.nextWorship = 0;
  const favorBefore = sim.director.favor;
  let saw = false;
  for (let i = 0; i < 2 * TICKS_PER_DAY; i++) {
    sim.step();
    if (sim.society.gathering?.type === 'worship') saw = true;
  }
  assert.ok(saw, 'a worship gathering happened');
  assert.ok(sim.chronicle.some((e) => /worship ends/.test(e.text)), 'worship concluded');
  assert.ok(sim.director.favor >= Math.min(sim.director.maxFavor, favorBefore) - 1);
});

test('a terrified, faithless colony breeds a cult', () => {
  const sim = new Simulation({ seed: 12, storyteller: 'off' });
  for (const p of sim.world.colonists()) {
    p.fear = 90;
    p.faith = 5;
    p.traits = p.traits.filter((t) => t !== 'devout');
  }
  for (let d = 0; d < 12 && !sim.society.cultName; d++) {
    for (const p of sim.world.colonists()) p.fear = 90;
    run(sim, TICKS_PER_DAY);
  }
  assert.ok(sim.society.cultName, 'a cult was founded');
  assert.ok(sim.world.colonists().some((p) => p.cultist));
});

test('under mercy, a healed raider may repent', () => {
  const sim = new Simulation({ seed: 13, storyteller: 'off' });
  issueCommandment(sim, 'mercy');
  const r = makeRaider(sim, sim.world.center.x, sim.world.center.y, 1);
  sim.world.addPawn(r);
  r.inBed = 1;
  let joined = false;
  for (let i = 0; i < 20 && !joined; i++) joined = tryRepent(sim, r);
  assert.ok(joined);
  assert.equal(r.faction, 'colony');
});

test('society survives a save round-trip', () => {
  const sim = new Simulation({ seed: 14, storyteller: 'fate' });
  issueCommandment(sim, 'restDay');
  run(sim, TICKS_PER_DAY / 2);
  const back = Simulation.fromSave(sim.save());
  assert.deepEqual(back.society, sim.society);
  run(back, TICKS_PER_HOUR * 6);
});
