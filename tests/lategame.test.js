import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, DAYS_PER_YEAR, DAYS_PER_SEASON, BUILDINGS } from '../src/sim/defs.js';
import { TECHS } from '../src/sim/tech.js';
import { usePower } from '../src/sim/powers.js';
import { nextWonder, inspireWonder, wonderEffects, WONDERS } from '../src/sim/wonders.js';
import { dailyCouncil, swayCouncil } from '../src/sim/council.js';
import { hourlyLore, festivalToday, holyDayToday, epilogue, writeEpilogue, dedicateTemple, directorView, upcoming } from '../src/sim/lore.js';
import { historyText } from '../src/sim/legacy.js';
import { planProjects, updateColonyNeeds } from '../src/sim/planner.js';

/** Jump the clock to a given day and hour without simulating the days between. */
function setDay(sim, day, hour = 0) {
  sim.tick = day * TICKS_PER_DAY + hour * TICKS_PER_HOUR;
}

function ironAge(sim) {
  for (const t of TECHS) if (t.era <= 2 && !sim.tech.known.includes(t.id) && t.id !== 'boats' && t.id !== 'navigation') sim.tech.known.push(t.id);
}

function familyColony(seed, houses = ['Ashby', 'Brand', 'Cole']) {
  const sim = new Simulation({ seed, storyteller: 'off', colonists: houses.length * 2 });
  sim.world.colonists().forEach((p, i) => {
    p.last = houses[i % houses.length];
    p.name = `${p.first} ${p.last}`;
    p.child = false;
  });
  for (const p of sim.world.colonists()) sim.legacy.people[p.id].last = p.last;
  return sim;
}

test('nothing of the late game stirs in the first year', () => {
  const sim = familyColony(3);
  sim.director.unlimited = true;
  assert.equal(usePower(sim, 'manna', { tile: sim.world.idx(sim.world.center.x, sim.world.center.y) }), null);
  assert.equal(sim.lore.myths.length, 1, 'a great act is remembered at once');
  for (let k = 0; k < 4 * TICKS_PER_DAY; k++) sim.step();
  assert.equal(sim.council.seated, false);
  assert.equal(sim.lore.myths[0].tellings, 0, 'but not yet told');
  assert.equal(sim.lore.festivals, 0);
  assert.equal(nextWonder(sim), null);
});

test('in the Iron Age the colony chooses and raises a wonder, and it works', () => {
  const sim = new Simulation({ seed: 8, storyteller: 'off', colonists: 10 });
  ironAge(sim);
  Object.assign(sim.world.inventory, { stone: 400, wood: 400, iron: 60 });
  assert.equal(nextWonder(sim), null, 'not in the first year');
  setDay(sim, DAYS_PER_YEAR + 2, 8);
  updateColonyNeeds(sim);
  const choice = nextWonder(sim);
  assert.ok(WONDERS.includes(choice), `a wonder is chosen (${choice})`);
  // the Director can change the colony's mind
  const other = WONDERS.find((w) => w !== choice && w !== 'beacon');
  sim.director.favor = 100;
  assert.equal(inspireWonder(sim, other), null);
  assert.equal(nextWonder(sim), other);
  assert.equal(sim.director.favor, 70);
  // the planner lays it out (other projects come first, so give it a few tries)
  for (let k = 0; k < 40 && !sim.world.buildingsOf(other, false).length; k++) {
    for (const b of sim.world.buildings.values()) if (!b.built && !BUILDINGS[b.type].wonder) { b.built = true; b.progress = BUILDINGS[b.type].work; }
    updateColonyNeeds(sim);
    planProjects(sim);
  }
  const site = sim.world.buildingsOf(other, false)[0];
  assert.ok(site, 'the wonder was begun');
  assert.equal(nextWonder(sim), null, 'one great work at a time');
  // finish it
  site.built = true;
  site.labour = { [sim.world.colonists()[0].id]: 50 };
  sim.onBuilt(site);
  assert.equal(sim.stats.wonders, 1);
  assert.ok(sim.chronicle.some((e) => /a wonder of the age/.test(e.text)));
  assert.ok(sim.world.colonists().every((p) => p.thoughts.some((t) => t.key === 'wonderBuilt')));
  assert.ok(sim.legacy.people[sim.world.colonists()[0].id].deeds.some((d) => /Raised the/.test(d.text)));
  // effects
  const lib = sim.world.placeBuilding('library', sim.world.center.x - 14, sim.world.center.y - 12, true);
  assert.ok(lib);
  assert.equal(wonderEffects.research(sim), 1.5);
  sim.world.placeBuilding('granary', sim.world.center.x + 10, sim.world.center.y + 10, true);
  assert.equal(wonderEffects.spoilage(sim), 0.5);
});

test('the council of houses sits, votes, and can be swayed', () => {
  const outcomes = [];
  for (const sway of [1, -1]) {
    const sim = familyColony(21);
    for (const p of sim.world.colonists()) p.mood = 50;
    sim.director.favor = 100;
    // spring of the second year: seated on the first day, a proposal on the third, a vote on the sixth
    setDay(sim, DAYS_PER_YEAR);
    dailyCouncil(sim);
    assert.ok(sim.council.seated, 'three houses of two form a council');
    assert.equal(sim.council.seats.length, 3);
    setDay(sim, DAYS_PER_YEAR + 2);
    dailyCouncil(sim);
    const prop = sim.council.proposal;
    assert.ok(prop, 'a proposal is put');
    assert.equal(swayCouncil(sim, sway), null);
    assert.equal(sim.director.favor, 85);
    assert.match(swayCouncil(sim, sway), /already/);
    setDay(sim, DAYS_PER_YEAR + 5);
    dailyCouncil(sim);
    assert.equal(sim.council.proposal, null);
    assert.equal(sim.council.decisions.length, 1);
    assert.equal(sim.stats.councilVotes, 1);
    outcomes.push(sim.council.decisions[0].passed);
  }
  assert.deepEqual(outcomes, [true, false], 'the Director\'s hand decides a close vote');
});

test('a feud between houses ends in a marriage', () => {
  const sim = familyColony(22);
  setDay(sim, DAYS_PER_YEAR);
  dailyCouncil(sim);
  sim.council.feuds.push({ a: 'Ashby', b: 'Brand', since: sim.tick });
  const a = sim.world.colonists().find((p) => p.last === 'Ashby');
  const b = sim.world.colonists().find((p) => p.last === 'Brand');
  a.partner = b.id;
  b.partner = a.id;
  a.spouse = b.spouse = true;
  setDay(sim, DAYS_PER_YEAR + 1);
  dailyCouncil(sim);
  assert.equal(sim.council.feuds.length, 0);
  assert.ok(sim.chronicle.some((e) => /feud between them is ended/.test(e.text)));
});

test('festivals are kept from the second year, and skipped in hard times', () => {
  const sim = familyColony(31);
  const fest = (day) => {
    setDay(sim, day, 11);
    return festivalToday(sim);
  };
  // Sowing Day of the second year
  assert.ok(fest(DAYS_PER_YEAR + 2));
  sim.world.inventory.meal = 40;
  sim.colony.foodDays = 10;
  for (const b of sim.world.buildingsOf('campfire', false)) b.built = true;
  const joy = sim.world.colonists().map((p) => p.needs.joy);
  hourlyLore(sim);
  assert.equal(sim.society.gathering?.type, 'festival');
  for (let k = 0; k < 6 * TICKS_PER_HOUR; k++) sim.step();
  assert.equal(sim.society.gathering, null);
  assert.equal(sim.lore.festivals, 1);
  const after = sim.world.colonists().map((p) => p.needs.joy);
  assert.ok(after.reduce((s, v) => s + v, 0) > joy.reduce((s, v) => s + v, 0) - 0.5, 'merriment lifts the spirits');
  assert.ok(sim.world.colonists().some((p) => p.thoughts.some((t) => t.key === 'festival')));
  // Midsummer, with empty stores
  assert.ok(fest(DAYS_PER_YEAR + DAYS_PER_SEASON + 4));
  sim.world.inventory.meal = 0;
  hourlyLore(sim);
  assert.equal(sim.society.gathering, null);
  assert.equal(sim.lore.skipped, 1);
  assert.ok(sim.world.colonists().some((p) => p.thoughts.some((t) => t.key === 'festivalSkipped')));
  assert.ok(upcoming(sim, 2).length >= 1);
});

test('miracles become myths, told by the fire, kept as holy days and dedicated temples', () => {
  const sim = familyColony(41);
  sim.director.unlimited = true;
  setDay(sim, 3, 9);
  assert.equal(usePower(sim, 'manna', { tile: sim.world.idx(sim.world.center.x, sim.world.center.y) }), null);
  const myth = sim.lore.myths[0];
  assert.equal(myth.kind, 'miracle');
  assert.match(myth.title, /Manna/);
  assert.equal(myth.holy, 'Manna Day');
  // small acts are not the stuff of legend, and one telling of the same act is enough
  usePower(sim, 'manna', { tile: sim.world.idx(sim.world.center.x, sim.world.center.y) });
  assert.equal(sim.lore.myths.length, 1);
  // the next year, the tale is told
  setDay(sim, DAYS_PER_YEAR + 2, 0);
  sim.daily();
  setDay(sim, DAYS_PER_YEAR + 3, 0);
  sim.daily();
  assert.ok(myth.tellings >= 1, 'it was told');
  assert.ok(myth.believers >= 2);
  assert.ok(sim.chronicle.some((e) => /tells .* the tale of “/.test(e.text)));
  assert.ok(sim.world.colonists().some((p) => directorView(p) === 'loving' || directorView(p) === 'awed'));
  // its anniversary is a holy day
  setDay(sim, DAYS_PER_YEAR + 3, 11);
  assert.equal(holyDayToday(sim), myth);
  const temple = sim.world.placeBuilding('temple', sim.world.center.x + 6, sim.world.center.y - 6, true);
  sim.director.favor = 100;
  sim.director.unlimited = false;
  assert.equal(dedicateTemple(sim, temple.id, myth.id), null);
  assert.equal(temple.myth, myth.id);
  sim.society.gathering = null;
  hourlyLore(sim);
  assert.equal(sim.society.gathering?.type, 'holyday');
  assert.equal(sim.society.gathering.site, temple.id);
  // and the history book has it
  assert.match(historyText(sim), /TALES OF THE DIRECTOR[\s\S]*Manna/);
});

test('the epilogue tells and scores the tale, once', () => {
  const sim = familyColony(51);
  for (let k = 0; k < TICKS_PER_DAY; k++) sim.step();
  const e = epilogue(sim);
  assert.match(e.title, /The Chronicle of/);
  assert.ok(e.lines.length >= 2);
  assert.ok(e.score > 0);
  assert.equal(e.score, e.parts.reduce((s, p) => s + p.points, 0));
  writeEpilogue(sim, 'test');
  writeEpilogue(sim, 'test');
  assert.equal(sim.chronicle.filter((x) => /The tale of .* is told/.test(x.text)).length, 1);
  // a won scenario writes it on the next day
  const won = new Simulation({ seed: 52, storyteller: 'off', scenario: 'custom-quick', scenarioDef: { name: 'Quick', goals: [{ kind: 'pop', target: 1 }] } });
  for (let k = 0; k < TICKS_PER_DAY + 60; k++) won.step();
  assert.equal(won.goal.status, 'won');
  assert.ok(won.lore.epilogue);
});

test('lore and the council survive a save', () => {
  const sim = familyColony(61);
  sim.director.unlimited = true;
  usePower(sim, 'manna', { tile: sim.world.idx(sim.world.center.x, sim.world.center.y) });
  setDay(sim, DAYS_PER_YEAR);
  dailyCouncil(sim);
  sim.lore.wonderChoice = 'library';
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.lore.myths.length, 1);
  assert.equal(copy.lore.wonderChoice, 'library');
  assert.ok(copy.council.seated);
  for (let k = 0; k < 120; k++) copy.step();
});
