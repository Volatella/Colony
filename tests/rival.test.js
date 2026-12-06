import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR, BUILDINGS } from '../src/sim/defs.js';
import { arrive, rivalAct, answerRival, answerCost, strikeShrine, dailyRival, hourlyRival, followers, rivalShrine, banShrine } from '../src/sim/rival.js';
import { dailyCouncil } from '../src/sim/council.js';
import { checkGoal } from '../src/sim/director.js';
import { directorView } from '../src/sim/lore.js';
import { historyText } from '../src/sim/legacy.js';

function setDay(sim, day, hour = 0) {
  sim.tick = day * TICKS_PER_DAY + hour * TICKS_PER_HOUR;
}

function adults(sim) {
  return sim.world.colonists().filter((p) => !p.child);
}

test('no rival comes in the first year, and a colony without one is untouched', () => {
  const sim = new Simulation({ seed: 3 });
  for (let k = 0; k < 20 * TICKS_PER_DAY; k++) sim.step();
  assert.equal(sim.rival, null);
  assert.ok(sim.world.colonists().every((p) => p.rivalFaith == null), 'no one has heard of another god');
  assert.equal(sim.world.buildingsOf('rivalshrine', false).length, 0);
});

test('the storyteller may send a rival from the second year', () => {
  let came = 0;
  // the rival is one of the storyteller's random events, so a few colonies are tried
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const sim = new Simulation({ seed, storyteller: 'ruin', colonists: 6 });
    sim.director.unlimited = true;
    setDay(sim, DAYS_PER_YEAR);
    for (let k = 0; k < 40 * TICKS_PER_DAY && !sim.rival; k++) sim.step();
    if (sim.rival) {
      came++;
      assert.ok(sim.day >= DAYS_PER_YEAR);
      assert.ok(sim.chronicle.some((e) => e.kind === 'rival' && /Another power stirs/.test(e.text)));
    }
  }
  assert.ok(came >= 1, 'a rival came to at least one of eight colonies');
});

test('a doubting settler turns to the rival, and its followers raise a shrine', () => {
  const sim = new Simulation({ seed: 11, storyteller: 'off', colonists: 6 });
  assert.equal(arrive(sim, 'seductive'), null);
  assert.match(arrive(sim), /already/);
  const [a, b] = adults(sim);
  for (const p of [a, b]) {
    p.faith = 10;
    p.rivalFaith = 42;
  }
  Object.assign(sim.world.inventory, { stone: 100 });
  dailyRival(sim);
  assert.ok(a.cultist && b.cultist, 'both have turned');
  assert.equal(sim.society.cultName, sim.rival.name, 'the cult is the rival\'s');
  assert.equal(followers(sim).length, 2);
  assert.ok(rivalShrine(sim), 'a shrine is begun');
  assert.equal(directorView(a), 'forsaken');
  // its favor grows with followers
  const f0 = sim.rival.favor;
  hourlyRival(sim);
  assert.ok(sim.rival.favor > f0);
  // and restored faith brings them back
  a.faith = 90;
  dailyRival(sim);
  assert.equal(a.cultist, false);
});

test('the Director answers an act of the rival, and those who see it turn back', () => {
  const sim = new Simulation({ seed: 12, storyteller: 'off', colonists: 6 });
  arrive(sim, 'wrathful');
  sim.rival.favor = 100;
  assert.equal(rivalAct(sim, 'storm'), null);
  assert.equal(sim.rival.acts, 1);
  assert.equal(sim.rival.answer.power, 'clear');
  assert.ok(adults(sim).some((p) => (p.rivalFaith ?? 0) > 0), 'the storm was felt as its work');
  assert.equal(sim.lore.myths.filter((m) => m.kind === 'wrath').length, 0, 'the Director is not credited with it');
  sim.director.favor = 100;
  const faith = adults(sim).map((p) => p.faith);
  const rf = adults(sim).map((p) => p.rivalFaith);
  const cost = answerCost(sim);
  assert.ok(cost > 0);
  assert.equal(answerRival(sim), null);
  assert.equal(sim.director.favor, 100 - cost);
  assert.equal(sim.rival.answered, 1);
  assert.ok(adults(sim).every((p, i) => p.faith >= faith[i] && p.rivalFaith <= rf[i]));
  assert.ok(sim.lore.myths.some((m) => m.kind === 'triumph'));
  assert.match(answerRival(sim), /nothing to answer/);
  // an answer comes too late after the window
  rivalAct(sim, 'storm');
  sim.tick += 2 * TICKS_PER_HOUR;
  hourlyRival(sim);
  assert.match(answerRival(sim), /nothing to answer/);
});

test('the council votes down the rival\'s shrine by allegiance', () => {
  const sim = new Simulation({ seed: 13, storyteller: 'off', colonists: 6 });
  const houses = ['Ashby', 'Brand', 'Cole'];
  sim.world.colonists().forEach((p, i) => {
    p.last = houses[i % 3];
    p.child = false;
    sim.legacy.people[p.id].last = p.last;
    p.faith = 70;
    p.mood = 50;
  });
  arrive(sim, 'jealous');
  const s = sim.world.placeBuilding('rivalshrine', sim.world.center.x + 8, sim.world.center.y + 8, true);
  assert.ok(s);
  setDay(sim, DAYS_PER_YEAR);
  dailyCouncil(sim);
  setDay(sim, DAYS_PER_YEAR + 2);
  dailyCouncil(sim);
  assert.equal(sim.council.proposal?.kind, 'banShrine');
  setDay(sim, DAYS_PER_YEAR + 5);
  dailyCouncil(sim);
  assert.ok(sim.council.decisions[0].passed, 'the faithful elders carry it');
  assert.equal(rivalShrine(sim), null);
  assert.ok(sim.chronicle.some((e) => /shrine of .* is torn down/.test(e.text)));
});

test('Two Gods: starve the rival and it leaves; let it hold the colony a year and it is lost', () => {
  const won = new Simulation({ seed: 21, scenario: 'twogods', storyteller: 'off' });
  assert.ok(won.rival, 'the rival is here from the first day');
  assert.equal(followers(won).length, 2);
  // the Director wins the two back and strikes the shrine
  for (const p of followers(won)) {
    p.faith = 90;
    p.rivalFaith = 0;
  }
  won.director.favor = 100;
  dailyRival(won);
  if (rivalShrine(won)) assert.equal(strikeShrine(won), null);
  assert.equal(rivalShrine(won), null);
  won.rival.favor = 0;
  for (let d = 0; d < 32; d++) {
    won.tick += TICKS_PER_DAY;
    for (const p of adults(won)) p.rivalFaith = 0;
    dailyRival(won);
    checkGoal(won);
  }
  assert.ok(won.rival.departed, 'it has gone');
  assert.equal(won.goal.status, 'won');
  assert.match(historyText(won), /THE OTHER GOD[\s\S]*left/);

  const lost = new Simulation({ seed: 22, scenario: 'twogods', storyteller: 'off' });
  for (const p of adults(lost)) {
    p.faith = 5;
    p.rivalFaith = 90;
  }
  dailyRival(lost);
  assert.ok(lost.rival.majoritySince != null);
  lost.tick += DAYS_PER_YEAR * TICKS_PER_DAY;
  for (const p of adults(lost)) {
    p.faith = 5;
    p.rivalFaith = 90;
  }
  dailyRival(lost);
  checkGoal(lost);
  assert.equal(lost.goal.status, 'lost');
});

test('the rival survives a save, and goes on', () => {
  const sim = new Simulation({ seed: 31, scenario: 'twogods', storyteller: 'off' });
  for (let k = 0; k < 2 * TICKS_PER_DAY; k++) sim.step();
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.rival.name, sim.rival.name);
  assert.equal(copy.rival.temper, sim.rival.temper);
  assert.equal(followers(copy).length, followers(sim).length);
  for (let k = 0; k < 4 * TICKS_PER_DAY; k++) {
    sim.step();
    copy.step();
  }
  assert.ok(copy.rival.acts >= 1, 'the rival goes on acting after a load');
  assert.ok(BUILDINGS.rivalshrine);
  banShrine(copy);
});
