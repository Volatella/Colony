// Creature creation, thoughts, damage and death.
import { TRAITS, TRAIT_CONFLICTS, SKILLS, SPECIES, BUILDINGS, TICKS_PER_HOUR } from './defs.js';
import { FIRST_F, FIRST_M, LAST, RAIDER_NAMES } from './names.js';
import { assignBackstory } from './society.js';

export const THOUGHTS = {
  ateMeal: { label: 'Ate a fine meal', mood: 5, hours: 8 },
  ateRaw: { label: 'Ate raw food', mood: -4, hours: 6 },
  sleptOutside: { label: 'Slept outside', mood: -5, hours: 14 },
  sleptBed: { label: 'Slept under a roof', mood: 3, hours: 14 },
  sleptCold: { label: 'Slept in the cold', mood: -6, hours: 14 },
  colonistDied: { label: 'A colonist died', mood: -4, hours: 48, stack: 5 },
  friendDied: { label: 'A friend died', mood: -12, hours: 120, stack: 3 },
  rivalDied: { label: 'A rival died', mood: 4, hours: 48 },
  partnerDied: { label: 'Lost the one they loved', mood: -28, hours: 280 },
  childDied: { label: 'Their child died', mood: -32, hours: 320 },
  parentDied: { label: 'A parent died', mood: -18, hours: 200 },
  sawCorpse: { label: 'Saw an unburied body', mood: -5, hours: 12 },
  buriedFriend: { label: 'Laid a friend to rest', mood: 3, hours: 24 },
  blessed: { label: 'Touched by the Director', mood: 12, hours: 48 },
  miracle: { label: 'Witnessed a miracle', mood: 7, hours: 48 },
  wrath: { label: 'Witnessed divine wrath', mood: -7, hours: 48 },
  struck: { label: 'Struck by divine wrath', mood: -15, hours: 96 },
  inspired: { label: 'Divine inspiration', mood: 16, hours: 24 },
  prayed: { label: 'Prayed', mood: 4, hours: 12 },
  chat: { label: 'Pleasant conversation', mood: 2, hours: 8, stack: 4 },
  deepTalk: { label: 'Deep conversation', mood: 4, hours: 16, stack: 2 },
  insulted: { label: 'Was insulted', mood: -5, hours: 16, stack: 3 },
  newLove: { label: 'Fell in love', mood: 10, hours: 120 },
  heartbroken: { label: 'Heartbroken', mood: -12, hours: 120 },
  rejected: { label: 'Rejected', mood: -6, hours: 48 },
  married: { label: 'Just married', mood: 15, hours: 200 },
  attendedWedding: { label: 'Attended a wedding', mood: 5, hours: 72 },
  newBaby: { label: 'A child was born', mood: 6, hours: 72 },
  ownBaby: { label: 'Became a parent', mood: 14, hours: 160 },
  harvest: { label: 'Bountiful harvest', mood: 5, hours: 48 },
  raided: { label: 'Home was attacked', mood: -6, hours: 48 },
  victory: { label: 'Drove off raiders', mood: 8, hours: 72 },
  visions: { label: 'Haunted by strange visions', mood: -10, hours: 24 },
  catharsis: { label: 'Catharsis', mood: 12, hours: 48 },
  newHome: { label: 'Found a new home', mood: 8, hours: 72 },
  traded: { label: 'Traded with a caravan', mood: 3, hours: 48 },
  heirloom: { label: 'Received a family heirloom', mood: 6, hours: 72 },
  kinLeft: { label: 'Kin left to found a new village', mood: -6, hours: 96 },
  kinVisit: { label: 'Kin came home to visit', mood: 10, hours: 72 },
  kinNews: { label: 'News from a daughter village', mood: 3, hours: 24 },
  shipwrecked: { label: 'Nearly drowned in a shipwreck', mood: -10, hours: 72 },
  newBoat: { label: 'A new boat for the colony', mood: 3, hours: 24 },
  leviathanSlain: { label: 'The Leviathan is dead', mood: 10, hours: 96 },
  tamedAnimal: { label: 'Tamed an animal', mood: 6, hours: 48 },
  marketDay: { label: 'Enjoyed market day', mood: 3, hours: 24 },
  wounded: { label: 'Recently wounded', mood: -4, hours: 24 },
  rainbow: { label: 'Saw a rainbow', mood: 4, hours: 12 },
  ateWithoutTable: { label: 'Ate food off the ground', mood: -2, hours: 6 },
  beautifulDay: { label: 'A beautiful day', mood: 3, hours: 6 },
  worship: { label: 'Worshipped with others', mood: 7, hours: 36 },
  tavern: { label: 'A night at the tavern', mood: 6, hours: 20 },
  discovery: { label: 'We learned something new', mood: 4, hours: 36 },
  trophy: { label: 'We slew a legend', mood: 10, hours: 96 },
  artifact: { label: 'A relic of the old world', mood: 5, hours: 48 },
  flooded: { label: 'The flood took our things', mood: -5, hours: 36 },
  tornado: { label: 'A whirlwind tore through home', mood: -6, hours: 36 },
  ashsky: { label: 'Ash blots out the sun', mood: -4, hours: 6 },
  pests: { label: 'Rats in the stores', mood: -3, hours: 12 },
  kidnapped: { label: 'A settler was carried off', mood: -6, hours: 96 },
  lovedOneTaken: { label: 'Someone I love was taken', mood: -16, hours: 240 },
  freed: { label: 'Free again', mood: 12, hours: 96 },
  captiveReturned: { label: 'A captive came home', mood: 6, hours: 48 },
  alliesCame: { label: 'Our allies answered', mood: 5, hours: 48 },
  feast: { label: 'Enjoyed a feast', mood: 10, hours: 60 },
  festival: { label: 'Celebrated a festival', mood: 12, hours: 72 },
  festivalSkipped: { label: 'No heart for the festival', mood: -6, hours: 48 },
  holyday: { label: 'Kept a holy day', mood: 8, hours: 48 },
  wonderBuilt: { label: 'Raised a wonder of the age', mood: 10, hours: 120 },
  councilWon: { label: 'The council heeded my house', mood: 4, hours: 48 },
  councilLost: { label: 'The council overruled my house', mood: -4, hours: 48 },
  heardMyth: { label: 'Heard an old tale of the Director', mood: 3, hours: 24 },
  rivalGift: { label: 'Received a gift from another god', mood: 5, hours: 36 },
  rivalWrath: { label: 'Felt the wrath of another god', mood: -6, hours: 36 },
  rivalAnswered: { label: 'Saw the Director answer the other god', mood: 4, hours: 36 },
  brokeCommandment: { label: 'Broke the Director\'s commandment', mood: -7, hours: 30, stack: 2 },
  keptCommandment: { label: 'Kept the commandment', mood: 3, hours: 26 },
  electedLeader: { label: 'Chosen as leader', mood: 10, hours: 120 },
  deposed: { label: 'Lost the leadership', mood: -10, hours: 120 },
};

function pickTraits(rng) {
  const keys = Object.keys(TRAITS);
  const n = rng.weighted([0, 1, 2, 3], (k) => [1, 4, 4, 1.5][k]);
  const out = [];
  let guard = 0;
  while (out.length < n && guard++ < 50) {
    const t = rng.pick(keys);
    if (out.includes(t)) continue;
    if (TRAIT_CONFLICTS.some(([a, b]) => (a === t && out.includes(b)) || (b === t && out.includes(a)))) continue;
    out.push(t);
  }
  return out;
}

function basePawn(world, x, y) {
  return {
    id: world.newId(),
    kind: 'human',
    species: 'human',
    faction: 'colony',
    x, y, px: x, py: y, moveT: 1, moveDur: 1,
    path: null,
    job: null,
    idleTicks: 0,
    needs: { food: 0.8, rest: 0.85, joy: 0.6, warmth: 1 },
    mood: 55,
    moodTarget: 55,
    thoughts: [],
    traits: [],
    skills: {},
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    injuries: [],
    disease: null,
    downed: false,
    dead: false,
    asleep: false,
    faith: 30,
    fear: 0,
    opinions: {},
    partner: null,
    spouse: false,
    parents: [],
    carry: null,
    gear: { tool: false, weapon: false, bow: false, coat: false, clothes: false },
    mental: null,
    pregnant: null,
    attackCd: 0,
    lastHitBy: null,
    joinedTick: 0,
  };
}

export function makeHuman(sim, x, y, opts = {}) {
  const { world, rng } = sim;
  const p = basePawn(world, x, y);
  p.gender = opts.gender ?? (rng.chance(0.5) ? 'f' : 'm');
  const taken = new Set(world.pawns.filter((o) => o.kind === 'human' && !o.dead).map((o) => o.first));
  const pool = (p.gender === 'f' ? FIRST_F : FIRST_M).filter((n) => !taken.has(n));
  p.first = opts.first ?? rng.pick(pool.length ? pool : p.gender === 'f' ? FIRST_F : FIRST_M);
  p.last = opts.last ?? rng.pick(LAST);
  p.name = `${p.first} ${p.last}`;
  p.age = opts.age ?? Math.round(rng.range(18, 52));
  p.faction = opts.faction ?? 'colony';
  p.traits = opts.traits ?? pickTraits(rng);
  for (const s of SKILLS) p.skills[s] = Math.max(0, Math.min(20, Math.round(rng.gauss(4, 3))));
  // one or two specialities
  for (let k = 0; k < 2; k++) p.skills[rng.pick(SKILLS)] += rng.int(3, 7);
  for (const s of SKILLS) p.skills[s] = Math.min(20, p.skills[s]);
  if (p.traits.includes('greenthumb')) p.skills.farming = Math.min(20, p.skills.farming + TRAITS.greenthumb.farmBonus);
  const faithMul = traitVal(p, 'faith', 1);
  p.faith = Math.max(0, Math.min(100, rng.gauss(30, 12) * faithMul));
  p.joinedTick = sim.tick;
  if (p.age < 14) p.child = true;
  else assignBackstory(rng, p, p.age >= 20);
  return p;
}

export function makeChild(sim, x, y, mother, father) {
  const p = makeHuman(sim, x, y, {
    age: 0,
    last: (father || mother).last,
    traits: [],
  });
  p.parents = [mother?.id, father?.id].filter(Boolean);
  for (const s in p.skills) p.skills[s] = 0;
  p.child = true;
  p.faith = ((mother?.faith ?? 30) + (father?.faith ?? 30)) / 2;
  p.ageTicks = 0;
  return p;
}

export function makeRaider(sim, x, y, gang) {
  const p = makeHuman(sim, x, y, { faction: 'raiders' });
  p.first = sim.rng.pick(RAIDER_NAMES);
  p.name = `${p.first} of ${gang}`;
  p.skills.combat = sim.rng.int(3, 9 + Math.min(6, Math.floor(sim.day / 20)));
  p.gear.weapon = sim.rng.chance(Math.min(0.8, 0.35 + sim.day / 100));
  p.gear.bow = sim.day >= 10 && sim.rng.chance(Math.min(0.35, 0.1 + sim.day / 200));
  p.faith = 0;
  p.needs.food = 1;
  return p;
}

export function makeAnimal(sim, species, x, y) {
  const { world } = sim;
  const p = basePawn(world, x, y);
  const sp = SPECIES[species];
  p.kind = 'animal';
  p.species = species;
  p.faction = 'wild';
  p.name = sp.name;
  p.hp = p.maxHp = sp.hp;
  p.age = sim.rng.int(1, 8);
  p.skills = { combat: species === 'wolf' ? 8 : 3 };
  p.needs.food = sim.rng.range(0.5, 1);
  return p;
}

export function traitVal(p, key, dflt) {
  let v = dflt;
  for (const t of p.traits) {
    const d = TRAITS[t];
    if (d && d[key] !== undefined) {
      if (typeof d[key] === 'number' && typeof dflt === 'number') v = dflt === 0 ? v + d[key] : v * d[key];
      else v = d[key];
    }
  }
  return v;
}
export function hasTrait(p, t) {
  return p.traits.includes(t);
}

export function addThought(sim, p, key, opts = {}) {
  if (p.kind !== 'human' || p.dead) return;
  const def = THOUGHTS[key];
  if (!def) return;
  const max = def.stack ?? 1;
  const same = p.thoughts.filter((t) => t.key === key);
  const expires = sim.tick + (opts.hours ?? def.hours) * TICKS_PER_HOUR;
  if (same.length >= max) {
    same[0].expires = expires;
    return;
  }
  p.thoughts.push({ key, label: opts.label ?? def.label, mood: opts.mood ?? def.mood, expires });
}

export function opinion(p, other) {
  return p.opinions[other.id] ?? 0;
}
export function changeOpinion(p, other, delta) {
  if (!other || other.id === p.id) return;
  p.opinions[other.id] = Math.max(-100, Math.min(100, (p.opinions[other.id] ?? 0) + delta));
}

export function workSpeed(p, skill) {
  let s = 0.6 + (p.skills[skill] ?? 0) * 0.05;
  s *= traitVal(p, 'work', 1);
  if (p.gear.tool) s *= p.ironTools ? 1.45 : 1.3;
  if (p.disease) s *= 0.6;
  if (p.hp < 70) s *= 0.5 + p.hp / 140;
  if (p.inspiredUntil && p.inspiredUntil > 0) s *= 1.5;
  if (p.child) s *= 0.4;
  if (p.heirloom?.gear === 'tool') s *= 1.15;
  return s;
}

export function gainSkill(p, skill, amount = 0.002) {
  if (p.skills[skill] === undefined) return;
  const cur = p.skills[skill];
  p.skills[skill] = Math.min(20, cur + amount / (1 + cur * 0.15));
}

export function damage(sim, p, amount, cause, kind = 'blunt', attacker = null) {
  if (p.dead) return;
  const tough = p.kind === 'human' ? traitVal(p, 'toughness', 1) : 1;
  const dmg = amount * tough;
  p.hp -= dmg;
  if (attacker) p.lastHitBy = attacker.id;
  if (kind === 'cut' || kind === 'bite' || kind === 'arrow') p.bleeding += dmg * 0.035;
  if (dmg >= 3) {
    p.injuries.push({ kind, sev: dmg, tended: false, tick: sim.tick });
    if (p.injuries.length > 8) p.injuries.shift();
    addThought(sim, p, 'wounded');
  }
  if (p.asleep && dmg > 1) p.asleep = false;
  if (p.hp <= 0) {
    kill(sim, p, cause);
    return;
  }
  if (p.hp < p.maxHp * 0.3 && !p.downed) {
    p.downed = true;
    p.asleep = false;
    p.path = null;
    if (p.job) sim.endJob(p, 'downed');
    if (p.faction === 'colony' && p.kind === 'human') sim.log(`${p.first} has collapsed from ${cause}.`, 'bad', p.id);
  }
}

export function kill(sim, p, cause) {
  if (p.dead) return;
  const { world } = sim;
  p.dead = true;
  p.deathCause = cause;
  p.deathTick = sim.tick;
  if (p.job) sim.endJob(p, 'dead');
  world.releaseAll(p.id);
  const here = world.idx(Math.round(p.x), Math.round(p.y));
  if (p.carry) {
    world.dropItem(here, p.carry.type, p.carry.qty);
    p.carry = null;
  }
  if (p.kind === 'animal') {
    const foe = p.tamed && p.lastHitBy != null ? world.getPawn(p.lastHitBy) : null;
    if (foe && foe.kind === 'animal' && !foe.tamed && sim.stats) sim.stats.livestockLost = (sim.stats.livestockLost ?? 0) + 1;
    const meat = SPECIES[p.species].meat ?? 0;
    if (meat) world.dropItem(here, 'meat', meat);
    const hides = SPECIES[p.species].hides ?? 0;
    if (hides) world.dropItem(here, 'hides', hides);
    if (SPECIES[p.species].mythic) sim.onBeastSlain?.(p);
    return;
  }
  world.corpses.push({ id: p.id, name: p.name, faction: p.faction, tile: here, tick: sim.tick, buried: false });
  if (p.faction === 'colony' && sim.stats) {
    const foe = p.lastHitBy != null ? world.getPawn(p.lastHitBy) : null;
    if (foe && /blood loss|wound/.test(cause) && (foe.faction === 'raiders' || (foe.kind === 'animal' && !foe.tamed && SPECIES[foe.species].predator))) {
      sim.stats.slainByFoes = (sim.stats.slainByFoes ?? 0) + 1;
      sim.stats.slainByFoesLast = foe.kind === 'animal' ? 'wolves' : 'raiders';
    }
  }
  if (p.gear.weapon && p.faction !== 'colony') world.dropItem(here, 'weapons', 1);
  if (p.gear.bow && p.faction !== 'colony') world.dropItem(here, 'bows', 1);
  if (p.faction === 'colony') {
    sim.log(`${p.name} has died (${cause}).`, 'death', p.id);
    sim.stats.deaths++;
    for (const o of world.colonists()) {
      if (o.id === p.id) continue;
      const op = opinion(o, p);
      if (o.partner === p.id) {
        addThought(sim, o, 'partnerDied');
        o.partner = null;
        o.spouse = false;
      } else if (p.parents.includes(o.id)) addThought(sim, o, 'childDied');
      else if (o.parents.includes(p.id)) addThought(sim, o, 'parentDied');
      else if (op >= 30) addThought(sim, o, 'friendDied');
      else if (op <= -30) addThought(sim, o, 'rivalDied');
      else addThought(sim, o, 'colonistDied');
    }
  }
  sim.onPawnDeath?.(p);
}

export function bedsFor(world) {
  let beds = 0;
  for (const b of world.buildings.values()) if (b.built && BUILDINGS[b.type].beds && !BUILDINGS[b.type].medical) beds += BUILDINGS[b.type].beds;
  return beds;
}

export function describeHealth(p) {
  if (p.dead) return 'Dead';
  if (p.downed) return 'Downed';
  if (p.disease) return p.disease.name;
  if (p.hp < 50) return 'Badly hurt';
  if (p.hp < 90) return 'Injured';
  return 'Healthy';
}
