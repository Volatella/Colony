// The menu's modding and sharing pages: installed mods, the scenario editor, world codes and
// save files. The simulation's own rules live in sim/mods.js and sim/share.js; this is the face.
import { applyMods, registerScenario, validateMod, validateScenario, GOAL_KINDS, BASE_SCENARIOS, sameMods, hashOf } from '../sim/mods.js';
import { encodeWorld, decodeWorld } from '../sim/share.js';
import { BIOMES, ITEMS, BUILDINGS } from '../sim/defs.js';
import { SCENARIOS } from '../sim/director.js';
import { TECHS } from '../sim/tech.js';
import { POWERS } from '../sim/powers.js';
import { STORYTELLERS } from '../sim/storyteller.js';
import { getMods, setMods, getCustomScenarios, setCustomScenarios } from './storage.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const $ = (sel) => document.querySelector(sel);

export const enabledMods = () => getMods().filter((e) => e.enabled).map((e) => e.mod);

/** Put the running game's own rules back after looking at another set. */
export function restoreSimRules(sim) {
  applyMods(sim?.options.mods ?? []);
  if (sim?.options.scenarioDef) registerScenario(sim.options.scenario, sim.options.scenarioDef);
}

/** Lands and scenarios on offer with the given mods, read without disturbing the running game. */
export function choicesWith(sim, mods) {
  try {
    applyMods(mods);
    const biomes = Object.entries(BIOMES).map(([id, b]) => ({ id, name: b.name, icon: b.icon ?? '✧', desc: b.desc ?? '' }));
    const scenarios = Object.entries(SCENARIOS).map(([id, s]) => ({ id, name: s.name, icon: s.icon, desc: s.desc, biome: s.biome, mod: !BASE_SCENARIOS.includes(id) }));
    for (const def of getCustomScenarios()) {
      scenarios.push({ id: `custom:${def.id}`, name: def.name, icon: def.icon || '✧', desc: def.desc || 'A scenario of your own making.', biome: def.biome, custom: def });
    }
    const items = Object.entries(ITEMS).map(([id, d]) => ({ id, name: d.name }));
    const buildings = Object.entries(BUILDINGS).filter(([id]) => id !== 'grave').map(([id, d]) => ({ id, name: d.name }));
    const techs = TECHS.map((t) => ({ id: t.id, name: t.name, era: t.era }));
    return { biomes, scenarios, items, buildings, techs };
  } finally {
    restoreSimRules(sim);
  }
}

function download(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

function readFile(input, fn) {
  const f = input.files?.[0];
  if (!f) return;
  f.text().then(fn);
  input.value = '';
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'scenario';

function summary(mod) {
  const parts = [];
  for (const [k, label] of [['items', 'item'], ['crops', 'crop'], ['buildings', 'building'], ['techs', 'technology'], ['species', 'creature'], ['biomes', 'land'], ['traits', 'trait'], ['scenarios', 'scenario']]) {
    const n = Object.keys(mod[k] ?? {}).length;
    if (n) parts.push(`${n} ${n === 1 ? label : label === 'technology' ? 'technologies' : label + 's'}`);
  }
  return parts.join(' · ') || 'no changes';
}

// ------------------------------------------------------------------ installing mods

/** Install (or update) a mod from JSON text. Returns a list of problems, empty on success. */
export function installMod(text) {
  let mod;
  try {
    mod = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (err) {
    return [`This is not valid JSON: ${err.message}`];
  }
  const errs = validateMod(mod);
  if (errs.length) return errs;
  const list = getMods();
  const at = list.findIndex((e) => e.mod.id === mod.id);
  if (at >= 0) list[at] = { mod, enabled: list[at].enabled };
  else list.push({ mod, enabled: true });
  setMods(list);
  return [];
}

// ------------------------------------------------------------------ world codes

/** Turn a world code into new-game options using the mods installed here. Throws with a reason. */
export function optionsFromCode(code) {
  const o = decodeWorld(code);
  const installed = getMods().map((e) => e.mod);
  const mods = [];
  const notes = [];
  for (const need of o.mods) {
    const mod = installed.find((m) => m.id === need.id);
    if (!mod) throw new Error(`This world needs the mod "${need.id}", which is not installed. Install it in the Mods tab first.`);
    if (hashOf(mod) !== need.hash) notes.push(`Your copy of "${mod.name}" differs from the one this code was made with; the world may play out differently.`);
    mods.push(mod);
  }
  const { mods: _, ...rest } = o;
  return { options: { ...rest, mods }, notes };
}

// ------------------------------------------------------------------ pages

export function modsBody() {
  const list = getMods();
  const rows = list.map((e, i) => `<div class="slot mod-row">
      <label class="check" style="margin:0"><input type="checkbox" data-mod-toggle="${i}" ${e.enabled ? 'checked' : ''}></label>
      <div class="info"><b>${esc(e.mod.name)}</b> <span class="small muted">${esc(e.mod.version ?? '')}${e.mod.author ? ' · ' + esc(e.mod.author) : ''}</span>
        <div class="small muted">${esc(e.mod.desc ?? '')}</div><div class="small">${summary(e.mod)}</div></div>
      <button data-mod-export="${i}" title="Download">⇩</button><button data-mod-remove="${i}" title="Remove">✕</button></div>`).join('');
  return `<p class="small muted">Mods add or change items, crops, buildings, creatures, lands, traits, technologies and scenarios.
    Ticked mods apply to <b>new</b> worlds; a saved game always keeps the mods it began with.</p>
    ${rows || '<div class="muted small">No mods installed.</div>'}
    <h4>Examples</h4><div id="mod-examples" class="small muted">Looking for the bundled examples…</div>
    <h4>Install a mod</h4>
    <textarea id="mod-paste" rows="5" placeholder='Paste mod JSON here: {"id": "my-mod", "name": "My mod", "items": {…}}'></textarea>
    <div class="row"><div><button id="mod-install" style="width:100%">Install pasted mod</button></div>
    <div><label class="filebtn">Upload a .json file<input type="file" id="mod-file" accept=".json,application/json" hidden></label></div></div>
    <pre id="mod-errors" class="errors" hidden></pre>`;
}

export function bindMods(ui) {
  const show = (errs) => {
    const el = $('#mod-errors');
    el.hidden = !errs.length;
    el.textContent = errs.length ? `This mod has problems:\n• ${errs.join('\n• ')}` : '';
  };
  const install = (text) => {
    const errs = installMod(text);
    if (errs.length) return show(errs);
    ui.flashHint('Mod installed.');
    ui.showMenuTab('mods');
  };
  $('#mod-install')?.addEventListener('click', () => install($('#mod-paste').value));
  $('#mod-file')?.addEventListener('change', (e) => readFile(e.target, install));
  document.querySelectorAll('[data-mod-toggle]').forEach((el) => el.addEventListener('change', () => {
    const list = getMods();
    list[+el.dataset.modToggle].enabled = el.checked;
    setMods(list);
  }));
  document.querySelectorAll('[data-mod-remove]').forEach((el) => el.addEventListener('click', () => {
    const list = getMods();
    list.splice(+el.dataset.modRemove, 1);
    setMods(list);
    ui.showMenuTab('mods');
  }));
  document.querySelectorAll('[data-mod-export]').forEach((el) => el.addEventListener('click', () => {
    const { mod } = getMods()[+el.dataset.modExport];
    download(`${mod.id}.json`, JSON.stringify(mod, null, 2));
  }));
  // the examples shipped beside the game (absent when the files are opened some other way)
  fetch('mods/index.json').then((r) => (r.ok ? r.json() : Promise.reject())).then(async (files) => {
    const el = $('#mod-examples');
    if (!el) return;
    const mods = [];
    for (const f of files) {
      try {
        const r = await fetch(`mods/${f}`);
        if (r.ok) mods.push(await r.json());
      } catch { /* skip */ }
    }
    const have = new Set(getMods().map((e) => e.mod.id));
    el.innerHTML = mods.map((m, i) => `<div class="slot"><div class="info"><b>${esc(m.name)}</b><div class="small muted">${esc(m.desc ?? '')}</div></div>
      <button data-example="${i}">${have.has(m.id) ? 'Reinstall' : 'Install'}</button></div>`).join('') || 'None found.';
    el.querySelectorAll('[data-example]').forEach((b) => b.addEventListener('click', () => install(mods[+b.dataset.example])));
  }).catch(() => {
    const el = $('#mod-examples');
    if (el) el.textContent = 'The bundled examples could not be loaded here.';
  });
}

// ------------------------------------------------------------------ scenario editor

export function scenariosBody(ui) {
  if (ui.editing) return editorBody(ui, ui.editing);
  const list = getCustomScenarios();
  const rows = list.map((d, i) => `<div class="slot"><div class="info"><b>${esc(d.icon || '✧')} ${esc(d.name)}</b>
      <div class="small muted">${esc(d.desc ?? '')}</div>
      <div class="small">${(d.goals ?? []).map((g) => esc(goalText(g))).join(' · ') || 'No goals: free play'}${d.days ? ` · within ${d.days} days` : ''}</div></div>
      <button data-sc-play="${i}">Play</button><button data-sc-edit="${i}">Edit</button><button data-sc-export="${i}" title="Download">⇩</button><button data-sc-delete="${i}" title="Delete">✕</button></div>`).join('');
  return `<p class="small muted">Make your own scenarios: where the settlers begin, with what, and what counts as victory.</p>
    ${rows || '<div class="muted small">No scenarios of your own yet.</div>'}
    <button id="sc-new" class="go">New scenario</button>
    <div class="row" style="margin-top:8px"><div><label class="filebtn">Import a scenario file<input type="file" id="sc-file" accept=".json,application/json" hidden></label></div></div>
    <pre id="sc-errors" class="errors" hidden></pre>`;
}

function goalText(g) {
  const k = GOAL_KINDS[g.kind];
  if (!k) return '?';
  if (g.kind === 'building') return `${g.target} × ${BUILDINGS[g.building]?.name ?? g.building}`;
  if (g.kind === 'item') return `${g.target} ${ITEMS[g.item]?.name ?? g.item}`;
  if (g.kind === 'era') return `Reach the ${['Stone', 'Bronze', 'Iron'][g.target] ?? '?'} Age`;
  return `${k.label} ${g.target}`;
}

const BLANK = { name: '', icon: '✧', desc: '', goods: {}, techs: [], storyteller: '', banned: [], goals: [{ kind: 'pop', target: 15 }], days: 0, loseOnExtinct: true };

function editorBody(ui, def) {
  const ch = choicesWith(ui.sim, enabledMods());
  const goods = Object.entries(def.goods ?? {}).map(([k, n]) => `${k} ${n}`).join(', ');
  const goals = [...(def.goals ?? []), {}, {}, {}, {}].slice(0, 4);
  const opt = (list, cur, blank) => (blank ? `<option value="">${blank}</option>` : '') + list.map((x) => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  const goalRow = (g, i) => `<div class="row goal-row">
      <div><select id="g-kind-${i}"><option value="">—</option>${Object.entries(GOAL_KINDS).map(([k, v]) => `<option value="${k}" ${g.kind === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
      <div><input id="g-target-${i}" type="number" min="0" value="${g.target ?? ''}" placeholder="target"></div>
      <div><select id="g-what-${i}"><option value="">(for buildings / goods)</option>
        <optgroup label="Buildings">${ch.buildings.map((b) => `<option value="b:${b.id}" ${g.building === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup>
        <optgroup label="Goods">${ch.items.map((b) => `<option value="i:${b.id}" ${g.item === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup></select></div></div>`;
  return `<h3 style="margin:6px 0">${def.id ? 'Edit scenario' : 'New scenario'}</h3>
    <div class="row"><div style="flex:0 0 60px"><label>Icon</label><input id="sc-icon" maxlength="2" value="${esc(def.icon)}"></div>
    <div><label>Name</label><input id="sc-name" value="${esc(def.name)}" placeholder="The Long Road"></div></div>
    <label>Description</label><input id="sc-desc" value="${esc(def.desc)}" placeholder="What the player is told before they begin">
    <div class="row"><div><label>Land</label><select id="sc-biome">${opt(ch.biomes, def.biome, '(player chooses)')}</select></div>
    <div><label>Settlers</label><input id="sc-cols" type="number" min="1" max="12" value="${def.colonists ?? ''}"></div>
    <div><label>Storyteller</label><select id="sc-story">${opt(Object.entries(STORYTELLERS).map(([id, s]) => ({ id, name: s.name })), def.storyteller, '(player chooses)')}</select></div></div>
    <label>Extra goods at the start <span class="small muted">— e.g. <code>wood 100, iron 20, meal 40</code></span></label>
    <input id="sc-goods" value="${esc(goods)}">
    <label>Known from the start</label>
    <div class="checks">${ch.techs.map((t) => `<label class="check"><input type="checkbox" data-tech="${t.id}" ${def.techs?.includes(t.id) ? 'checked' : ''}> ${esc(t.name)}</label>`).join('')}</div>
    <label>Forbidden powers</label>
    <div class="checks">${POWERS.map((p) => `<label class="check"><input type="checkbox" data-ban="${p.id}" ${def.banned?.includes(p.id) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</div>
    <label>Goals <span class="small muted">— victory when every goal is met at once</span></label>
    ${goals.map(goalRow).join('')}
    <div class="row"><div><label>Deadline (days, 0 = none)</label><input id="sc-days" type="number" min="0" value="${def.days ?? 0}"></div>
    <div><label class="check" style="margin-top:30px"><input type="checkbox" id="sc-lose" ${def.loseOnExtinct !== false ? 'checked' : ''}> Lost if everyone dies</label></div></div>
    <pre id="sc-errors" class="errors" hidden></pre>
    <div class="row"><div><button id="sc-save" class="go">Save scenario</button></div><div><button id="sc-cancel" class="go" style="background:none">Cancel</button></div></div>`;
}

/** Read the editor form back into a scenario def; problems with the goods list are reported. */
function readEditor(errs) {
  const num = (id) => (($(id).value ?? '') === '' ? undefined : +$(id).value);
  const goods = {};
  for (const part of $('#sc-goods').value.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^([a-zA-Z_]+)\s*[:=x×]?\s*(\d+)$/) ?? part.match(/^(\d+)\s*([a-zA-Z_]+)$/)?.slice(0, 3).reverse();
    if (!m) errs.push(`goods: could not read "${part}" (write it like "wood 100")`);
    else {
      const [k, n] = /^\d+$/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
      goods[k.toLowerCase()] = +n;
    }
  }
  const goals = [];
  for (let i = 0; i < 4; i++) {
    const kind = $(`#g-kind-${i}`).value;
    if (!kind) continue;
    const g = { kind, target: +$(`#g-target-${i}`).value || 0 };
    const w = $(`#g-what-${i}`).value;
    if (kind === 'building') g.building = w.startsWith('b:') ? w.slice(2) : '';
    if (kind === 'item') g.item = w.startsWith('i:') ? w.slice(2) : '';
    goals.push(g);
  }
  const def = {
    name: $('#sc-name').value.trim(), icon: $('#sc-icon').value.trim() || '✧', desc: $('#sc-desc').value.trim(),
    goods, techs: [...document.querySelectorAll('[data-tech]:checked')].map((e) => e.dataset.tech),
    banned: [...document.querySelectorAll('[data-ban]:checked')].map((e) => e.dataset.ban),
    goals, days: num('#sc-days') ?? 0, loseOnExtinct: $('#sc-lose').checked,
  };
  if ($('#sc-biome').value) def.biome = $('#sc-biome').value;
  if ($('#sc-story').value) def.storyteller = $('#sc-story').value;
  if (num('#sc-cols') !== undefined) def.colonists = num('#sc-cols');
  if (!def.name) errs.push('name: give the scenario a name');
  return def;
}

/** Validate a scenario def against the mods it will be played with. */
function checkScenario(ui, def) {
  try {
    applyMods(enabledMods());
    return validateScenario(def);
  } finally {
    restoreSimRules(ui.sim);
  }
}

function storeScenario(def) {
  const list = getCustomScenarios();
  def.id ??= slug(def.name) + '-' + Date.now().toString(36).slice(-4);
  const at = list.findIndex((d) => d.id === def.id);
  if (at >= 0) list[at] = def;
  else list.push(def);
  setCustomScenarios(list);
}

export function bindScenarios(ui) {
  const show = (errs) => {
    const el = $('#sc-errors');
    el.hidden = !errs.length;
    el.textContent = errs.length ? `• ${errs.join('\n• ')}` : '';
  };
  $('#sc-new')?.addEventListener('click', () => {
    ui.editing = JSON.parse(JSON.stringify(BLANK));
    ui.showMenuTab('scenarios');
  });
  $('#sc-cancel')?.addEventListener('click', () => {
    ui.editing = null;
    ui.showMenuTab('scenarios');
  });
  $('#sc-save')?.addEventListener('click', () => {
    const errs = [];
    const def = readEditor(errs);
    errs.push(...checkScenario(ui, def));
    if (errs.length) return show(errs);
    if (ui.editing.id) def.id = ui.editing.id;
    storeScenario(def);
    ui.editing = null;
    ui.flashHint('Scenario saved. Choose it under New world → Scenario.');
    ui.showMenuTab('scenarios');
  });
  $('#sc-file')?.addEventListener('change', (e) => readFile(e.target, (text) => {
    let def;
    try {
      def = JSON.parse(text);
    } catch (err) {
      return show([`This is not valid JSON: ${err.message}`]);
    }
    const { id, ...rest } = def ?? {};
    const errs = checkScenario(ui, rest);
    if (errs.length) return show(errs);
    storeScenario(def);
    ui.showMenuTab('scenarios');
  }));
  const list = getCustomScenarios();
  document.querySelectorAll('[data-sc-edit]').forEach((el) => el.addEventListener('click', () => {
    ui.editing = JSON.parse(JSON.stringify(list[+el.dataset.scEdit]));
    ui.showMenuTab('scenarios');
  }));
  document.querySelectorAll('[data-sc-delete]').forEach((el) => el.addEventListener('click', () => {
    list.splice(+el.dataset.scDelete, 1);
    setCustomScenarios(list);
    ui.showMenuTab('scenarios');
  }));
  document.querySelectorAll('[data-sc-export]').forEach((el) => el.addEventListener('click', () => {
    const d = list[+el.dataset.scExport];
    download(`${slug(d.name)}.scenario.json`, JSON.stringify(d, null, 2));
  }));
  document.querySelectorAll('[data-sc-play]').forEach((el) => el.addEventListener('click', () => {
    ui.preset = { scenario: `custom:${list[+el.dataset.scPlay].id}` };
    ui.showMenuTab('new');
  }));
}

// ------------------------------------------------------------------ save files

export function exportSave(sim) {
  const name = `${sim.colonyName.replace(/\s+/g, '-').toLowerCase()}-year${sim.year}.providence.json`;
  download(name, sim.save());
}

/** Load a save from file text; tells the player when it brings mods other than theirs. */
export function importSave(ui, text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    return ui.flashHint('That file is not a Providence save.');
  }
  if (!d?.world || !d.options) return ui.flashHint('That file is not a Providence save.');
  try {
    ui.game.loadGame(d);
  } catch (err) {
    return ui.flashHint('Could not load: ' + err.message);
  }
  $('#modal').hidden = true;
  ui.noteSaveMods(d.options.mods);
}

export { encodeWorld, sameMods };
