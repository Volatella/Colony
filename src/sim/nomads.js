// Nomad bands. From the second year, small bands of travellers follow the seasons across the
// land. They pitch their tents by water for a few days, trade, watch, and move on, unless the
// colony gives them reason to stay. Nothing is scripted about whether they join. It depends on
// what they see: full stores, a feast while they are camped, a god they recognise, a miracle,
// and whether the council or the Director bids them welcome. Their old fires leave the ground
// richer.
import { TICKS_PER_DAY, DAYS_PER_YEAR, T, P, TERRAIN, ITEMS } from './defs.js';
import { makeHuman, addThought } from './pawn.js';
import { register } from './legacy.js';
import { cheb, makeJob, randomNearbyTile, jobFight } from './jobs.js';
import { leaveMapJob, nearestThreat } from './ai.js';

export const INVITE_COST = 20;
const JOIN_AT = 50;

const BAND_NAMES = ['the Reed-folk', 'the Salt Walkers', 'the Long Road clan', 'the Ash-and-Ember band', 'the Heron people', 'the Winter Drovers', 'the Stone Singers', 'the Lantern kin'];

function hash(n) {
  let h = n >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
}

export function makeNomads() {
  return { bands: [], nextAt: null, joined: 0, met: 0 };
}

export function campedBands(sim) {
  return (sim.nomads?.bands ?? []).filter((b) => b.state === 'camped');
}

export function bandMembers(sim, band) {
  return band.members.map((id) => sim.world.getPawn(id)).filter((p) => p && !p.dead && !p.left);
}

/** A camp site: open ground by fresh water, some way off from the colony. */
function findCamp(sim) {
  const { world, rng } = sim;
  const c = world.center;
  for (let k = 0; k < 300; k++) {
    const x = rng.int(4, world.w - 5), y = rng.int(4, world.h - 5);
    const d = cheb(x, y, c.x, c.y);
    if (d < 14 || d > 34) continue;
    const i = world.idx(x, y);
    if (!TERRAIN[world.terrain[i]].buildable || world.buildingAt[i] >= 0) continue;
    let water = false, open = 0;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        if (!world.inBounds(x + dx, y + dy)) continue;
        const j = world.idx(x + dx, y + dy);
        if (world.terrain[j] === T.WATER) water = true;
        if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2 && world.passable(j) && world.buildingAt[j] < 0 && world.plant[j] !== P.TREE) open++;
      }
    }
    if (water && open >= 22) return { x, y };
  }
  return null;
}

/** A band arrives. Returns the band, or null if there is nowhere for it to camp. */
export function spawnBand(sim) {
  const { world, rng } = sim;
  const camp = findCamp(sim);
  if (!camp) return null;
  const edge = sim.findEdgeTile();
  if (edge == null) return null;
  const N = sim.nomads;
  const h = hash(sim.seed * 31 + sim.day);
  const R = sim.rival && !sim.rival.departed ? sim.rival : null;
  const band = {
    id: world.newId(), name: BAND_NAMES[(h + N.met) % BAND_NAMES.length], members: [], camp, arrived: sim.tick,
    leaveAt: sim.tick + rng.int(3, 5) * TICKS_PER_DAY, state: 'camped', welcome: rng.int(0, 15),
    god: R && rng.chance(0.4) ? 'rival' : 'director', traded: false, invited: false, feasted: 0, seen: [],
  };
  const last = band.name.replace(/^the /, '').split(' ')[0].replace(/-.*/, '');
  const n = rng.int(3, 5);
  for (let k = 0; k < n; k++) {
    const t = sim.findNear(world.tx(edge), world.ty(edge), 2);
    const child = k === n - 1 && n >= 4 && rng.chance(0.5);
    const p = makeHuman(sim, world.tx(t), world.ty(t), { faction: 'nomads', last, age: child ? rng.int(6, 12) : undefined });
    p.child = child;
    p.band = band.id;
    p.gear.weapon = !child && rng.chance(0.5);
    if (band.god === 'rival') {
      p.faith = Math.min(p.faith, 20);
      p.rivalFaith = 55;
    } else p.faith = Math.max(p.faith, 40);
    world.addPawn(p);
    band.members.push(p.id);
  }
  N.bands.push(band);
  N.met++;
  sim.stats.nomadBands = (sim.stats.nomadBands ?? 0) + 1;
  const godNote = band.god === 'rival' ? ` They make signs to ${R.name}.` : '';
  sim.log(`A band of ${n} travellers, ${band.name}, comes over the horizon and pitches its tents by the water.${godNote}`, 'info', band.members[0]);
  return band;
}

/** What a nomad does: keep camp, visit the colony, defend themselves, or move on. */
export function chooseNomadJob(sim, p) {
  if (p.downed) return null;
  const band = sim.nomads?.bands.find((b) => b.id === p.band);
  if (!band || band.state !== 'camped') return leaveMapJob(sim, p, 'Moving on');
  const threat = nearestThreat(sim, p, 7);
  if (threat && !p.child) return jobFight(sim, p, threat);
  const c = sim.world.center;
  const visit = !p.child && sim.hour >= 9 && sim.hour < 17 && sim.rng.chance(0.3);
  const at = visit ? c : band.camp;
  const tile = randomNearbyTile(sim, at.x, at.y, visit ? 6 : 3);
  if (tile == null) return makeJob('idle', 'Resting', [{ k: 'work', ticks: 60 }]);
  return makeJob(visit ? 'visit' : 'camp', visit ? 'Visiting the colony' : sim.hour >= 21 || sim.hour < 6 ? 'Sleeping in the tents' : 'Keeping camp',
    [{ k: 'goto', tile }, { k: 'work', ticks: sim.rng.int(60, 220) }]);
}

/** Hourly: they live off their own stores, notice feasts, and trade when they come close. */
export function hourlyNomads(sim) {
  const N = sim.nomads;
  if (!N?.bands.length) return;
  const g = sim.society.gathering;
  for (const band of campedBands(sim)) {
    const members = bandMembers(sim, band);
    for (const p of members) {
      p.needs.food = Math.max(p.needs.food, 0.6);
      p.needs.rest = Math.max(p.needs.rest, 0.6);
    }
    if (!members.length) {
      band.state = 'gone';
      continue;
    }
    // a feast or festival while they are camped: they are asked to the fire
    if (g && (g.type === 'feast' || g.type === 'festival')) {
      band.welcome += 3;
      if (!band.feasted) sim.log(`${cap(band.name)} are asked to share the ${g.type === 'festival' ? 'festival' : 'feast'}, and come to the fire.`, 'good', members[0].id);
      band.feasted++;
    }
    if (!band.traded && members.some((m) => !m.child && cheb(m.x, m.y, sim.world.center.x, sim.world.center.y) < 8)) {
      band.traded = true;
      trade(sim, band);
    }
  }
}

function trade(sim, band) {
  const inv = sim.world.inventory;
  const { rng } = sim;
  // they bring what the road gives, and take a little of what the colony has to spare
  const gifts = { herbs: rng.int(2, 8), hides: rng.int(0, 4), berries: rng.int(4, 14) };
  const brought = [];
  for (const [k, n] of Object.entries(gifts)) {
    if (!n || !ITEMS[k]) continue;
    inv[k] = (inv[k] ?? 0) + n;
    brought.push(`${n} ${ITEMS[k].name.toLowerCase()}`);
  }
  const spare = (inv.meal ?? 0) > sim.colony.pop * 4;
  if (spare) inv.meal -= 4;
  band.welcome += spare ? 8 : 4;
  sim.log(`${cap(band.name)} trade at the colony: ${brought.join(', ')}${spare ? ', for a few meals' : ''}.`, 'good');
}

/** Their view of the colony, once a day: food, faith, and how they have been treated. */
function judge(sim, band) {
  const c = sim.colony;
  let d = 0;
  if ((c.foodDays ?? 0) >= 4) d += 4;
  else if ((c.foodDays ?? 0) < 2) d -= 6;
  const adults = sim.world.colonists().filter((p) => !p.child);
  const faith = adults.length ? adults.reduce((s, p) => s + p.faith, 0) / adults.length : 0;
  if (band.god === 'director') d += faith > 55 ? 4 : faith < 25 ? -3 : 1;
  else {
    const R = sim.rival;
    const fol = adults.filter((p) => p.cultist).length;
    d += R && !R.departed && fol * 3 >= adults.length ? 5 : -3;
  }
  if (c.pop >= sim.options.popCap) d -= 20;
  if (sim.raids.some((r) => !r.over)) d -= 2;
  band.welcome += d;
}

/** Daily: bands arrive with the seasons, judge the colony, and stay or move on. */
export function dailyNomads(sim) {
  if (sim.day < DAYS_PER_YEAR || sim.options.nomads === false) return;
  const N = sim.nomads;
  // the roads close in winter
  if (N.nextAt == null) N.nextAt = sim.tick + (6 + (hash(sim.seed) % 10)) * TICKS_PER_DAY;
  if (sim.tick >= N.nextAt && sim.season !== 3 && !campedBands(sim).length && sim.colony.pop >= 2) {
    N.nextAt = sim.tick + sim.rng.int(12, 24) * TICKS_PER_DAY;
    spawnBand(sim);
  }
  for (const band of campedBands(sim)) {
    judge(sim, band);
    // a band the council is deciding on waits for the vote
    const pending = sim.council?.proposal?.kind === 'welcomeBand';
    if ((sim.tick < band.leaveAt || pending) && band.welcome > -25) continue;
    if (band.welcome >= JOIN_AT && sim.colony.pop < sim.options.popCap) join(sim, band);
    else moveOn(sim, band);
  }
  N.bands = N.bands.filter((b) => b.state === 'camped' || sim.tick - b.arrived < 10 * TICKS_PER_DAY);
}

function join(sim, band) {
  const members = bandMembers(sim, band);
  band.state = 'joined';
  sim.nomads.joined += members.length;
  for (const p of members) {
    p.faction = 'colony';
    p.band = null;
    if (p.job) sim.endJob(p, 'joined');
    register(sim, p);
    addThought(sim, p, 'newHome');
    if (band.god === 'rival' && sim.rival && !sim.rival.departed && !p.child) p.cultist = true;
  }
  sim.extinct = false;
  const why = band.feasted ? 'they have eaten at your fire' : band.invited ? 'a dream told them to' : 'the stores are full and the people kind';
  sim.log(`${cap(band.name)} strike their tents for the last time: ${members.length} of them ask to join ${sim.colonyName}, for ${why}.`, 'good', members[0]?.id ?? null);
  fertilise(sim, band);
}

function moveOn(sim, band) {
  band.state = 'gone';
  const hostile = band.welcome <= -25;
  sim.log(hostile ? `${cap(band.name)} break camp in a hurry and leave, muttering about the colony.` : `${cap(band.name)} fold their tents and move on with the season.`, hostile ? 'bad' : 'info');
  fertilise(sim, band);
  for (const p of bandMembers(sim, band)) if (p.job) sim.endJob(p, 'leaving');
}

/** Old campfires: the ashes enrich the ground where the tents stood. */
function fertilise(sim, band) {
  const { world } = sim;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = band.camp.x + dx, y = band.camp.y + dy;
      if (!world.inBounds(x, y) || dx * dx + dy * dy > 5) continue;
      const i = world.idx(x, y);
      if (world.terrain[i] === T.GRASS || world.terrain[i] === T.DIRT || world.terrain[i] === T.SAND) world.terrain[i] = T.SOIL;
    }
  }
  world.allDirty = true;
}

/** The Director sends the band's elders a dream of the colony. */
export function inviteBand(sim) {
  const band = campedBands(sim)[0];
  if (!band) return 'No travellers are camped nearby.';
  if (band.invited) return 'They have already dreamed of the colony.';
  const cost = sim.director.unlimited ? 0 : INVITE_COST;
  if (sim.director.favor < cost) return 'Not enough Favor';
  sim.director.favor -= cost;
  band.invited = true;
  band.welcome += band.god === 'rival' ? 10 : 22;
  for (const p of bandMembers(sim, band)) if (band.god === 'director') p.faith = Math.min(100, p.faith + 6);
  sim.log(`The elders of ${band.name} dream of warm hearths and a good harvest at ${sim.colonyName}.`, 'divine');
  return null;
}

/** A miracle or wrath seen by travellers (called from witness()). */
export function nomadWitness(sim, p, kind) {
  const band = sim.nomads?.bands.find((b) => b.id === p.band);
  if (!band || band.seen.includes(sim.tick)) return;
  band.seen.push(sim.tick);
  if (band.seen.length > 6) band.seen.shift();
  const rival = !!sim.rivalActing;
  const theirs = rival === (band.god === 'rival');
  band.welcome += kind === 'miracle' ? (theirs ? 12 : 4) : theirs ? 2 : -12;
}

/** The council decides whether to ask them to stay. */
export function councilOnBand(sim, passed) {
  const band = campedBands(sim)[0];
  if (!band) return;
  band.welcome += passed ? 25 : -15;
  sim.log(passed ? `The council sends word to ${band.name}: there is room at ${sim.colonyName} if they want it.` : `The council will not have ${band.name} settle here.`, passed ? 'good' : 'info');
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
