import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR, BUILDINGS } from '../src/sim/defs.js';
import { usePower, POWER_BY_ID, POWERS } from '../src/sim/powers.js';
import {
  lockReason, domainLevel, gainDomain, DOMAIN_XP, checkGoal, goalProgress, favorCap, newAchievements, ACHIEVEMENTS, SCENARIOS, tierOf, bestTemple,
} from '../src/sim/director.js';
import { addResearch, setFocus, TECHS } from '../src/sim/tech.js';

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

test('greater powers are locked until their domain deepens', () => {
  const sim = new Simulation({ seed: 81, storyteller: 'off' });
  sim.director.favor = 1000;
  sim.director.maxFavor = 1000;
  const meteor = POWER_BY_ID.meteor;
  assert.equal(tierOf(meteor), 2);
  assert.ok(lockReason(sim, meteor), 'meteor starts locked');
  assert.match(usePower(sim, 'meteor', { tile: sim.world.idx(5, 5) }), /Unlocks at Wrath II/);
  // the storyteller is not bound by the Director's progress
  assert.equal(usePower(sim, 'meteor', { tile: sim.world.idx(5, 5) }, true), null);
  // spending wrath deepens the domain
  const before = sim.director.domains.wrath.xp;
  assert.equal(usePower(sim, 'lightning', { tile: sim.world.idx(5, 5) }), null);
  assert.equal(sim.director.domains.wrath.xp, before + POWER_BY_ID.lightning.cost);
  gainDomain(sim, 'wrath', DOMAIN_XP[1], POWERS);
  assert.equal(domainLevel(sim, 'wrath'), 2);
  assert.ok(sim.chronicle.some((e) => /dominion over Wrath deepens to II.*Meteor/.test(e.text)));
  assert.equal(lockReason(sim, meteor), null);
  assert.ok(lockReason(sim, POWER_BY_ID.quake), 'tier III stays locked');
  // sandbox mode unlocks everything
  const free = new Simulation({ seed: 81, storyteller: 'off', unlimited: true });
  assert.ok(POWERS.every((p) => lockReason(free, p) === null));
});

test('every tier-1 power is open at the start and each domain has something to unlock', () => {
  const sim = new Simulation({ seed: 82, storyteller: 'off' });
  for (const p of POWERS) assert.equal(lockReason(sim, p) === null, tierOf(p) === 1, p.id);
  for (const cat of ['grace', 'nature', 'wrath', 'fate']) assert.ok(POWERS.some((p) => p.cat === cat && tierOf(p) > 1), cat);
});

test('faith milestones raise the Favor cap and deepen every domain', () => {
  const sim = new Simulation({ seed: 83, storyteller: 'off' });
  const cap = favorCap(sim);
  for (const p of sim.world.colonists()) p.faith = 85;
  run(sim, TICKS_PER_HOUR + 1);
  assert.deepEqual(sim.director.milestones, [40, 60, 80]);
  assert.equal(favorCap(sim), cap + 75);
  assert.ok(sim.director.domains.grace.xp >= 75);
});

test('temples amplify worship', () => {
  const sim = new Simulation({ seed: 84, storyteller: 'off' });
  build(sim, 'shrine');
  assert.equal(bestTemple(sim).type, 'shrine');
  build(sim, 'temple', -10, 8);
  assert.equal(bestTemple(sim).type, 'temple');
  assert.ok(BUILDINGS.greattemple.worshipMult > BUILDINGS.temple.worshipMult);
  assert.ok(favorCap(sim) >= 100 + 30 + 60);
  // a gathering at the temple yields more than three Favor per worshipper
  for (const p of sim.world.colonists()) p.faith = 70;
  sim.society.nextWorship = 0;
  sim.director.favor = 0;
  let surged = false;
  for (let k = 0; k < 2 * TICKS_PER_DAY && !surged; k++) {
    sim.step();
    surged = sim.chronicle.some((e) => /worship at the temple/.test(e.text));
  }
  assert.ok(surged, 'worship is held at the temple');
});

test('the Shepherd is won with twenty settlers in the Iron Age', () => {
  const sim = new Simulation({ seed: 85, storyteller: 'off', scenario: 'shepherd' });
  assert.equal(sim.goal.id, 'shepherd');
  assert.equal(goalProgress(sim).length, 2);
  checkGoal(sim);
  assert.equal(sim.goal.status, 'active');
  for (const t of TECHS.filter((x) => x.era < 2).slice(0, 8)) {
    setFocus(sim, t.id);
    addResearch(sim, 1000);
  }
  for (let k = 0; k < 16; k++) usePower(sim, 'wanderer', {}, true);
  checkGoal(sim);
  assert.equal(sim.goal.status, 'won');
  assert.ok(sim.chronicle.some((e) => /^Victory/.test(e.text)));
});

test('the Adversary wins by extinction and loses after two years', () => {
  const sim = new Simulation({ seed: 86, storyteller: 'off', scenario: 'ruin' });
  assert.match(lockReason(sim, POWER_BY_ID.smite), /Forbidden/);
  for (const p of sim.world.colonists()) {
    p.dead = true;
  }
  checkGoal(sim);
  assert.equal(sim.goal.status, 'active', 'an empty colony may yet be refilled');
  sim.tick += TICKS_PER_DAY;
  checkGoal(sim);
  assert.equal(sim.goal.status, 'won');
  const late = new Simulation({ seed: 87, storyteller: 'off', scenario: 'ruin' });
  late.tick = 2 * DAYS_PER_YEAR * TICKS_PER_DAY + 1;
  checkGoal(late);
  assert.equal(late.goal.status, 'lost');
});

test('Exodus forces the tundra', () => {
  const sim = new Simulation({ seed: 88, storyteller: 'off', scenario: 'exodus', biome: 'arid' });
  assert.equal(sim.options.biome, 'tundra');
  assert.equal(new Simulation({ seed: 88, scenario: 'bogus' }).goal.id, 'sandbox');
  for (const k of Object.keys(SCENARIOS)) assert.ok(SCENARIOS[k].desc);
});

test('achievements are detected from the state of the world', () => {
  const sim = new Simulation({ seed: 89, storyteller: 'off' });
  assert.equal(newAchievements(sim, []).length, 0, 'nothing at the start');
  sim.stats.births = 1;
  sim.stats.legends = 1;
  const got = newAchievements(sim, []).map((a) => a.id);
  assert.ok(got.includes('firstborn') && got.includes('legend'));
  assert.equal(newAchievements(sim, got).length, 0, 'not awarded twice');
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
});

test('director progression and goals survive a save', () => {
  const sim = new Simulation({ seed: 90, storyteller: 'off', scenario: 'ascension' });
  gainDomain(sim, 'fate', 70, POWERS);
  sim.director.milestones.push(40);
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.goal.id, 'ascension');
  assert.equal(copy.options.scenario, 'ascension');
  assert.equal(domainLevel(copy, 'fate'), 2);
  assert.deepEqual(copy.director.milestones, [40]);
});
