import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, DAYS_PER_YEAR } from '../src/sim/defs.js';
import { makeChild, kill } from '../src/sim/pawn.js';
import {
  register, personOf, addDeed, houses, greatHouse, generations, generationTitle, inheritName, startExodus, summarizeYear, historyText, dailyLegacy,
  HEIRLOOM_MIN_RENOWN, childrenOf,
} from '../src/sim/legacy.js';
import { usePower } from '../src/sim/powers.js';
import { directorTitle } from '../src/sim/powers.js';

function grow(sim, n) {
  // add settlers until the colony has n
  while (sim.world.colonists().length < n) sim.spawnWanderer();
  for (const p of sim.world.colonists()) {
    p.child = false;
    if (p.age < 18) p.age = 20;
  }
}

test('every founder is in the registry and the dead are remembered', () => {
  const sim = new Simulation({ seed: 101, storyteller: 'off' });
  const cols = sim.world.colonists();
  for (const p of cols) assert.ok(personOf(sim, p.id), p.name);
  const p = cols[0];
  addDeed(sim, p, 'Did something brave', 5);
  kill(sim, p, 'old age');
  const r = personOf(sim, p.id);
  assert.equal(r.cause, 'old age');
  assert.ok(r.died != null);
  assert.equal(r.renown, 5);
  assert.match(historyText(sim), /IN MEMORIAM[\s\S]*old age/);
});

test('children join their family and take the more renowned name', () => {
  const sim = new Simulation({ seed: 102, storyteller: 'off' });
  const [mother, father] = sim.world.colonists();
  mother.gender = 'f';
  father.gender = 'm';
  father.last = 'Plain';
  mother.last = 'Famous';
  register(sim, mother);
  register(sim, father);
  addDeed(sim, mother, 'Slew the Great Bear', 20);
  const child = makeChild(sim, mother.x, mother.y, mother, father);
  assert.equal(child.last, 'Plain', 'the father\'s name by default');
  inheritName(sim, child, mother, father);
  assert.equal(child.last, 'Famous', 'but a renowned mother passes on hers');
  sim.world.addPawn(child);
  const r = register(sim, child);
  assert.equal(r.gen, 2);
  assert.equal(generations(sim), 2);
  assert.deepEqual(childrenOf(sim, mother.id).map((x) => x.id), [child.id]);
  // a third generation earns the Director a new epithet
  const grand = makeChild(sim, child.x, child.y, child, null);
  sim.world.addPawn(grand);
  register(sim, grand);
  assert.equal(generations(sim), 3);
  assert.equal(generationTitle(sim), 'Watcher of Three Generations');
  assert.match(directorTitle(sim), /Three Generations/);
  assert.equal(greatHouse(sim).name, 'Famous');
});

test('a renowned settler leaves an heirloom to their child', () => {
  const sim = new Simulation({ seed: 103, storyteller: 'off' });
  const [hero, other] = sim.world.colonists();
  hero.gear.weapon = true;
  addDeed(sim, hero, 'Struck down a warlord', HEIRLOOM_MIN_RENOWN);
  const kid = makeChild(sim, hero.x, hero.y, hero, null);
  kid.child = false;
  kid.age = 16;
  sim.world.addPawn(kid);
  register(sim, kid);
  kill(sim, hero, 'blood loss');
  const h = sim.legacy.heirlooms[0];
  assert.ok(h, 'an heirloom was made');
  assert.equal(h.name, `${hero.first}'s Spear`);
  assert.equal(h.holder, kid.id, 'the child inherits');
  assert.equal(kid.heirloom.name, h.name);
  assert.ok(sim.chronicle.some((e) => /now carries/.test(e.text)));
  // when the carrier dies it passes on again
  kill(sim, kid, 'fever');
  assert.equal(h.history.length, 2);
  assert.ok(h.holder == null || h.holder !== kid.id);
  void other;
});

test('the history book summarises each year', () => {
  const sim = new Simulation({ seed: 104, storyteller: 'off' });
  dailyLegacy(sim);
  const start = sim.legacy.current;
  assert.equal(start.year, 1);
  sim.stats.births += 2;
  sim.stats.raids = (sim.stats.raids ?? 0) + 3;
  sim.director.grace += 100;
  const y = summarizeYear(sim, start);
  assert.match(y.text, /First Year/);
  assert.match(y.text, /2 children were born/);
  assert.match(y.text, /Raiders came 3 times/);
  assert.match(y.text, /Director was kind/);
  // the year rolls over on its own
  sim.tick = DAYS_PER_YEAR * TICKS_PER_DAY;
  dailyLegacy(sim);
  assert.equal(sim.legacy.years.length, 1);
  assert.equal(sim.legacy.current.year, 2);
  assert.match(historyText(sim), /Year 1[\s\S]*Year 2 \(so far\)/);
});

test('an exodus founds a daughter village that becomes a neighbour', () => {
  const sim = new Simulation({ seed: 105, storyteller: 'off' });
  assert.match(startExodus(sim), /Too few/);
  grow(sim, 14);
  const before = sim.world.colonists().length;
  sim.director.favor = 200;
  sim.director.domains.fate.xp = 1000;
  assert.equal(usePower(sim, 'exodus', {}), null);
  const f = sim.factions.list.find((x) => x.daughter);
  assert.ok(f, 'a daughter faction exists');
  assert.equal(f.kind, 'settlement');
  const leaving = sim.world.pawns.filter((p) => p.faction === 'emigrant');
  assert.ok(leaving.length >= 3 && leaving.length <= 10, `${leaving.length} leave`);
  assert.equal(sim.world.colonists().length, before - leaving.length);
  assert.ok(leaving.every((p) => personOf(sim, p.id).left?.to === f.name));
  // they walk off the map
  for (let k = 0; k < TICKS_PER_DAY && sim.world.pawns.some((p) => p.faction === 'emigrant' && !p.left); k++) sim.step();
  assert.ok(sim.world.pawns.filter((p) => p.faction === 'emigrant').length < leaving.length, 'the pioneers have gone');
  assert.ok(sim.chronicle.some((e) => /set out to found/.test(e.text)));
  assert.equal(sim.legacy.daughters, 1);
});

test('the legacy survives a save', () => {
  const sim = new Simulation({ seed: 106, storyteller: 'off' });
  const p = sim.world.colonists()[0];
  addDeed(sim, p, 'Founded the colony', 4);
  sim.legacy.heirlooms.push({ id: 9, name: 'Old Spear', gear: 'weapon', holder: p.id, history: [], makerName: 'Someone' });
  p.heirloom = { id: 9, name: 'Old Spear', gear: 'weapon' };
  const copy = Simulation.fromSave(sim.save());
  assert.equal(personOf(copy, p.id).renown, 4);
  assert.equal(copy.legacy.heirlooms[0].name, 'Old Spear');
  assert.equal(copy.world.getPawn(p.id).heirloom.name, 'Old Spear');
  assert.equal(houses(copy).length, houses(sim).length);
});
