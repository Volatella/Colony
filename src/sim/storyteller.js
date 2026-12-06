// The autonomous storyteller: when enabled, fate itself sends events even while the Director watches.
import { TICKS_PER_HOUR, TICKS_PER_DAY } from './defs.js';
import { usePower } from './powers.js';
import { setWeather, addCondition } from './environment.js';
import { biomeOf } from './catastrophes.js';
import { startSquall } from './seas.js';
import { arrive } from './rival.js';
import { SPECIES } from './defs.js';

export const STORYTELLERS = {
  off: { name: 'None', desc: 'Only you shape events. The world is otherwise calm.', rate: 0, cruelty: 0 },
  muse: { name: 'Gentle Muse', desc: 'Mostly kind fortune, with the occasional hardship.', rate: 0.8, cruelty: 0.25 },
  fate: { name: 'Balanced Fate', desc: 'A fair mix of fortune and peril that grows with the colony.', rate: 1, cruelty: 0.5 },
  ruin: { name: 'Cruel Ruin', desc: 'A hostile world that tests the colony relentlessly.', rate: 1.4, cruelty: 0.8 },
};

// weight(sim) returns relative likelihood; good = whether it helps the colony
const INCIDENTS = [
  { id: 'wanderer', good: true, cd: 6, weight: (s) => (s.colony.pop < 4 ? 3 : s.colony.pop < s.options.popCap ? 1 : 0) },
  { id: 'caravan', good: true, cd: 5, weight: () => 1.2 },
  { id: 'herd', good: true, cd: 3, weight: () => 1.2, target: 'edge' },
  { id: 'manna', good: true, cd: 8, weight: (s) => (s.colony.foodDays < 2 ? 2 : 0.2), target: 'center' },
  { id: 'fertile', good: true, cd: 10, weight: (s) => (s.season < 2 ? 0.6 : 0) },
  { id: 'aurora', good: true, cd: 8, weight: (s) => (s.season === 3 ? 0.8 : 0.2) },
  { id: 'harvest', good: true, cd: 8, weight: (s) => (s.colony.farmTiles > 0 && s.env.growing ? 0.6 : 0), target: 'farm' },
  { id: 'raid', good: false, major: true, cd: 5, minDay: 6, weight: (s) => 1 + s.colony.pop * 0.12 },
  { id: 'bigraid', good: false, major: true, cd: 14, minDay: 18, weight: (s) => (s.colony.pop >= 7 ? 0.5 : 0) },
  { id: 'wolves', good: false, major: true, cd: 8, minDay: 8, weight: (s) => (s.season === 3 ? 1.2 : 0.5) },
  { id: 'coldsnap', good: false, cd: 10, minDay: 5, weight: (s) => (s.season === 3 || s.season === 2 ? 0.8 : 0.1) },
  { id: 'heatwave', good: false, cd: 10, minDay: 5, weight: (s) => (s.season === 1 ? 0.8 : 0) },
  { id: 'drought', good: false, cd: 12, minDay: 6, weight: (s) => (s.season === 1 ? 0.6 : s.season === 0 ? 0.2 : 0) * biomeOf(s).drought },
  { id: 'blight', good: false, cd: 12, minDay: 6, weight: (s) => (s.colony.farmTiles > 20 && s.env.growing ? 0.5 : 0) },
  { id: 'flu', good: false, cd: 8, minDay: 3, weight: (s) => 0.6 * biomeOf(s).disease },
  { id: 'flood', good: false, cd: 12, minDay: 7, weight: (s) => (s.season === 0 ? 0.5 : s.season === 2 ? 0.25 : 0.08) * biomeOf(s).flood },
  { id: 'tornado', good: false, cd: 14, minDay: 10, weight: (s) => (s.season === 1 ? 0.35 : s.season === 0 ? 0.15 : 0.02) * biomeOf(s).tornado, target: 'edge' },
  { id: 'locusts', good: false, cd: 16, minDay: 12, weight: (s) => (s.season <= 1 && s.colony.farmTiles > 12 ? 0.3 : 0) * biomeOf(s).locusts, target: 'edge' },
  { id: 'rats', good: false, cd: 12, minDay: 10, weight: (s) => ((s.colony.food ?? 0) > (s.colony.pop ?? 0) * 12 ? 0.45 : 0.08) },
  { id: 'eruption', good: false, cd: 40, minDay: 24, weight: () => 0.08 },
  { id: 'beast', good: false, major: true, cd: 30, minDay: 22, weight: (s) => (s.colony.pop >= 6 && !s.world.pawns.some((a) => !a.dead && SPECIES[a.species]?.mythic) ? 0.25 : 0) },
  { id: 'unearth', good: true, cd: 20, minDay: 10, weight: (s) => (s.world.ruins.every((r) => r.explored) ? 0.15 : 0), target: 'wild' },
  { id: 'plague', good: false, major: true, cd: 20, minDay: 15, weight: (s) => (s.colony.pop > 5 ? 0.3 : 0) },
  { id: 'quake', good: false, major: true, cd: 25, minDay: 20, weight: () => 0.15 },
  { id: 'eclipse', good: false, cd: 15, minDay: 8, weight: () => 0.2 },
  { id: 'squall', good: false, cd: 10, minDay: 6, weight: (s) => ((s.seas?.deep ?? 0) > 300 && (biomeOf(s).sea || s.seas.boats.length) ? (s.season === 2 ? 0.7 : 0.35) * (biomeOf(s).squall ?? 0.3) * (s.seas.boats.length ? 1.5 : 1) : 0) },
  { id: 'leviathan', good: false, major: true, cd: 40, minDay: 30, weight: (s) => (biomeOf(s).sea && s.seas?.boats.length && !s.world.pawns.some((a) => !a.dead && !a.left && SPECIES[a.species]?.mythic) ? 0.18 : 0) },
  { id: 'rival', good: false, major: true, cd: 40, minDay: 40, weight: (s) => (!s.rival && s.options.rival !== false && s.colony.pop >= 4 ? 0.15 : 0) },
  { id: 'storm', good: false, cd: 3, weight: (s) => (s.season === 1 ? 0.8 : 0.3) },
];

export function makeStoryteller() {
  return { mode: 'fate', nextAt: 2 * TICKS_PER_DAY, cooldowns: {}, threat: 0 };
}

export function tickStoryteller(sim) {
  const st = sim.storyteller;
  const def = STORYTELLERS[st.mode];
  if (!def || def.rate <= 0) return;
  if (sim.tick < st.nextAt) return;
  const { rng } = sim;
  // next check in 8-30 hours, faster for higher rates
  st.nextAt = sim.tick + Math.round(rng.range(10, 30) * TICKS_PER_HOUR / def.rate);
  const day = sim.tick / TICKS_PER_DAY;
  // if the colony is in a bad way, cruel tellers press on; kind ones back off
  const struggling = sim.colony.pop <= 2 || sim.colony.foodDays < 1;
  const cruelty = struggling ? def.cruelty * 0.5 : def.cruelty;
  const wantBad = rng.chance(cruelty);
  const threatReady = (st.threatCooldown ?? 0) <= sim.tick;
  const options = INCIDENTS.filter((inc) => inc.good !== wantBad && (inc.minDay ?? 0) <= day && (st.cooldowns[inc.id] ?? 0) <= sim.tick &&
    (!inc.major || threatReady));
  const inc = rng.weighted(options, (o) => o.weight(sim));
  if (!inc) return;
  st.cooldowns[inc.id] = sim.tick + inc.cd * TICKS_PER_DAY;
  if (inc.major) st.threatCooldown = sim.tick + 3 * TICKS_PER_DAY;
  fire(sim, inc);
}

function fire(sim, inc) {
  const { world, rng } = sim;
  switch (inc.id) {
    case 'raid': {
      const day = sim.tick / TICKS_PER_DAY;
      const harsh = { muse: 0.7, fate: 1, ruin: 1.3 }[sim.storyteller.mode] ?? 1;
      sim.spawnRaid(Math.min(1.8, 0.6 + day * 0.01) * harsh);
      return;
    }
    case 'flu': {
      const cols = world.colonists();
      if (!cols.length) return;
      const p = rng.pick(cols);
      sim.infect(p, 'flu');
      sim.log(`${p.first} has come down with the flu.`, 'bad', p.id);
      return;
    }
    case 'storm':
      setWeather(sim, 'storm', rng.int(4, 10));
      sim.log('A thunderstorm rolls across the land.', 'info');
      return;
    case 'squall':
      startSquall(sim);
      return;
    case 'rival':
      arrive(sim);
      return;
    case 'fertile':
      addCondition(sim, 'fertile', 48);
      sim.log('Fate smiles: a fertile spell begins.', 'good');
      return;
  }
  let target = {};
  if (inc.target === 'edge') {
    const t = sim.findEdgeTile();
    if (t == null) return;
    // a little way in from the edge
    const x = world.tx(t), y = world.ty(t);
    const cx = world.center.x, cy = world.center.y;
    const ix = Math.round(x + (cx - x) * 0.3), iy = Math.round(y + (cy - y) * 0.3);
    target.tile = world.passable(world.idx(ix, iy)) ? world.idx(ix, iy) : t;
  } else if (inc.target === 'wild') {
    const t = sim.randomWildTile();
    if (t == null) return;
    target.tile = t;
  } else if (inc.target === 'center') {
    target.tile = world.idx(world.center.x + 1, world.center.y + 1);
  } else if (inc.target === 'farm') {
    const tiles = [...sim.farmTiles];
    if (!tiles.length) return;
    target.tile = rng.pick(tiles);
  }
  const err = usePower(sim, inc.id, target, true);
  if (err) return;
}
