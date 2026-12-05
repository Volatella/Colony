// Mods: JSON packs that add to, or change, the game's definitions — items, crops, buildings,
// creatures, lands, traits, technologies and scenarios. A game remembers the mods it began with
// (they travel inside its save), and applying an empty list restores the pristine tables, so an
// unmodded game is exactly the game without this file.
import { ITEMS, CROPS, BUILDINGS, SPECIES, BIOMES, TRAITS, FOOD_ITEMS, RAW_FOOD, MODDED } from './defs.js';
import { TECHS, TECH_BY_ID } from './tech.js';
import { SCENARIOS } from './director.js';
import { CROP_IDS } from './world.js';
import { POWER_BY_ID } from './powers.js';
import { STORYTELLERS } from './storyteller.js';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const PRISTINE = {
  items: clone(ITEMS), crops: clone(CROPS), buildings: clone(BUILDINGS), species: clone(SPECIES),
  biomes: clone(BIOMES), traits: clone(TRAITS), techs: clone(TECHS), scenarios: clone(SCENARIOS),
  cropIds: CROP_IDS.length, food: FOOD_ITEMS.length, raw: RAW_FOOD.length,
};
/** Built-in ids that mods may change but not delete, and that a mod scenario may not take. */
export const BASE_SCENARIOS = Object.keys(PRISTINE.scenarios);
export const BASE_BIOMES = Object.keys(PRISTINE.biomes);

export { MODDED };

let dirty = false;

function restoreTable(table, snap) {
  for (const k of Object.keys(table)) if (!(k in snap)) delete table[k];
  for (const [k, v] of Object.entries(snap)) table[k] = clone(v);
}

/** Put every definition back as the game ships it. */
export function resetDefs() {
  if (!dirty) return;
  restoreTable(ITEMS, PRISTINE.items);
  restoreTable(CROPS, PRISTINE.crops);
  restoreTable(BUILDINGS, PRISTINE.buildings);
  restoreTable(SPECIES, PRISTINE.species);
  restoreTable(BIOMES, PRISTINE.biomes);
  restoreTable(TRAITS, PRISTINE.traits);
  restoreTable(SCENARIOS, PRISTINE.scenarios);
  TECHS.length = 0;
  TECHS.push(...clone(PRISTINE.techs));
  for (const k of Object.keys(TECH_BY_ID)) delete TECH_BY_ID[k];
  for (const t of TECHS) TECH_BY_ID[t.id] = t;
  CROP_IDS.length = PRISTINE.cropIds;
  FOOD_ITEMS.length = PRISTINE.food;
  RAW_FOOD.length = PRISTINE.raw;
  MODDED.buildings.length = 0;
  MODDED.crops.length = 0;
  MODDED.fauna.length = 0;
  MODDED.active.length = 0;
  dirty = false;
}

// ------------------------------------------------------------------ schema

const num = (min, max) => ({ t: 'number', min, max });
const STR = { t: 'string' };
const BOOL = { t: 'boolean' };
const COLOR = { t: 'color' };
const COST = { t: 'cost' };
const oneOf = (values) => ({ t: 'enum', values });
const obj = (fields, required = []) => ({ t: 'object', fields, required });

const PLAN_BUILDING = obj({ pop: num(1, 60), max: num(1, 10), priority: num(0, 9) });
const PLAN_CROP = obj({ pop: num(1, 60), tiles: num(4, 120) });

export const GOAL_KINDS = {
  pop: { label: 'Settlers', hint: 'living settlers', max: 60 },
  era: { label: 'Era', hint: '0 Stone, 1 Bronze, 2 Iron', max: 2 },
  faith: { label: 'Average faith', hint: '0–100', max: 100 },
  years: { label: 'Years survived', hint: 'with someone alive', max: 50 },
  building: { label: 'Buildings', hint: 'finished buildings of one kind', max: 20 },
  techs: { label: 'Technologies', hint: 'known technologies', max: 40 },
  item: { label: 'Stored goods', hint: 'of one kind', max: 5000 },
};
const GOAL = obj({ kind: oneOf(Object.keys(GOAL_KINDS)), target: num(0, 5000), building: STR, item: STR }, ['kind', 'target']);

const SCHEMA = {
  items: {
    required: ['name'],
    fields: {
      name: STR, color: COLOR, food: num(0.05, 2), raw: BOOL, perish: BOOL, keeps: BOOL, medicine: BOOL, compact: BOOL,
      gear: oneOf(['tool', 'weapon', 'bow', 'coat', 'clothes']),
    },
  },
  techs: {
    required: ['name', 'era', 'cost'],
    fields: { name: STR, icon: STR, desc: STR, era: num(0, 2), cost: num(10, 2000), req: { t: 'tech' } },
  },
  crops: {
    required: ['name', 'days', 'yield', 'item'],
    fields: {
      name: STR, days: num(1, 40), yield: num(1, 20), item: { t: 'item' }, color: { t: 'rgb' }, hardy: BOOL, dry: BOOL,
      tech: { t: 'tech' }, plan: PLAN_CROP,
    },
  },
  buildings: {
    required: ['name', 'w', 'h', 'cost', 'work'],
    fields: {
      name: STR, desc: STR, w: num(1, 6), h: num(1, 6), cost: COST, work: num(10, 20000), beds: num(0, 8), shelter: BOOL,
      storage: num(0, 2000), preserve: BOOL, cook: num(0, 4), warmth: num(0, 12), light: num(0, 10), worship: BOOL,
      worshipMult: num(0.1, 4), joy: BOOL, research: BOOL, craft: BOOL, smith: BOOL, bake: BOOL, well: BOOL, medical: BOOL,
      cover: BOOL, tower: BOOL, flammable: BOOL, color: COLOR, roof: COLOR, tech: { t: 'tech' }, era: num(0, 2), plan: PLAN_BUILDING,
    },
  },
  species: {
    required: ['name', 'hp', 'speed', 'damage'],
    fields: {
      name: STR, desc: STR, hp: num(1, 2000), speed: num(0.2, 3), damage: num(0, 100), meat: num(0, 200), hides: num(0, 40),
      color: COLOR, timid: BOOL, retaliates: BOOL, predator: BOOL, small: BOOL,
      wild: obj({ capacity: num(1, 40), herd: { t: 'range', min: 1, max: 8 } }, ['capacity']),
    },
  },
  traits: {
    required: ['name', 'desc'],
    fields: {
      name: STR, desc: STR, work: num(0.3, 2), social: num(0, 3), hunger: num(0.3, 3), faith: num(0, 3), mood: num(-30, 30),
      toughness: num(0.2, 3), farmBonus: num(0, 10), brave: BOOL, coward: BOOL, nightowl: BOOL,
    },
  },
  biomes: {
    required: ['name'],
    fields: {
      name: STR, icon: STR, desc: STR, land: STR, base: { t: 'biome' }, temp: { t: 'temps' }, rain: num(0, 4), elev: num(-0.2, 0.2),
      moist: num(-0.4, 0.4), trees: num(0, 3), fish: num(0, 4), squall: num(0, 3), sea: BOOL, animals: { t: 'map', of: num(0, 5) },
      drought: num(0, 5), flood: num(0, 5), tornado: num(0, 5), locusts: num(0, 5), disease: num(0, 5), start: COST,
      startTech: { t: 'list', of: { t: 'tech' } },
    },
  },
  scenarios: {
    required: ['name'],
    fields: {
      name: STR, icon: STR, desc: STR, biome: { t: 'biome' }, colonists: num(1, 12), goods: COST,
      techs: { t: 'list', of: { t: 'tech' } }, storyteller: oneOf(Object.keys(STORYTELLERS)),
      banned: { t: 'list', of: { t: 'power' } }, goals: { t: 'list', of: GOAL, max: 6 }, days: num(0, 4000), loseOnExtinct: BOOL,
    },
  },
};
const TABLE_ORDER = ['items', 'techs', 'crops', 'buildings', 'species', 'traits', 'biomes', 'scenarios'];
const TOP = ['id', 'name', 'version', 'author', 'desc', ...TABLE_ORDER];

const quote = (v) => (typeof v === 'string' ? JSON.stringify(v) : what(v));
const what = (v) => (Array.isArray(v) ? 'a list' : v === null ? 'null' : typeof v === 'object' ? 'an object' : `${typeof v} ${JSON.stringify(v)}`);

/** Check one value against a field spec; push readable problems onto errs. `ctx` knows what ids exist. */
function check(spec, v, path, errs, ctx) {
  const bad = (msg) => errs.push(`${path}: ${msg}`);
  switch (spec.t) {
    case 'number':
      if (typeof v !== 'number' || !Number.isFinite(v)) return bad(`expected a number from ${spec.min} to ${spec.max}, got ${what(v)}`);
      if (v < spec.min || v > spec.max) bad(`${v} is out of range (${spec.min} to ${spec.max})`);
      return;
    case 'string':
      if (typeof v !== 'string') return bad(`expected text, got ${what(v)}`);
      if (v.length > 400) bad('text is too long (400 characters at most)');
      return;
    case 'boolean':
      if (typeof v !== 'boolean') bad(`expected true or false, got ${what(v)}`);
      return;
    case 'color':
      if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) bad(`expected a colour like "#a07850", got ${what(v)}`);
      return;
    case 'rgb':
      if (!Array.isArray(v) || v.length !== 3 || v.some((c) => typeof c !== 'number' || c < 0 || c > 255)) bad('expected a colour as [red, green, blue], each 0–255');
      return;
    case 'temps':
      if (!Array.isArray(v) || v.length !== 4 || v.some((c) => typeof c !== 'number' || c < -40 || c > 40)) bad('expected four temperature offsets [spring, summer, autumn, winter], each −40 to 40');
      return;
    case 'range':
      if (!Array.isArray(v) || v.length !== 2 || v.some((c) => !Number.isInteger(c) || c < spec.min || c > spec.max) || v[0] > v[1]) bad(`expected [least, most], whole numbers from ${spec.min} to ${spec.max}`);
      return;
    case 'enum':
      if (!spec.values.includes(v)) bad(`expected one of ${spec.values.map((x) => `"${x}"`).join(', ')}, got ${what(v)}`);
      return;
    case 'item':
      if (!ctx.items.has(v)) bad(`unknown item ${quote(v)}`);
      return;
    case 'tech':
      if (!ctx.techs.has(v)) bad(`unknown technology ${quote(v)}`);
      return;
    case 'biome':
      if (!ctx.biomes.has(v)) bad(`unknown land ${quote(v)}`);
      return;
    case 'power':
      if (!POWER_BY_ID[v]) bad(`unknown power ${quote(v)}`);
      return;
    case 'cost':
      if (!isObj(v)) return bad(`expected goods like {"wood": 30}, got ${what(v)}`);
      for (const [k, n] of Object.entries(v)) {
        if (!ctx.items.has(k)) bad(`unknown item "${k}"`);
        else if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 5000) errs.push(`${path}.${k}: expected a whole number from 0 to 5000, got ${what(n)}`);
      }
      return;
    case 'map':
      if (!isObj(v)) return bad(`expected an object, got ${what(v)}`);
      for (const [k, x] of Object.entries(v)) check(spec.of, x, `${path}.${k}`, errs, ctx);
      return;
    case 'list':
      if (!Array.isArray(v)) return bad(`expected a list, got ${what(v)}`);
      if (spec.max && v.length > spec.max) bad(`at most ${spec.max} entries`);
      v.forEach((x, i) => check(spec.of, x, `${path}[${i}]`, errs, ctx));
      return;
    case 'object':
      if (!isObj(v)) return bad(`expected an object, got ${what(v)}`);
      checkFields(spec.fields, spec.required, v, path, errs, ctx);
      return;
  }
}

function checkFields(fields, required, v, path, errs, ctx, isNew = true) {
  for (const r of required) if (isNew && v[r] === undefined) errs.push(`${path}: missing "${r}"`);
  for (const [k, x] of Object.entries(v)) {
    if (!fields[k]) {
      errs.push(`${path}.${k}: unknown field (expected ${Object.keys(fields).join(', ')})`);
      continue;
    }
    if (x === null && !isNew) continue; // null removes a field from a built-in
    check(fields[k], x, `${path}.${k}`, errs, ctx);
  }
}

/** Every goal must name what it counts. */
function checkGoals(def, path, errs, ctx, bdefs) {
  (def.goals ?? []).forEach((g, i) => {
    if (!isObj(g)) return;
    if (g.kind === 'building' && !bdefs.has(g.building)) errs.push(`${path}.goals[${i}].building: unknown building ${quote(g.building)}`);
    if (g.kind === 'item' && !ctx.items.has(g.item)) errs.push(`${path}.goals[${i}].item: unknown item ${quote(g.item)}`);
  });
}

function baseCtx() {
  return {
    items: new Set(Object.keys(PRISTINE.items)), techs: new Set(PRISTINE.techs.map((t) => t.id)),
    biomes: new Set(Object.keys(PRISTINE.biomes)), buildings: new Set(Object.keys(PRISTINE.buildings)),
    crops: new Set(Object.keys(PRISTINE.crops)), species: new Set(Object.keys(PRISTINE.species)),
    traits: new Set(Object.keys(PRISTINE.traits)), scenarios: new Set(),
  };
}

/**
 * Check a mod and list every problem, each with the path to the field at fault.
 * `ctx` carries the ids earlier mods in the same list have added.
 */
export function validateMod(mod, ctx = baseCtx()) {
  const errs = [];
  if (!isObj(mod)) return ['A mod is a JSON object, like {"id": "my-mod", "name": "My mod", "items": {…}}.'];
  if (typeof mod.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(mod.id)) errs.push('id: expected a short lowercase name like "hard-winters" (letters, digits, - and _)');
  if (typeof mod.name !== 'string' || !mod.name.trim()) errs.push('name: every mod needs a name');
  for (const k of Object.keys(mod)) if (!TOP.includes(k)) errs.push(`${k}: unknown section (expected ${TOP.join(', ')})`);
  for (const k of ['author', 'desc']) if (mod[k] !== undefined && typeof mod[k] !== 'string') errs.push(`${k}: expected text`);
  if (mod.version !== undefined && typeof mod.version !== 'number' && typeof mod.version !== 'string') errs.push('version: expected a number or text');
  for (const table of TABLE_ORDER) {
    const entries = mod[table];
    if (entries === undefined) continue;
    if (!isObj(entries)) {
      errs.push(`${table}: expected an object of definitions keyed by id`);
      continue;
    }
    const existing = new Set(ctx[table]);
    // ids are known before their fields are checked, so a mod may refer to its own additions
    for (const id of Object.keys(entries)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(id)) errs.push(`${table}.${id}: ids are letters, digits and _ (up to 32)`);
      if (table === 'scenarios' && BASE_SCENARIOS.includes(id)) errs.push(`scenarios.${id}: that is a built-in scenario; choose another id`);
      ctx[table].add(id);
    }
    for (const [id, def] of Object.entries(entries)) {
      const path = `${table}.${id}`;
      if (!isObj(def)) {
        errs.push(`${path}: expected an object, got ${what(def)}`);
        continue;
      }
      const isNew = !existing.has(id) || table === 'scenarios';
      if (table === 'biomes' && isNew && !def.base && def.temp === undefined) errs.push(`${path}: a new land needs "base" (the land it starts from) or its own "temp"`);
      checkFields(SCHEMA[table].fields, SCHEMA[table].required, def, path, errs, ctx, isNew);
      if (table === 'scenarios') checkGoals(def, path, errs, ctx, ctx.buildings);
      if (table === 'buildings' && def.plan && (def.w ?? 1) * (def.h ?? 1) > 25) errs.push(`${path}: a planned building may cover at most 25 tiles`);
    }
  }
  if (mod.crops && CROP_IDS.length + Object.keys(mod.crops).filter((k) => !(k in PRISTINE.crops)).length > 250) errs.push('crops: too many crops');
  return errs;
}

/** Check a scenario made in the editor (or loaded from a file). */
export function validateScenario(def) {
  const ctx = baseCtx();
  for (const t of TECHS) ctx.techs.add(t.id);
  for (const b of Object.keys(BIOMES)) ctx.biomes.add(b);
  for (const k of Object.keys(BUILDINGS)) ctx.buildings.add(k);
  for (const k of Object.keys(ITEMS)) ctx.items.add(k);
  const errs = [];
  if (!isObj(def)) return ['A scenario is a JSON object with a name and goals.'];
  const { id, ...rest } = def;
  checkFields(SCHEMA.scenarios.fields, SCHEMA.scenarios.required, rest, 'scenario', errs, ctx, true);
  checkGoals(rest, 'scenario', errs, ctx, ctx.buildings);
  return errs;
}

// ------------------------------------------------------------------ applying

function merge(target, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete target[k];
    else if (isObj(v) && isObj(target[k])) merge(target[k], v);
    else target[k] = clone(v);
  }
  return target;
}

/** A scenario def in the shape the director reads. */
export function normalizeScenario(def) {
  return {
    name: def.name, icon: def.icon || '✧', desc: def.desc || 'A scenario of your own making.', custom: true,
    biome: def.biome, colonists: def.colonists, goods: def.goods ?? {}, techs: def.techs ?? [], storyteller: def.storyteller,
    banned: def.banned ?? [], goals: def.goals ?? [], days: def.days || 0, loseOnExtinct: def.loseOnExtinct !== false,
  };
}

/**
 * Make the given mods the active ones: definitions are reset to the pristine game and each mod is
 * laid over them in order. Returns the problems with any mod that was skipped.
 */
export function applyMods(mods = []) {
  resetDefs();
  const problems = [];
  if (!mods?.length) return problems;
  dirty = true;
  const ctx = baseCtx();
  for (const mod of mods) {
    const errs = validateMod(mod, ctx);
    if (errs.length) {
      problems.push({ id: mod?.id ?? '?', name: mod?.name ?? 'Unnamed mod', errors: errs });
      continue;
    }
    MODDED.active.push(mod.id);
    for (const [id, def] of Object.entries(mod.items ?? {})) {
      const fresh = !ITEMS[id];
      ITEMS[id] = merge(ITEMS[id] ?? {}, def);
      // food a mod adds is eaten raw or cooked into meals, like berries
      if (fresh && ITEMS[id].food) {
        ITEMS[id].raw = true;
        ITEMS[id].perish ??= true;
        FOOD_ITEMS.push(id);
        RAW_FOOD.push(id);
      }
      ITEMS[id].color ??= '#b0a080';
    }
    for (const [id, def] of Object.entries(mod.techs ?? {})) {
      if (TECH_BY_ID[id]) merge(TECH_BY_ID[id], def);
      else {
        const t = { id, icon: '✧', desc: '', ...clone(def) };
        TECHS.push(t);
        TECH_BY_ID[id] = t;
      }
    }
    for (const [id, def] of Object.entries(mod.crops ?? {})) {
      const fresh = !CROPS[id];
      CROPS[id] = merge(CROPS[id] ?? { color: [160, 160, 100] }, def);
      if (fresh) CROP_IDS.push(id);
      if (CROPS[id].plan && !MODDED.crops.includes(id)) MODDED.crops.push(id);
    }
    for (const [id, def] of Object.entries(mod.buildings ?? {})) {
      const fresh = !BUILDINGS[id];
      BUILDINGS[id] = merge(BUILDINGS[id] ?? { flammable: true, color: '#8a7050', desc: '' }, def);
      if (fresh && BUILDINGS[id].plan && !MODDED.buildings.includes(id)) MODDED.buildings.push(id);
    }
    for (const [id, def] of Object.entries(mod.species ?? {})) {
      const fresh = !SPECIES[id];
      SPECIES[id] = merge(SPECIES[id] ?? { meat: 5, color: '#8a7a60' }, def);
      if (fresh && SPECIES[id].wild && !MODDED.fauna.includes(id)) MODDED.fauna.push(id);
    }
    for (const [id, def] of Object.entries(mod.traits ?? {})) TRAITS[id] = merge(TRAITS[id] ?? {}, def);
    for (const [id, def] of Object.entries(mod.biomes ?? {})) {
      if (BIOMES[id]) merge(BIOMES[id], def);
      else {
        const { base, ...rest } = def;
        const b = merge(clone(BIOMES[base ?? 'temperate']), rest);
        b.icon ??= '✧';
        BIOMES[id] = b;
      }
    }
    for (const [id, def] of Object.entries(mod.scenarios ?? {})) SCENARIOS[id] = normalizeScenario(def);
  }
  return problems;
}

/** Register a scenario made in the editor under `id`. Returns its problems, if any. */
export function registerScenario(id, def) {
  const errs = validateScenario(def);
  if (errs.length) return errs;
  dirty = true;
  SCENARIOS[id] = normalizeScenario(def);
  return null;
}

// ------------------------------------------------------------------ identity

/** A short, stable fingerprint of any JSON value (FNV-1a over its canonical text). */
export function hashOf(value) {
  const s = canonical(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** Which mods, exactly: [[id, hash], …]. Two games with the same signature play by the same rules. */
export function modSignature(mods = []) {
  return (mods ?? []).map((m) => [m.id, hashOf(m)]);
}

export function sameMods(a = [], b = []) {
  return JSON.stringify(modSignature(a)) === JSON.stringify(modSignature(b));
}
