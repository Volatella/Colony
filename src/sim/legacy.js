// Legacy: the colony remembers. A registry of everyone who ever lived, the families (houses)
// they founded and the renown of their deeds, heirlooms handed down the generations, a history
// book written year by year, and daughter villages founded by those who leave.
import { TICKS_PER_DAY, DAYS_PER_YEAR, BUILDINGS } from './defs.js';
import { addThought } from './pawn.js';
import { ERAS, eraOf } from './tech.js';

export function makeLegacy() {
  return { people: {}, heirlooms: [], years: [], current: null, daughters: 0, nextHeirloom: 1 };
}

const ORDINAL = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

// ------------------------------------------------------------------ the registry

/** Add a settler to the registry (idempotent) and return their record. */
export function register(sim, p) {
  const L = sim.legacy;
  let r = L.people[p.id];
  if (!r) {
    const parents = (p.parents ?? []).map((id) => L.people[id]).filter(Boolean);
    r = L.people[p.id] = {
      id: p.id, first: p.first, last: p.last, gender: p.gender, born: p.age === 0 && p.child ? sim.tick : null, bornAge: Math.floor(p.age),
      joined: sim.tick, parents: [...(p.parents ?? [])], died: null, cause: null, left: null, deeds: [], renown: 0,
      gen: parents.length ? 1 + Math.max(...parents.map((x) => x.gen)) : 1,
    };
  }
  r.first = p.first;
  r.last = p.last;
  return r;
}

export function personOf(sim, id) {
  return sim.legacy?.people[id] ?? null;
}

export function childrenOf(sim, id) {
  return Object.values(sim.legacy.people).filter((r) => r.parents.includes(id));
}

/** Remember a deed; renown accrues to the settler and to their house. */
export function addDeed(sim, p, text, renown) {
  if (!p || p.faction !== 'colony' || p.kind !== 'human') return;
  const r = register(sim, p);
  r.deeds.push({ tick: sim.tick, text });
  if (r.deeds.length > 12) r.deeds.shift();
  r.renown += renown;
}

/** Families by surname, most renowned first. */
export function houses(sim) {
  const by = {};
  for (const r of Object.values(sim.legacy.people)) {
    const h = (by[r.last] ??= { name: r.last, renown: 0, members: 0, living: 0, founded: r.joined, gens: 0 });
    h.renown += r.renown;
    h.members++;
    h.gens = Math.max(h.gens, r.gen);
    h.founded = Math.min(h.founded, r.joined);
    const p = sim.world.getPawn(r.id);
    if (p && !p.dead && !p.left && p.faction === 'colony') h.living++;
  }
  return Object.values(by).sort((a, b) => b.renown - a.renown || b.members - a.members);
}

export function greatHouse(sim) {
  const h = houses(sim).find((x) => x.living > 0 && x.renown > 0);
  return h ?? null;
}

/** How many generations of settlers have lived in the colony. */
export function generations(sim) {
  let g = 0;
  for (const r of Object.values(sim.legacy?.people ?? {})) g = Math.max(g, r.gen);
  return g;
}

export function generationTitle(sim) {
  const g = generations(sim);
  return g >= 3 ? `Watcher of ${COUNT[g] ?? g} Generations` : null;
}

/** A newborn takes the name of whichever parent's house is the more renowned. */
export function inheritName(sim, child, mother, father) {
  if (!mother || !father || mother.last === father.last) return;
  const hs = houses(sim);
  const rank = (n) => hs.find((h) => h.name === n)?.renown ?? 0;
  if (rank(mother.last) > rank(father.last)) {
    child.last = mother.last;
    child.name = `${child.first} ${child.last}`;
  }
}

// ------------------------------------------------------------------ the chronicle feeds the legacy

const DEEDS = [
  [/returns from the ruins with an ancient relic/, 'Brought home a relic of the old world', 15],
  [/has been chosen to lead/, 'Was chosen to lead the colony', 8],
  [/now preaches as a prophet/, 'Became a prophet of the Director', 10],
  [/has tamed/, 'Tamed a beast of the field', 2],
  [/have married|are now married|married/, 'Married', 3],
  [/has come of age/, 'Came of age', 1],
  [/searched the ruins|explored the ruins/, 'Explored the old ruins', 3],
  [/has built a fishing boat/, 'Built a fishing boat', 2],
  [/swims .*to shore, half drowned/, 'Survived a shipwreck', 3],
];

/** Called for every chronicle entry. */
export function onChronicle(sim, e) {
  const L = sim.legacy;
  if (!L) return;
  const year = L.current;
  if (year && NOTABLE.some((r) => r.test(e.text))) {
    year.events.push(e.text);
    if (year.events.length > 30) year.events.shift();
  }
  if (!e.ref) return;
  const p = sim.world.getPawn(e.ref);
  if (!p || p.kind !== 'human' || p.faction !== 'colony') return;
  for (const [re, text, renown] of DEEDS) {
    if (!re.test(e.text)) continue;
    if (text) addDeed(sim, p, text, renown);
    break;
  }
}

const NOTABLE = [
  /^Victory|^Defeat/, /ancient relic/, /has been slain/, /^Raiders!.*led by/, /enters the .* Age/, /^Discovery!/, /chosen to lead/,
  /colony has fallen/, /set out to found/, /waters rise|tornado touches|mountain splits|locust swarm|plague rats|eruption|ash winter|ash-choked/i,
  /prophet/, /heirloom/, /fishing boat|capsizes|never comes home|squall blows in|Longboats|Leviathan|lighthouse/i, /^Faith milestone/, /Great Temple|temple now stands/, /alliance/, /is now hostile/,
];

// ------------------------------------------------------------------ deaths and heirlooms

const HEIRLOOM_KIND = [
  ['weapon', 'Spear'], ['bow', 'Bow'], ['tool', 'Hammer'], ['coat', 'Cloak'], ['clothes', 'Mantle'],
];
export const HEIRLOOM_MIN_RENOWN = 10;

/** A settler of the colony has died: close their record, pass on their heirloom, make a new one. */
export function onDeath(sim, p) {
  if (!sim.legacy || p.kind !== 'human' || p.faction !== 'colony') return;
  const r = register(sim, p);
  r.died = sim.tick;
  r.cause = p.deathCause;
  r.age = Math.floor(p.age);
  if (p.age >= 60) r.renown += 4;
  // an heirloom the dead carried passes on
  if (p.heirloom) {
    const h = sim.legacy.heirlooms.find((x) => x.id === p.heirloom.id);
    p.heirloom = null;
    if (h) passOn(sim, h, p);
  } else if (r.renown >= HEIRLOOM_MIN_RENOWN) {
    const kind = HEIRLOOM_KIND.find(([g]) => p.gear?.[g]);
    if (kind) {
      const h = {
        id: sim.legacy.nextHeirloom++, name: `${p.first}'s ${kind[1]}`, gear: kind[0], maker: p.id, makerName: p.name,
        holder: null, made: sim.tick, history: [],
      };
      sim.legacy.heirlooms.push(h);
      p.gear[kind[0]] = false; // the gear itself becomes the heirloom
      passOn(sim, h, p);
    }
  }
}

/** Who should carry an heirloom next: blood first, then the beloved, then the most renowned. */
function heirFor(sim, dead) {
  const alive = sim.world.colonists().filter((o) => !o.dead && o.id !== dead.id && !o.heirloom);
  const kin = (o) => {
    if ((o.parents ?? []).includes(dead.id)) return 4;
    const ps = (o.parents ?? []).map((id) => personOf(sim, id)).filter(Boolean);
    if (ps.some((x) => x.parents.includes(dead.id))) return 3; // grandchild
    if (dead.partner === o.id) return 2;
    if (o.last === dead.last) return 1;
    return 0;
  };
  const adults = alive.filter((o) => !o.child);
  const pool = adults.length ? adults : alive;
  pool.sort((a, b) => kin(b) - kin(a) || (personOf(sim, b.id)?.renown ?? 0) - (personOf(sim, a.id)?.renown ?? 0) || (b.opinions?.[dead.id] ?? 0) - (a.opinions?.[dead.id] ?? 0));
  return pool[0] ?? null;
}

function passOn(sim, h, from) {
  const heir = heirFor(sim, from);
  h.holder = heir?.id ?? null;
  h.history.push({ tick: sim.tick, to: heir ? heir.name : null });
  if (heir) {
    heir.heirloom = { id: h.id, name: h.name, gear: h.gear };
    addThought(sim, heir, 'heirloom');
    const blood = (heir.parents ?? []).includes(from.id);
    const how = blood ? 'handed down from their parent' : `left to them by ${from.first}`;
    const first = h.history.length === 1 ? ` It is now an heirloom of ${sim.colonyName}.` : '';
    sim.log(`${heir.first} now carries ${h.name}, ${how}.${first}`, 'info', heir.id);
  } else sim.log(`${h.name} is laid in the stores, waiting for a worthy hand.`, 'info');
}

/** Bonuses an heirloom gives to its carrier. */
export function heirloomBonus(p, kind) {
  const g = p?.heirloom?.gear;
  if (!g) return 1;
  if (kind === 'damage') return g === 'weapon' || g === 'bow' ? 1.15 : 1;
  if (kind === 'work') return g === 'tool' ? 1.15 : 1;
  if (kind === 'warmth') return g === 'coat' ? 10 : g === 'clothes' ? 3 : 0;
  return 1;
}

// ------------------------------------------------------------------ daughter villages

/** Some of the colony leave to found a village of their own. Returns the faction, or an error string. */
export function startExodus(sim, forced = false) {
  const { world, rng } = sim;
  const cols = world.colonists(false).filter((p) => !p.mental && !p.downed && !p.carriedBy);
  if (cols.length < 10) return 'Too few settlers to spare a band of pioneers.';
  const leader = sim.society?.leader;
  // the founder: an able adult who is restless, or simply bold
  const adults = cols.filter((p) => !p.child && p.id !== leader);
  if (!adults.length) return 'No one is ready to lead them.';
  const score = (p) => (100 - p.mood) + (personOf(sim, p.id)?.renown ?? 0) * 0.5 + rng.next() * 20;
  const founder = adults.sort((a, b) => score(b) - score(a))[0];
  const band = new Set([founder]);
  const kinOf = (p) => cols.filter((o) => o.id === p.partner || (o.parents ?? []).includes(p.id) || (p.parents ?? []).includes(o.id));
  for (const k of kinOf(founder)) band.add(k);
  const cap = Math.max(3, Math.min(8, Math.floor(cols.length * 0.3)));
  const unhappy = adults.filter((p) => !band.has(p)).sort((a, b) => a.mood - b.mood);
  for (const p of unhappy) {
    if (band.size >= cap) break;
    if (p.mood < 55 || forced) {
      band.add(p);
      for (const k of kinOf(p)) if (band.size < cap + 2) band.add(k);
    }
  }
  if (band.size < 3) return 'Too few are willing to leave.';
  const members = [...band];
  const happy = members.reduce((s, p) => s + p.mood, 0) / members.length;
  const n = ++sim.legacy.daughters;
  const name = rng.pick([`New ${sim.colonyName}`, `${founder.last}'s Rest`, `${founder.last}stead`, `Little ${sim.colonyName}`, `${founder.first}'s Hope`]);
  const attitude = Math.round(Math.max(-10, Math.min(70, (happy - 30) * 1.2 + (forced ? 0 : 10))));
  const f = {
    id: 'd' + n, name, kind: 'settlement', daughter: true, attitude, base: Math.max(20, attitude), leader: founder.name,
    color: '#8fd49a', allied: false, captives: [], lastEvent: sim.tick, peaceUntil: sim.tick + 20 * TICKS_PER_DAY, founded: sim.tick, pop: members.length,
  };
  sim.factions.list.push(f);
  for (const p of members) {
    const r = register(sim, p);
    r.left = { tick: sim.tick, to: name };
    if (p.heirloom) {
      const h = sim.legacy.heirlooms.find((x) => x.id === p.heirloom.id);
      if (h) {
        h.holder = null;
        h.away = name;
      }
    }
    p.faction = 'emigrant';
    p.emigrantTo = name;
    if (p.job) sim.endJob(p, 'interrupted');
    p.mental = null;
  }
  // those left behind miss their kin
  for (const o of world.colonists()) {
    if (members.some((m) => m.id === o.partner || (m.parents ?? []).includes(o.id) || (o.parents ?? []).includes(m.id))) addThought(sim, o, 'kinLeft');
    if (o.partner && members.some((m) => m.id === o.partner)) o.partner = null;
  }
  if (sim.society?.leader && members.some((m) => m.id === sim.society.leader)) sim.society.leader = null;
  sim.stats.exoduses = (sim.stats.exoduses ?? 0) + 1;
  sim.log(`${founder.name} and ${members.length - 1} others set out to found a village of their own: ${name}. They part as ${attitude >= 30 ? 'friends' : attitude >= 0 ? 'uneasy kin' : 'bitter rivals'}.`, 'divine', founder.id);
  return f;
}

function maybeExodus(sim) {
  const c = sim.colony;
  if ((c.pop ?? 0) < 24 || sim.legacy.daughters >= 3) return;
  if (!sim.world.buildingsOf('market').some((b) => b.built)) return;
  if (sim.raids.some((r) => !r.over) || sim.season === 3) return;
  const crowded = (c.beds ?? 0) < c.pop;
  if (sim.rng.chance((crowded ? 0.06 : 0.025) + ((c.pop ?? 0) >= 32 ? 0.05 : 0))) startExodus(sim);
}

// ------------------------------------------------------------------ the history book

function snapshot(sim) {
  return {
    year: sim.year, pop: sim.world.colonists().length, births: sim.stats.births, deaths: sim.stats.deaths, raids: sim.stats.raids ?? 0,
    catastrophes: sim.stats.catastrophes ?? 0, legends: sim.stats.legends ?? 0, relics: sim.artifacts.length, techs: sim.tech.known.length,
    grace: sim.director.grace, wrath: sim.director.wrath, era: eraOf(sim), silver: sim.stats.silverEarned ?? 0, exoduses: sim.stats.exoduses ?? 0,
    boats: sim.seas?.built ?? 0, lost: sim.seas?.lost ?? 0, catch: sim.seas?.catch ?? 0, events: [],
  };
}

/** Write the story of a year from the difference between its first and last day. */
export function summarizeYear(sim, start, end = snapshot(sim)) {
  const d = (k) => (end[k] ?? 0) - (start[k] ?? 0);
  const name = sim.colonyName;
  const lines = [];
  const births = d('births'), deaths = d('deaths');
  const popTxt = end.pop > start.pop ? `grew from ${start.pop} to ${end.pop} souls` : end.pop < start.pop ? `shrank from ${start.pop} to ${end.pop} souls` : `held steady at ${end.pop} souls`;
  lines.push(`In the ${ORDINAL[start.year] ?? start.year + 'th'} Year, ${name} ${popTxt}${births ? `; ${births} ${births === 1 ? 'child was' : 'children were'} born` : ''}${deaths ? ` and ${deaths} ${deaths === 1 ? 'was' : 'were'} laid to rest` : ''}.`);
  if (d('raids') > 0) lines.push(`Raiders came ${d('raids') === 1 ? 'once' : `${d('raids')} times`}.`);
  if (d('catastrophes') > 0) lines.push(`The land itself turned on them ${d('catastrophes') === 1 ? 'once' : `${d('catastrophes')} times`}.`);
  if (d('legends') > 0) lines.push(`A beast of legend fell to their spears.`);
  if (d('relics') > 0) lines.push(`${d('relics') === 1 ? 'A relic' : `${d('relics')} relics`} of the old world came home from the ruins.`);
  if (d('techs') > 0) lines.push(`They learned ${d('techs')} new ${d('techs') === 1 ? 'art' : 'arts'}${end.era > start.era ? ` and entered the ${ERAS[end.era]}` : ''}.`);
  if (d('silver') > 0) lines.push(`Their market earned ${d('silver')} silver.`);
  if (d('boats') > 0) lines.push(`They built ${d('boats') === 1 ? 'a boat' : `${d('boats')} boats`}${d('catch') > 0 ? ` and took ${d('catch')} fish from the deep` : ''}.`);
  else if (d('catch') > 0) lines.push(`Their boats took ${d('catch')} fish from the deep.`);
  if (d('lost') > 0) lines.push(`The sea took ${d('lost') === 1 ? 'a boat' : `${d('lost')} boats`}.`);
  if (d('exoduses') > 0) lines.push(`Some of them left to found a village of their own.`);
  const g = d('grace'), w = d('wrath');
  if (g + w > 0) lines.push(g > w * 2 ? 'The Director was kind to them.' : w > g * 2 ? 'The Director\'s wrath fell hard upon them.' : 'The Director both blessed and punished them.');
  else lines.push('The Director watched in silence.');
  const gh = greatHouse(sim);
  if (gh) lines.push(`The House of ${gh.name} stood foremost among the families.`);
  return { year: start.year, text: lines.join(' '), events: [...(start.events ?? [])], pop: end.pop, births, deaths };
}

/** The whole history as plain text, for export. */
export function historyText(sim) {
  const L = sim.legacy;
  const out = [`THE CHRONICLE OF ${sim.colonyName.toUpperCase()}`, `As kept until ${sim.dateString()}.`, ''];
  for (const y of L.years) {
    out.push(`— Year ${y.year} —`, y.text);
    // a Great Library keeps a fuller record
    for (const e of y.events.slice(0, sim.world.buildingsOf('library').length ? 16 : 8)) out.push(`  · ${e}`);
    out.push('');
  }
  if (L.current) {
    const cur = summarizeYear(sim, L.current);
    out.push(`— Year ${cur.year} (so far) —`, cur.text, '');
  }
  out.push('THE GREAT HOUSES');
  for (const h of houses(sim).slice(0, 8)) out.push(`  House ${h.name}: ${h.members} members over ${h.gens} generation${h.gens === 1 ? '' : 's'}, renown ${h.renown}${h.living ? `, ${h.living} living` : ', none living'}.`);
  const wonders = ['greattemple', 'library', 'granary', 'grandhall', 'beacon'].filter((w) => sim.world.buildingsOf(w).length);
  if (wonders.length) {
    out.push('', 'WONDERS OF THE AGE');
    for (const w of wonders) out.push(`  The ${BUILDINGS[w].name}.`);
  }
  const C = sim.council;
  if (C?.decisions.length) {
    out.push('', 'THE COUNCIL OF HOUSES');
    for (const d of C.decisions.slice(-12)) out.push(`  ${sim.dateString(d.tick).replace(/ ·.*$/, '')}: House ${d.house} proposed ${d.text}. ${d.passed ? 'Carried' : 'Rejected'}, ${d.tally}.`);
    for (const f of C.feuds) out.push(`  House ${f.a} and House ${f.b} are at feud.`);
  }
  const R = sim.rival;
  if (R) {
    out.push('', 'THE OTHER GOD');
    out.push(`  ${R.name[0].toUpperCase() + R.name.slice(1)}, a ${R.temper} god, came in ${sim.dateString(R.arrived).replace(/ ·.*$/, '')}. It acted ${R.acts} time${R.acts === 1 ? '' : 's'}; the Director answered ${R.answered}. At its height ${R.peak} followed it.`);
    if (R.departed) out.push(`  Starved of worship, it left in ${sim.dateString(R.departed).replace(/ ·.*$/, '')}.`);
  }
  const myths = (sim.lore?.myths ?? []).filter((m) => m.tellings > 0);
  if (myths.length) {
    out.push('', 'TALES OF THE DIRECTOR');
    for (const m of myths) out.push(`  “${m.title}” — ${m.text} Told ${m.tellings} time${m.tellings === 1 ? '' : 's'}; ${m.believers} believe it.${m.holy && m.kind === 'miracle' ? ` Kept as ${m.holy}.` : ''}`);
  }
  if (L.heirlooms.length) {
    out.push('', 'HEIRLOOMS');
    for (const h of L.heirlooms) {
      const holder = h.holder ? sim.world.getPawn(h.holder)?.name : null;
      out.push(`  ${h.name}, made by ${h.makerName}: ${holder ? `carried by ${holder}` : h.away ? `taken to ${h.away}` : 'in the stores'}.`);
    }
  }
  const dead = Object.values(L.people).filter((r) => r.died != null);
  if (dead.length) {
    out.push('', 'IN MEMORIAM');
    for (const r of dead) out.push(`  ${r.first} ${r.last}${r.age != null ? `, aged ${r.age}` : ''} — ${r.cause}, ${sim.dateString(r.died).replace(/ ·.*$/, '')}.${r.deeds.length ? ' ' + r.deeds.map((x) => x.text).join('; ') + '.' : ''}`);
  }
  return out.join('\n');
}

// ------------------------------------------------------------------ daily round

export function dailyLegacy(sim) {
  const L = sim.legacy;
  if (!L.current) L.current = snapshot(sim);
  for (const p of sim.world.colonists()) register(sim, p);
  // long lives are remembered
  for (const p of sim.world.colonists()) {
    if (!p.child && Math.floor(p.age) >= 60 && !personOf(sim, p.id).elder) {
      personOf(sim, p.id).elder = true;
      addDeed(sim, p, 'Lived to see sixty winters', 3);
    }
  }
  // an heirloom waiting in the stores finds a hand
  for (const h of L.heirlooms) {
    if (h.holder || h.away) continue;
    const heir = sim.world.colonists(false).filter((o) => !o.child && !o.heirloom).sort((a, b) => (personOf(sim, b.id)?.renown ?? 0) - (personOf(sim, a.id)?.renown ?? 0))[0];
    if (heir) {
      h.holder = heir.id;
      h.history.push({ tick: sim.tick, to: heir.name });
      heir.heirloom = { id: h.id, name: h.name, gear: h.gear };
      addThought(sim, heir, 'heirloom');
      sim.log(`${heir.first} takes up ${h.name} from the stores.`, 'info', heir.id);
    }
  }
  // the year turns
  if (sim.day > 0 && sim.day % DAYS_PER_YEAR === 0 && L.current.year !== sim.year) {
    L.years.push(summarizeYear(sim, L.current));
    L.current = snapshot(sim);
  }
  maybeExodus(sim);
}

export { TICKS_PER_DAY };
