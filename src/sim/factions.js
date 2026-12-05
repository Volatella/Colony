// Neighbouring powers: settlements and raider gangs with memories of how the colony treated them.
// Diplomacy (gifts, tribute, alliances, ransom), allied war bands, prisoners and kidnapping.
import { TICKS_PER_DAY, TICKS_PER_HOUR } from './defs.js';
import { makeHuman, addThought, hasTrait } from './pawn.js';
import { LAST, RAIDER_GANGS, FIRST_F, FIRST_M } from './names.js';
import { cheb } from './jobs.js';

const SETTLEMENT_NAMES = ['Rivermark', 'Oakhallow', 'Saltreach', 'Duncairn', 'Westerfold', 'Highmere', 'Brackenford', 'Elderwick'];
const COLORS = ['#6aa8e8', '#c8a0e8', '#e8c060', '#70d0b0'];
const GANG_COLOR = '#d05050';

export function makeFactions(rng) {
  const names = rng.shuffle([...SETTLEMENT_NAMES]);
  const list = [];
  const leader = () => rng.pick(rng.chance(0.5) ? FIRST_F : FIRST_M) + ' ' + rng.pick(LAST);
  for (let k = 0; k < 2; k++) {
    const base = k === 0 ? rng.int(5, 35) : rng.int(-35, 15);
    list.push({
      id: 'f' + (k + 1), name: names[k], kind: 'settlement', attitude: base, base, leader: leader(),
      color: COLORS[k], allied: false, captives: [], lastEvent: rng.int(0, 3) * TICKS_PER_DAY, peaceUntil: 0,
    });
  }
  list.push({
    id: 'f3', name: rng.pick(RAIDER_GANGS), kind: 'gang', attitude: -80, base: -80, leader: rng.pick(['Skarn', 'Mordra', 'Krel', 'Brakka']),
    color: GANG_COLOR, allied: false, captives: [], lastEvent: 2 * TICKS_PER_DAY, peaceUntil: 0,
  });
  return { list, pendingRaids: [], pendingAllies: [], log: [] };
}

export function factionById(sim, id) {
  return sim.factions?.list.find((f) => f.id === id) ?? null;
}

export function statusOf(f) {
  if (f.allied) return 'allied';
  if (f.attitude <= -40) return 'hostile';
  if (f.attitude >= 30) return 'friendly';
  return 'neutral';
}

export const STATUS_LABEL = { allied: 'Allied', friendly: 'Friendly', neutral: 'Neutral', hostile: 'Hostile' };

/** Change a faction's attitude, announcing when its stance shifts. */
export function changeAttitude(sim, f, delta, why) {
  if (!f) return;
  const before = statusOf(f);
  const max = f.kind === 'gang' ? -10 : 100;
  f.attitude = Math.max(-100, Math.min(max, f.attitude + delta));
  if (f.allied && f.attitude < 40) {
    f.allied = false;
    sim.log(`${f.name} has broken its alliance with ${sim.colonyName}.`, 'bad');
  }
  const after = statusOf(f);
  if (before !== after && after !== 'allied') {
    const good = ['hostile', 'neutral', 'friendly'].indexOf(after) > ['hostile', 'neutral', 'friendly'].indexOf(before);
    sim.log(`${f.name} is now ${after} toward the colony${why ? ` (${why})` : ''}.`, good ? 'good' : 'bad');
  }
  if (why) {
    sim.factions.log.push({ tick: sim.tick, f: f.id, delta: Math.round(delta), why });
    if (sim.factions.log.length > 40) sim.factions.log.shift();
  }
}

/** Which faction sends the next raid. Falls back to the gang. */
export function pickRaider(sim) {
  const fs = sim.factions?.list ?? [];
  const hostile = fs.filter((f) => statusOf(f) === 'hostile' && f.peaceUntil <= sim.tick);
  if (!hostile.length) return null;
  return sim.rng.weighted(hostile, (f) => (f.kind === 'gang' ? 2 : 1 + (-f.attitude - 40) / 30));
}

/** Which settlement sends a trade caravan. */
export function pickTrader(sim) {
  const fs = (sim.factions?.list ?? []).filter((f) => f.kind === 'settlement' && statusOf(f) !== 'hostile');
  if (!fs.length) return null;
  return sim.rng.weighted(fs, (f) => 1 + Math.max(0, f.attitude) / 25);
}

// ------------------------------------------------------------------ colony strength

export function colonyStrength(sim) {
  let s = 0;
  for (const p of sim.world.colonists(false)) {
    if (p.child) continue;
    s += 1 + p.skills.combat * 0.08 + (p.gear.weapon ? 0.5 : 0) + (p.gear.bow ? 0.6 : 0);
  }
  s += sim.world.buildingsOf('watchtower').filter((b) => b.built).length * 1.5;
  s += sim.world.buildingsOf('barricade').filter((b) => b.built).length * 0.15;
  return s;
}

const VALUE = { wood: 1, stone: 1, iron: 3, berries: 0.6, grain: 0.7, meat: 0.8, meal: 2, herbs: 4, tools: 18, weapons: 14, bows: 10, hides: 2, parkas: 12, fish: 0.6, cabbage: 0.6, bread: 1.6 };

/** Take goods worth `value` from the stores, richest first. Returns false (and takes nothing) if it can't. */
function payGoods(sim, value, keepFood = true) {
  const inv = sim.world.inventory;
  const c = sim.colony;
  const keep = { meal: keepFood ? c.pop * 3 : 0, bread: keepFood ? c.pop * 3 : 0, grain: keepFood ? c.pop * 3 : 0, berries: 0, meat: 0, fish: 0, cabbage: 0 };
  let total = 0;
  for (const k in VALUE) total += Math.max(0, (inv[k] ?? 0) - (keep[k] ?? 0)) * VALUE[k];
  if (total < value) return false;
  let owed = value;
  const order = Object.keys(VALUE).sort((a, b) => (inv[b] ?? 0) * VALUE[b] - (inv[a] ?? 0) * VALUE[a]);
  for (const k of order) {
    while (owed > 0 && (inv[k] ?? 0) > (keep[k] ?? 0)) {
      inv[k]--;
      owed -= VALUE[k];
    }
  }
  return true;
}

// ------------------------------------------------------------------ allied war bands

export function sendAllies(sim, f, n, purpose = 'raid') {
  const { world, rng } = sim;
  const edge = sim.findEdgeTile();
  if (edge == null) return 0;
  const ids = [];
  for (let k = 0; k < n; k++) {
    const t = sim.findNear(world.tx(edge), world.ty(edge), 2);
    const p = makeHuman(sim, world.tx(t), world.ty(t), { faction: 'allies' });
    p.allyOf = f.id;
    p.name = `${p.first} of ${f.name}`;
    p.skills.combat = rng.int(5, 10);
    p.gear.weapon = true;
    p.gear.bow = rng.chance(0.4);
    p.faith = 20;
    p.needs.food = 1;
    p.leaveAt = sim.tick + (purpose === 'raid' ? 1 : 1.5) * TICKS_PER_DAY;
    world.addPawn(p);
    ids.push(p.id);
  }
  sim.log(`Horns on the road: ${n} warriors of ${f.name} have come to fight beside ${sim.colonyName}.`, 'good', ids[0]);
  return n;
}

/** Called when a raid begins: allies may answer, watchtowers give warning. */
export function onRaidStart(sim, raid) {
  for (const f of sim.factions?.list ?? []) {
    if (f.id === raid.factionId) continue;
    const willing = f.allied ? 0.7 : f.attitude >= 60 ? 0.25 : 0;
    if (willing && sim.rng.chance(willing)) {
      sim.factions.pendingAllies.push({ at: sim.tick + sim.rng.int(2, 5) * TICKS_PER_HOUR, f: f.id, n: sim.rng.int(2, 4) });
    }
  }
}

// ------------------------------------------------------------------ prisoners

export function makePrisoner(sim, p) {
  const raid = sim.raids.find((r) => r.members.includes(p.id));
  p.prisoner = {
    from: raid?.factionId ?? p.fromFaction ?? null,
    resistance: sim.rng.int(25, 70) + (hasTrait(p, 'brave') ? 15 : 0),
    since: sim.tick,
  };
  p.faction = 'prisoner';
  p.retreating = false;
  p.raidId = null;
  sim.log(`${p.first} has been taken prisoner.`, 'info', p.id);
}

export function recruitPrisoner(sim, p, how = 'has been won over') {
  const { rng } = sim;
  p.faction = 'colony';
  p.prisoner = null;
  p.last = rng.pick(LAST);
  p.name = `${p.first} ${p.last}`;
  p.faith = Math.max(p.faith, 25);
  p.fear = 0;
  p.retreating = false;
  addThought(sim, p, 'newHome');
  sim.log(`${p.first} ${how} and joins ${sim.colonyName}.`, 'good', p.id);
}

export function releasePrisoner(sim, p, why = 'released') {
  const f = factionById(sim, p.prisoner?.from);
  p.faction = 'released';
  p.prisoner = null;
  if (p.inBed) p.inBed = null;
  if (p.job) sim.endJob(p, 'released');
  if (f) changeAttitude(sim, f, 12, `${p.first} was ${why}`);
  sim.log(`${p.first} has been ${why} and sets off for home.`, 'info', p.id);
}

/** Warden talk: wear down a prisoner's resistance. Returns true if they join. */
export function wardenTalk(sim, warden, p) {
  if (!p.prisoner) return false;
  const leaderBonus = sim.society?.leader === warden.id ? 2 : 0;
  p.prisoner.resistance -= 3 + warden.skills.social * 0.7 + leaderBonus + (hasTrait(warden, 'kind') ? 2 : 0);
  if (p.prisoner.resistance <= 0) {
    recruitPrisoner(sim, p, `has been won over by ${warden.first}`);
    return true;
  }
  return false;
}

export function prisoners(sim) {
  return sim.world.pawns.filter((p) => p.faction === 'prisoner' && !p.dead && !p.left);
}

// ------------------------------------------------------------------ kidnapping

/** A raider leaving the map carries a captive away with them. */
export function carryOffCaptive(sim, raider) {
  const { world } = sim;
  const victim = world.pawns.find((o) => o.carriedBy === raider.id && !o.dead);
  if (!victim) return;
  const raid = sim.raids.find((r) => r.members.includes(raider.id));
  const f = factionById(sim, raid?.factionId);
  victim.carriedBy = null;
  if (victim.faction !== 'colony' || !f) {
    victim.left = true;
    return;
  }
  world.releaseAll(victim.id);
  victim.job = null;
  victim.path = null;
  victim.inBed = null;
  victim.left = true;
  victim.captive = true;
  f.captives.push(JSON.parse(JSON.stringify(victim)));
  sim.log(`${victim.name} has been carried off by ${f.name}! They may yet be ransomed.`, 'death', victim.id);
  for (const o of world.colonists()) {
    if (o.id !== victim.id) addThought(sim, o, o.partner === victim.id || victim.parents?.includes(o.id) ? 'lovedOneTaken' : 'kidnapped');
  }
}

export function returnCaptive(sim, f, idx, how) {
  const { world } = sim;
  const data = f.captives.splice(idx, 1)[0];
  if (!data) return null;
  const edge = sim.findEdgeTile();
  const t = edge ?? world.idx(world.center.x, world.center.y);
  const p = { ...data, x: world.tx(t), y: world.ty(t), px: world.tx(t), py: world.ty(t), left: false, captive: false, job: null, path: null, moveT: 1, waitUntil: 0, carriedBy: null, downed: false, asleep: false };
  p.hp = Math.max(p.hp, p.maxHp * 0.6);
  p.bleeding = 0;
  p.needs.food = Math.max(p.needs.food, 0.5);
  world.pawns = world.pawns.filter((q) => q.id !== p.id);
  world.addPawn(p);
  addThought(sim, p, 'freed');
  for (const o of world.colonists()) if (o !== p) addThought(sim, o, 'captiveReturned');
  sim.log(`${p.name} has come home${how ? `, ${how}` : ''}.`, 'good', p.id);
  return p;
}

// ------------------------------------------------------------------ diplomacy

function diplomacy(sim, f) {
  const { rng, world } = sim;
  const c = sim.colony;
  const st = statusOf(f);
  // ransom: captives come first
  if (f.captives.length && rng.chance(0.5)) {
    const price = 40 + Math.round(Object.values(f.captives[0].skills ?? {}).reduce((a, b) => a + b, 0) * 1.5);
    if (payGoods(sim, price)) {
      const p = returnCaptive(sim, f, 0, `ransomed from ${f.name} for goods worth ${price}`);
      if (p) changeAttitude(sim, f, 5, 'ransom paid');
    } else {
      sim.log(`${f.name} demands goods worth ${price} for ${f.captives[0].first}'s return. The colony cannot pay.`, 'bad');
    }
    return true;
  }
  if (f.allied && rng.chance(0.25)) {
    // an ally asks for aid
    if (c.foodDays > 10 && payGoods(sim, 25, true)) {
      changeAttitude(sim, f, 6, 'sent aid');
      sim.log(`${f.name} asked for help in a lean season. ${sim.colonyName} sent food and supplies.`, 'good');
    } else {
      changeAttitude(sim, f, -6, 'refused aid');
      sim.log(`${f.name} asked for help, but ${sim.colonyName} had nothing to spare.`, 'info');
    }
    return true;
  }
  if (st === 'friendly' || st === 'allied') {
    if (!f.allied && f.attitude >= 70 && rng.chance(0.6)) {
      f.allied = true;
      sim.log(`${f.leader} of ${f.name} offers an alliance, and ${sim.colonyName} accepts. Their warriors will answer a call for aid.`, 'good');
      return true;
    }
    if (rng.chance(0.45)) {
      const gifts = [['meal', rng.int(8, 18)], ['herbs', rng.int(3, 8)], ['iron', rng.int(6, 14)], ['grain', rng.int(15, 30)]];
      const [type, qty] = rng.pick(gifts);
      world.inventory[type] = (world.inventory[type] ?? 0) + qty;
      changeAttitude(sim, f, 2);
      sim.log(`Envoys from ${f.name} arrive bearing gifts: ${qty} ${type}.`, 'good');
      return true;
    }
  }
  const teller = sim.storyteller;
  const threatReady = teller && teller.mode !== 'off' && (teller.threatCooldown ?? 0) <= sim.tick;
  if (st === 'hostile' && threatReady && f.peaceUntil <= sim.tick && sim.day >= 8 && rng.chance(0.35)) {
    // a demand stands in for the storyteller's next major threat
    teller.threatCooldown = sim.tick + 3 * TICKS_PER_DAY;
    teller.cooldowns.raid = sim.tick + 4 * TICKS_PER_DAY;
    // tribute demand
    const price = Math.round(30 + c.pop * 6 + sim.day * 0.8);
    const theirs = 2 + c.pop * 0.35 + sim.day / 25;
    const ours = colonyStrength(sim);
    const leader = sim.society?.leader ? world.getPawn(sim.society.leader) : null;
    const proud = leader && (hasTrait(leader, 'brave') || hasTrait(leader, 'abrasive'));
    if (ours < theirs * (proud ? 0.8 : 1.1) && payGoods(sim, price)) {
      f.peaceUntil = sim.tick + 6 * TICKS_PER_DAY;
      changeAttitude(sim, f, 10, 'tribute paid');
      sim.log(`${f.name} demanded tribute worth ${price}. Outmatched, ${leader ? leader.first : 'the colony'} paid. They promise peace — for now.`, 'bad');
    } else {
      changeAttitude(sim, f, -8, 'tribute refused');
      const harsh = { muse: 0.7, fate: 1, ruin: 1.3 }[teller.mode] ?? 1;
      sim.factions.pendingRaids.push({ at: sim.tick + rng.int(6, 20) * TICKS_PER_HOUR, f: f.id, scale: Math.min(1.8, 0.7 + sim.day * 0.01) * harsh });
      sim.log(`${f.name} demanded tribute worth ${price}. ${leader ? leader.first : 'The colony'} refused. They will come with spears.`, 'bad');
    }
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ ticks

export function hourlyFactions(sim) {
  const fx = sim.factions;
  if (!fx) return;
  const due = fx.pendingRaids.filter((r) => r.at <= sim.tick);
  fx.pendingRaids = fx.pendingRaids.filter((r) => r.at > sim.tick);
  for (const r of due) {
    const f = factionById(sim, r.f);
    if (f && statusOf(f) === 'hostile' && sim.world.colonists().length) sim.spawnRaid(r.scale ?? 1, f.id);
  }
  const allies = fx.pendingAllies.filter((a) => a.at <= sim.tick);
  fx.pendingAllies = fx.pendingAllies.filter((a) => a.at > sim.tick);
  for (const a of allies) {
    const f = factionById(sim, a.f);
    if (f && sim.raids.some((r) => !r.over)) sendAllies(sim, f, a.n);
  }
  // prisoners may slip away when no one keeps watch
  for (const p of prisoners(sim)) {
    if (p.downed || p.inBed) continue;
    const guards = sim.world.colonists(false).filter((o) => !o.child && !o.asleep && cheb(o.x, o.y, p.x, p.y) < 10).length;
    if (!guards && sim.rng.chance(0.02)) {
      p.faction = 'released';
      p.prisoner = null;
      if (p.job) sim.endJob(p, 'escaped');
      sim.log(`${p.first} has escaped captivity!`, 'bad', p.id);
    }
  }
}

export function dailyFactions(sim) {
  const fx = sim.factions;
  if (!fx) return;
  for (const f of fx.list) {
    // grudges and favours fade toward each faction's nature
    f.attitude += (f.base - f.attitude) * 0.03;
    if (sim.tick - f.lastEvent > 4 * TICKS_PER_DAY && sim.rng.chance(0.3)) {
      if (diplomacy(sim, f)) f.lastEvent = sim.tick;
    }
  }
  // the colony's leader decides what to do with prisoners
  for (const p of prisoners(sim)) {
    if (p.downed || p.inBed || !p.prisoner) continue;
    const days = (sim.tick - p.prisoner.since) / TICKS_PER_DAY;
    if ((sim.colony.foodDays < 2 && days > 1) || (days > 8 && p.prisoner.resistance > 30)) releasePrisoner(sim, p);
  }
}

export function attitudeColor(v) {
  return v <= -40 ? '#e05a4a' : v >= 30 ? '#6cc070' : '#c8b070';
}

export { VALUE as GOODS_VALUE };
