import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim/simulation.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../src/sim/defs.js';
import { statusOf, changeAttitude, makePrisoner, wardenTalk, pickRaider, carryOffCaptive, returnCaptive } from '../src/sim/factions.js';
import { makeRaider } from '../src/sim/pawn.js';
import { attack, towerVolley } from '../src/sim/combat.js';
import { usePower } from '../src/sim/powers.js';
import { findPath } from '../src/sim/path.js';

function run(sim, ticks) {
  for (let i = 0; i < ticks; i++) sim.step();
}

test('the world has neighbouring settlements and a hostile gang', () => {
  const sim = new Simulation({ seed: 21, storyteller: 'off' });
  const fs = sim.factions.list;
  assert.equal(fs.filter((f) => f.kind === 'settlement').length, 2);
  const gang = fs.find((f) => f.kind === 'gang');
  assert.equal(statusOf(gang), 'hostile');
  assert.equal(pickRaider(sim), gang);
  // determinism: the same seed makes the same neighbours
  const again = new Simulation({ seed: 21, storyteller: 'off' });
  assert.deepEqual(again.factions.list.map((f) => f.name), fs.map((f) => f.name));
});

test('attitude changes move a faction between stances', () => {
  const sim = new Simulation({ seed: 22, storyteller: 'off' });
  const f = sim.factions.list[0];
  changeAttitude(sim, f, -200, 'test');
  assert.equal(statusOf(f), 'hostile');
  changeAttitude(sim, f, 150, 'test');
  assert.equal(statusOf(f), 'friendly');
  const gang = sim.factions.list.find((x) => x.kind === 'gang');
  changeAttitude(sim, gang, 500);
  assert.ok(gang.attitude <= -10, 'gangs never become friends');
});

test('raids come from a faction and lose heart when the warlord falls', () => {
  const sim = new Simulation({ seed: 23, storyteller: 'off' });
  run(sim, TICKS_PER_HOUR * 2);
  assert.ok(sim.spawnRaid(2));
  const raid = sim.raids[0];
  assert.ok(raid.factionId, 'raid is tied to a faction');
  assert.ok(raid.leader, 'a larger raid has a warlord');
  const leader = sim.world.getPawn(raid.leader);
  leader.downed = true;
  sim.updateRaids();
  assert.ok(raid.retreating, 'raid retreats once its leader falls');
});

test('prisoners are won over by wardens', () => {
  const sim = new Simulation({ seed: 24, storyteller: 'off' });
  const c = sim.world.center;
  const r = makeRaider(sim, c.x, c.y, 'test');
  sim.world.addPawn(r);
  makePrisoner(sim, r);
  assert.equal(r.faction, 'prisoner');
  const warden = sim.world.colonists()[0];
  let joined = false;
  for (let k = 0; k < 40 && !joined; k++) joined = wardenTalk(sim, warden, r);
  assert.ok(joined);
  assert.equal(r.faction, 'colony');
});

test('a carried-off settler becomes a captive and can come home', () => {
  const sim = new Simulation({ seed: 25, storyteller: 'off' });
  run(sim, TICKS_PER_HOUR);
  sim.spawnRaid(1);
  const raid = sim.raids[0];
  const raider = sim.world.getPawn(raid.members[0]);
  const victim = sim.world.colonists()[0];
  victim.downed = true;
  victim.carriedBy = raider.id;
  carryOffCaptive(sim, raider);
  const f = sim.factions.list.find((x) => x.id === raid.factionId);
  assert.equal(f.captives.length, 1);
  assert.ok(victim.left);
  const back = returnCaptive(sim, f, 0, 'for a test');
  assert.ok(back && !back.left && back.faction === 'colony');
  assert.ok(sim.world.colonists().some((p) => p.id === victim.id));
});

test('bows shoot at range and watchtowers defend', () => {
  const sim = new Simulation({ seed: 26, storyteller: 'off' });
  const c = sim.world.center;
  const archer = sim.world.colonists()[0];
  archer.gear.bow = true;
  archer.skills.combat = 20;
  const r = makeRaider(sim, archer.x + 5, archer.y, 'test');
  sim.world.addPawn(r);
  const hp = r.hp;
  for (let k = 0; k < 10; k++) attack(sim, archer, r, 5);
  assert.ok(r.hp < hp || r.dead, 'arrows hit at range');
  assert.ok(sim.effects.some((e) => e.type === 'arrow'));
  const tower = sim.world.placeBuilding('watchtower', c.x + 4, c.y + 4, true);
  const r2 = makeRaider(sim, c.x + 8, c.y + 5, 'test');
  sim.world.addPawn(r2);
  archer.x = c.x + 5;
  archer.y = c.y + 5;
  const hp2 = r2.hp;
  for (let k = 0; k < 15; k++) towerVolley(sim);
  assert.ok(tower && (r2.hp < hp2 || r2.dead), 'manned tower hits raiders');
});

test('diplomacy powers shift relations', () => {
  const sim = new Simulation({ seed: 27, storyteller: 'off', unlimited: true });
  const settlements = sim.factions.list.filter((f) => f.kind === 'settlement');
  const worst = Math.min(...settlements.map((f) => f.attitude));
  assert.equal(usePower(sim, 'treaty', {}), null);
  assert.ok(Math.min(...settlements.map((f) => f.attitude)) > worst);
  const best = [...settlements].sort((a, b) => b.attitude - a.attitude)[0];
  assert.equal(usePower(sim, 'enmity', {}), null);
  assert.equal(statusOf(best), 'hostile');
  const r = makeRaider(sim, sim.world.center.x, sim.world.center.y, 'test');
  sim.world.addPawn(r);
  assert.equal(usePower(sim, 'turncoat', { pawn: r.id }), null);
  assert.equal(r.faction, 'colony');
});

test('deep snow does not exhaust long paths', () => {
  const sim = new Simulation({ seed: 9, storyteller: 'off' });
  const w = sim.world;
  w.snowLevel = 1;
  const c = w.center;
  let far = null;
  for (let r = 30; r > 15 && far == null; r--) {
    for (const [dx, dy] of [[r, r], [-r, r], [r, -r], [-r, -r], [r, 0], [0, r]]) {
      const x = c.x + dx, y = c.y + dy;
      if (w.inBounds(x, y) && w.passable(w.idx(x, y)) && findPath(w, w.idx(c.x, c.y), { goal: w.idx(x, y), maxNodes: 60000 })) {
        far = w.idx(x, y);
        break;
      }
    }
  }
  assert.ok(far != null);
  assert.ok(findPath(w, far, { goal: w.idx(c.x, c.y), adjacent: true, maxNodes: 6000 }), 'path found within the normal budget');
});

test('factions survive a save round-trip', () => {
  const sim = new Simulation({ seed: 28, storyteller: 'fate' });
  run(sim, TICKS_PER_DAY);
  changeAttitude(sim, sim.factions.list[0], 20, 'gift');
  const back = Simulation.fromSave(sim.save());
  assert.deepEqual(back.factions, sim.factions);
  run(back, TICKS_PER_HOUR * 4);
});
