import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, BUILDINGS } from '../src/sim/defs.js';
import { TECHS, addResearch, setFocus, eraOf, available, knows, ensureProject } from '../src/sim/tech.js';
import { usePower } from '../src/sim/powers.js';
import { jobBake, jobResearch } from '../src/sim/jobs.js';

function run(sim, ticks) {
  for (let i = 0; i < ticks; i++) sim.step();
}

function learn(sim, id) {
  setFocus(sim, id);
  addResearch(sim, 1000);
}

test('research completes technologies and advances eras', () => {
  const sim = new Simulation({ seed: 31, storyteller: 'off' });
  assert.equal(eraOf(sim), 0);
  assert.ok(available(sim).every((t) => t.era === 0));
  for (const id of ['hearth', 'tailoring', 'fishing']) learn(sim, id);
  assert.equal(eraOf(sim), 1, 'three stone-age discoveries open the Bronze Age');
  assert.ok(available(sim).some((t) => t.era === 1));
  assert.ok(sim.chronicle.some((e) => /Bronze Age/.test(e.text)));
});

test('the Director can guide focus but not past the era', () => {
  const sim = new Simulation({ seed: 32, storyteller: 'off' });
  assert.ok(setFocus(sim, 'iron'), 'iron-age focus is refused in the stone age');
  assert.equal(setFocus(sim, 'cabbage'), null);
  assert.equal(ensureProject(sim).id, 'cabbage');
});

test('settlers build a study and research on their own', () => {
  const sim = new Simulation({ seed: 33, storyteller: 'off' });
  const c = sim.world.center;
  const bench = sim.world.placeBuilding('bench', c.x + 6, c.y - 6, true) ?? sim.world.placeBuilding('bench', c.x - 7, c.y + 6, true);
  assert.ok(bench);
  const p = sim.world.colonists()[0];
  assert.ok(jobResearch(sim, p), 'a settler can study');
  run(sim, 6 * TICKS_PER_DAY);
  assert.ok(sim.tech.points > 0, 'research points accumulate');
});

test('parkas and hearths keep settlers warm', () => {
  const sim = new Simulation({ seed: 34, storyteller: 'off' });
  const p = sim.world.colonists()[0];
  sim.env.temperature = -25;
  // freeze someone without gear in the open
  const probe = (coat) => {
    p.gear.coat = coat;
    p.needs.warmth = 1;
    p.inBed = null;
    for (let k = 0; k < 120; k++) {
      sim.tick++;
      sim.tickNeeds(p);
    }
    return p.needs.warmth;
  };
  const bare = probe(false);
  const clad = probe(true);
  assert.ok(clad > bare, `a parka slows the cold (${clad} vs ${bare})`);
  learn(sim, 'tailoring');
  assert.ok(knows(sim, 'tailoring'));
});

test('a bakery turns grain into bread', () => {
  const sim = new Simulation({ seed: 35, storyteller: 'off' });
  learn(sim, 'hearth');
  learn(sim, 'tailoring');
  learn(sim, 'fishing');
  learn(sim, 'baking');
  const c = sim.world.center;
  let b = null;
  for (let r = 4; r < 14 && !b; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
    if (!b && sim.world.canPlace('bakery', c.x + dx, c.y + dy, 1)) b = sim.world.placeBuilding('bakery', c.x + dx, c.y + dy, true);
  }
  assert.ok(b && BUILDINGS.bakery.bake);
  sim.world.inventory.grain = 30;
  const p = sim.world.colonists()[0];
  p.job = jobBake(sim, p);
  assert.ok(p.job, 'baking job available');
  for (let k = 0; k < 2000 && p.job; k++) sim.step();
  assert.ok(sim.world.inventory.bread > 0, 'bread was baked');
});

test('Revelation and Dark Age change what the colony knows', () => {
  const sim = new Simulation({ seed: 36, storyteller: 'off', unlimited: true });
  setFocus(sim, 'fishing');
  assert.equal(usePower(sim, 'revelation', {}), null);
  assert.ok(knows(sim, 'fishing') || sim.tech.progress > 0);
  learn(sim, 'hearth');
  const before = sim.tech.known.length;
  assert.equal(usePower(sim, 'darkage', {}), null);
  assert.equal(sim.tech.known.length, before - 1);
});

test('every technology has a valid era and cost', () => {
  for (const t of TECHS) {
    assert.ok(t.era >= 0 && t.era <= 2 && t.cost > 0 && t.name && t.desc);
  }
  for (const k in BUILDINGS) if (BUILDINGS[k].tech) assert.ok(TECHS.some((t) => t.id === BUILDINGS[k].tech), `${k} needs a known tech`);
});

test('knowledge survives a save round-trip', () => {
  const sim = new Simulation({ seed: 37, storyteller: 'fate' });
  learn(sim, 'fishing');
  run(sim, TICKS_PER_HOUR * 3);
  const back = Simulation.fromSave(sim.save());
  assert.deepEqual(back.tech, sim.tech);
});
