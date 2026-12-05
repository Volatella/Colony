import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, DAYS_PER_YEAR, BUILDINGS, ITEMS, BIOMES, T, RAW_FOOD, SPECIES } from '../src/sim/defs.js';
import { SCENARIOS, goalProgress, lockReason } from '../src/sim/director.js';
import { TECH_BY_ID, TECHS } from '../src/sim/tech.js';
import { POWER_BY_ID } from '../src/sim/powers.js';
import { CROP_IDS } from '../src/sim/world.js';
import { applyMods, validateMod, validateScenario, hashOf, modSignature } from '../src/sim/mods.js';
import { encodeWorld, decodeWorld, worldCodeOf } from '../src/sim/share.js';

const example = (name) => JSON.parse(fs.readFileSync(new URL(`../mods/${name}.json`, import.meta.url)));

function run(sim, ticks, until = null) {
  for (let i = 0; i < ticks; i++) {
    sim.step();
    if (until && until()) return i;
  }
  return ticks;
}

// every test leaves the tables as the game ships them
afterEach(() => applyMods([]));

test('the bundled example mods are valid', () => {
  for (const name of JSON.parse(fs.readFileSync(new URL('../mods/index.json', import.meta.url)))) {
    const mod = JSON.parse(fs.readFileSync(new URL(`../mods/${name}`, import.meta.url)));
    assert.deepEqual(validateMod(mod), [], name);
  }
});

test('the schema rejects bad mods with readable reasons', () => {
  const errs = validateMod({
    id: 'Bad Mod', name: 'Broken',
    items: { gold: { name: 'Gold', food: 'lots' } },
    buildings: { mine: { name: 'Mine', w: 9, h: 2, cost: { wod: 10 }, work: 100, wobble: true } },
    crops: { rye: { name: 'Rye', days: 5, yield: 3, item: 'nothing' } },
    scenarios: { shepherd: { name: 'Mine now' } },
    spells: {},
  });
  const has = (re) => assert.ok(errs.some((e) => re.test(e)), `expected ${re} in:\n${errs.join('\n')}`);
  has(/^id: expected a short lowercase name/);
  has(/^items\.gold\.food: expected a number/);
  has(/^buildings\.mine\.w: 9 is out of range \(1 to 6\)/);
  has(/^buildings\.mine\.cost: unknown item "wod"/);
  has(/^buildings\.mine\.wobble: unknown field/);
  has(/^crops\.rye\.item: unknown item "nothing"/);
  has(/^scenarios\.shepherd: that is a built-in scenario/);
  has(/^spells: unknown section/);
  // a broken mod is skipped when applied, and says why
  const sim = new Simulation({ seed: 1, mods: [{ id: 'x', name: 'X', items: { a: { name: 1 } } }] });
  assert.equal(sim.modProblems.length, 1);
  assert.ok(!ITEMS.a);
});

test('without mods, definitions are untouched and applying then clearing restores them', () => {
  const before = JSON.stringify([ITEMS, BUILDINGS, BIOMES, TECHS, CROP_IDS, RAW_FOOD, SPECIES]);
  applyMods([example('orchards'), example('hard-winters')]);
  assert.ok(BUILDINGS.cidery && ITEMS.apples && TECH_BY_ID.orchards && CROP_IDS.includes('apple') && RAW_FOOD.includes('apples'));
  assert.ok(SCENARIOS.longwinter);
  assert.equal(SPECIES.wolf.damage, 9);
  applyMods([]);
  assert.equal(JSON.stringify([ITEMS, BUILDINGS, BIOMES, TECHS, CROP_IDS, RAW_FOOD, SPECIES]), before);
  assert.ok(!SCENARIOS.longwinter && !TECH_BY_ID.orchards);
});

test('an unmodded game plays out exactly the same with the mod system in place', () => {
  const a = new Simulation({ seed: 77, storyteller: 'fate' });
  run(a, 3 * TICKS_PER_DAY);
  // a modded game in between must leave nothing behind
  const m = new Simulation({ seed: 77, storyteller: 'fate', mods: [example('orchards'), example('hard-winters')] });
  run(m, TICKS_PER_DAY);
  const b = new Simulation({ seed: 77, storyteller: 'fate', mods: [] });
  run(b, 3 * TICKS_PER_DAY);
  assert.equal(a.rng.s.toString(), b.rng.s.toString());
  assert.equal(JSON.stringify(a.world.inventory), JSON.stringify(b.world.inventory));
  // and a modded game is itself deterministic
  const m1 = new Simulation({ seed: 5, mods: [example('orchards')] });
  const m2 = new Simulation({ seed: 5, mods: [example('orchards')] });
  for (const s of [m1, m2]) {
    s.tech.known.push('orchards');
    run(s, 4 * TICKS_PER_DAY);
  }
  assert.equal(JSON.stringify(m1.world.inventory), JSON.stringify(m2.world.inventory));
});

test('the colony plants a mod crop and raises a mod building by itself', () => {
  const sim = new Simulation({ seed: 7, storyteller: 'off', mods: [example('orchards')] });
  sim.tech.known.push('orchards');
  sim.world.inventory.wood += 100;
  let planted = false;
  run(sim, 30 * TICKS_PER_DAY, () => {
    planted ||= sim.farmTilesOf('apple') > 0;
    return planted && sim.world.buildingsOf('cidery').length > 0 && sim.world.inventory.apples > 0;
  });
  assert.ok(planted, 'an apple grove was laid out');
  assert.ok(sim.world.buildingsOf('cidery', false).length >= 1, 'a cider house was begun');
  assert.ok(sim.world.buildingsOf('cidery').length >= 1, 'and finished');
  assert.ok(sim.world.inventory.apples > 0, 'apples were harvested');
  assert.ok(BUILDINGS.cidery.joy, 'it is a place of recreation');
});

test('a mod land changes how the world is made', () => {
  const water = (sim) => sim.world.terrain.reduce((n, t) => n + (t <= T.WATER ? 1 : 0), 0);
  const plain = new Simulation({ seed: 9, storyteller: 'off' });
  const lakes = {
    id: 'lakes', name: 'Lakelands',
    biomes: { lakeland: { name: 'Lakelands', base: 'temperate', elev: -0.12, land: 'a country of a thousand lakes', start: { fish: 10 } } },
  };
  const wet = new Simulation({ seed: 9, storyteller: 'off', biome: 'lakeland', mods: [lakes] });
  assert.equal(wet.options.biome, 'lakeland');
  assert.ok(water(wet) > water(plain) * 1.3, `more water (${water(wet)} vs ${water(plain)})`);
  assert.ok(wet.chronicle.some((e) => /thousand lakes/.test(e.text)));
  assert.ok(wet.world.inventory.fish >= 10);
  assert.deepEqual(BIOMES.lakeland.temp, BIOMES.temperate.temp, 'it inherits the rest from its base');
});

test('a custom scenario sets the stage, forbids powers and can be won', () => {
  const def = {
    name: 'Little Town', icon: '⌂', desc: 'Build up.', biome: 'marsh', colonists: 3, storyteller: 'off',
    goods: { iron: 25 }, techs: ['wells'], banned: ['smite'],
    goals: [{ kind: 'pop', target: 3 }, { kind: 'building', target: 1, building: 'well' }, { kind: 'item', target: 20, item: 'iron' }],
  };
  assert.deepEqual(validateScenario(def), []);
  assert.ok(validateScenario({ ...def, goals: [{ kind: 'building', target: 1, building: 'castle' }] }).some((e) => /unknown building/.test(e)));
  const sim = new Simulation({ seed: 4, scenario: 'custom-town', scenarioDef: def });
  assert.equal(sim.options.biome, 'marsh');
  assert.equal(sim.world.colonists().length, 3);
  assert.equal(sim.storyteller.mode, 'off');
  assert.ok(sim.world.inventory.iron >= 25);
  assert.ok(sim.tech.known.includes('wells'));
  assert.match(lockReason(sim, POWER_BY_ID.smite) ?? '', /Forbidden/);
  assert.equal(goalProgress(sim).length, 3);
  sim.world.placeBuilding('well', sim.world.center.x + 6, sim.world.center.y + 6, true);
  run(sim, 2 * 60);
  assert.equal(sim.goal.status, 'won');
  assert.ok(sim.chronicle.some((e) => /Victory/.test(e.text)));
  // it survives a save, rules and all
  const copy = Simulation.fromSave(sim.save());
  assert.equal(copy.goal.status, 'won');
  assert.ok(SCENARIOS['custom-town']);
});

test('a scenario with a deadline is lost when time runs out', () => {
  const sim = new Simulation({
    seed: 4, storyteller: 'off', scenario: 'custom-race',
    scenarioDef: { name: 'Race', goals: [{ kind: 'pop', target: 40 }], days: 1 },
  });
  run(sim, TICKS_PER_DAY + 2 * 60);
  assert.equal(sim.goal.status, 'lost');
});

test('a mod scenario plays from the mod, and a save remembers its mods', () => {
  const hw = example('hard-winters');
  const sim = new Simulation({ seed: 12, scenario: 'longwinter', mods: [hw] });
  assert.equal(sim.options.biome, 'tundra');
  assert.equal(sim.world.colonists().length, 6);
  run(sim, TICKS_PER_DAY);
  const json = sim.save();
  applyMods([]); // as if the player switched mods off before loading
  assert.ok(!SCENARIOS.longwinter);
  const copy = Simulation.fromSave(json);
  assert.equal(copy.options.mods[0].id, 'hard-winters');
  assert.ok(SCENARIOS.longwinter, 'loading brings the mods back');
  assert.equal(SPECIES.wolf.damage, 9);
  assert.equal(copy.goal.id, 'longwinter');
  run(copy, 60);
  // and a fresh unmodded game afterwards plays by the plain rules
  const plain = new Simulation({ seed: 1 });
  assert.ok(!SCENARIOS.longwinter && plain.modProblems.length === 0);
  assert.equal(SPECIES.wolf.damage, 7);
  assert.ok(DAYS_PER_YEAR > 0);
});

test('world codes round-trip the settings, custom scenarios and mod fingerprints', () => {
  const orchards = example('orchards');
  const opts = {
    seed: 123456, biome: 'arid', colonists: 7, scenario: 'custom-x', storyteller: 'ruin', unlimited: true,
    scenarioDef: { name: 'Sands ☼', goals: [{ kind: 'faith', target: 60 }] }, mods: [orchards],
  };
  const code = encodeWorld(opts);
  assert.match(code, /^PRV1\.[A-Za-z0-9_-]+$/);
  const back = decodeWorld(code);
  assert.equal(back.seed, 123456);
  assert.equal(back.biome, 'arid');
  assert.equal(back.colonists, 7);
  assert.equal(back.storyteller, 'ruin');
  assert.equal(back.unlimited, true);
  assert.deepEqual(back.scenarioDef, opts.scenarioDef);
  assert.deepEqual(back.mods, [{ id: 'orchards', hash: hashOf(orchards) }]);
  assert.deepEqual(modSignature([orchards]), [['orchards', hashOf(orchards)]]);
  // a link works as well as a bare code
  assert.equal(decodeWorld(`https://example.org/#w=${code}`).seed, 123456);
  assert.throws(() => decodeWorld('hello'), /not a Providence world code/);
  assert.throws(() => decodeWorld('PRV1.!!!!'), /damaged/);
  // the same code gives the same world
  const a = new Simulation({ seed: 99, biome: 'tundra', storyteller: 'off' });
  const o = decodeWorld(worldCodeOf(a));
  const b = new Simulation({ ...o, mods: [] });
  assert.equal(a.colonyName, b.colonyName);
  assert.equal(a.world.terrain.join(), b.world.terrain.join());
  // hashes do not care about key order
  assert.equal(hashOf({ a: 1, b: [1, 2] }), hashOf({ b: [1, 2], a: 1 }));
  assert.notEqual(hashOf({ a: 1 }), hashOf({ a: 2 }));
});

test('mod creatures roam the land', () => {
  const mod = {
    id: 'elk', name: 'Elk',
    species: { elk: { name: 'Elk', hp: 70, speed: 1.2, damage: 5, meat: 16, hides: 3, color: '#7a5a3a', timid: true, wild: { capacity: 8, herd: [2, 3] } } },
  };
  const sim = new Simulation({ seed: 3, storyteller: 'off', mods: [mod] });
  const elk = () => sim.world.pawns.filter((p) => p.species === 'elk' && !p.dead).length;
  assert.ok(elk() >= 2, 'a herd is there from the start');
  run(sim, 2 * TICKS_PER_DAY);
  assert.ok(elk() >= 1, 'and they live on');
});
