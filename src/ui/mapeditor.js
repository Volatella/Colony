// The map editor: paint a land tile by tile, mark where the settlers land, and keep it to play,
// download or share in a world code.
import { TERRAIN, P } from '../sim/defs.js';
import { World, generateWorld } from '../sim/world.js';
import { RNG } from '../sim/rng.js';
import { BIOMES } from '../sim/defs.js';
import { BRUSHES, MAP_W, MAP_H, cellOf, packCells, unpackCells, mapFromWorld, validateMap } from '../sim/maps.js';
import { getMaps, setMaps } from './storage.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PX = 4;

/** A fresh editing state from a seed and land. */
export function draftFromSeed(seed, biome = 'temperate') {
  const world = new World(MAP_W, MAP_H);
  generateWorld(world, new RNG(seed), BIOMES[biome] ?? BIOMES.temperate);
  const m = mapFromWorld(world, `The land of seed ${seed}`);
  return { name: m.name, codes: unpackCells(m.cells, MAP_W * MAP_H), start: m.start, brush: 'd', size: 2, tool: 'paint' };
}

function toMap(ed) {
  return { name: ed.name || 'Untitled land', w: MAP_W, h: MAP_H, cells: packCells(ed.codes), start: ed.start };
}

export function mapsBody(ui) {
  const ed = ui.mapEdit;
  if (!ed) {
    const list = getMaps();
    return `<p class="small muted">Draw a land of your own: rivers where you want them, a forest to the north, iron in the hills. Begin from a generated land and paint over it.</p>
      <div class="row"><div><label>Begin from seed</label><input id="map-seed" value="${(Math.random() * 1e6) | 0}"></div>
      <div><label>Land</label><select id="map-biome">${Object.entries(BIOMES).map(([k, b]) => `<option value="${esc(k)}">${esc(b.icon ?? '')} ${esc(b.name)}</option>`).join('')}</select></div></div>
      <button class="go" id="map-new">Draw a new map</button>
      <h4>Your maps</h4>
      ${list.length ? list.map((m, i) => `<div class="slot"><div class="info"><b>${esc(m.name)}</b></div>
        <button data-map-play="${i}">Play</button><button data-map-edit="${i}">Edit</button><button data-map-export="${i}">Download</button><button data-map-delete="${i}" title="Delete">✕</button></div>`).join('') : '<div class="small muted">None yet.</div>'}
      <label class="filebtn" style="margin-top:8px">Import a map file<input type="file" id="map-file" accept=".json,application/json" hidden></label>`;
  }
  return `<div class="row"><div style="flex:1"><label>Name</label><input id="map-name" value="${esc(ed.name)}"></div>
      <div><label>Brush size</label><select id="map-size">${[1, 2, 3, 5].map((n) => `<option ${n === ed.size ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
    <div class="map-brushes">${BRUSHES.map((b) => `<button class="small ${ed.tool === 'paint' && ed.brush === b.code ? 'active' : ''}" data-map-brush="${b.code}"><span class="swatch" style="background:rgb(${TERRAIN[b.t].color.join(',')})">${b.tree ? '♣' : ''}</span>${esc(b.name)}</button>`).join('')}
      <button class="small ${ed.tool === 'start' ? 'active' : ''}" id="map-start-tool">⚑ Landing site</button></div>
    <canvas id="map-canvas" width="${MAP_W * PX}" height="${MAP_H * PX}" style="width:100%;image-rendering:pixelated;cursor:crosshair;border:1px solid var(--line)"></canvas>
    <div id="map-errors" class="errors small" hidden></div>
    <div class="row"><div><button class="go" id="map-save" style="width:100%">Save map</button></div><div><button id="map-cancel" style="width:100%">Close without saving</button></div></div>`;
}

function draw(ed) {
  const cv = $('#map-canvas');
  if (!cv) return;
  const g = cv.getContext('2d');
  const img = g.createImageData(MAP_W * PX, MAP_H * PX);
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const { t, tree } = cellOf(ed.codes[y * MAP_W + x]);
      let [r, gg, b] = TERRAIN[t].color;
      for (let dy = 0; dy < PX; dy++) {
        for (let dx = 0; dx < PX; dx++) {
          const dot = tree && dx >= 1 && dx <= 2 && dy >= 1 && dy <= 2;
          const o = ((y * PX + dy) * MAP_W * PX + x * PX + dx) * 4;
          img.data[o] = dot ? 34 : r;
          img.data[o + 1] = dot ? 80 : gg;
          img.data[o + 2] = dot ? 36 : b;
          img.data[o + 3] = 255;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);
  if (ed.start) {
    g.strokeStyle = '#ffd860';
    g.lineWidth = 2;
    g.strokeRect((ed.start.x - 4) * PX, (ed.start.y - 4) * PX, 9 * PX, 9 * PX);
    g.fillStyle = '#ffd860';
    g.fillText('⚑', ed.start.x * PX - 3, ed.start.y * PX + 4);
  }
}

/** Paint the brush at a tile (the editor and the tests share this). */
export function paint(ed, x, y) {
  if (ed.tool === 'start') {
    ed.start = { x, y };
    return;
  }
  const r = ed.size - 1;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r) continue;
      const tx = x + dx, ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) continue;
      ed.codes[ty * MAP_W + tx] = ed.brush;
    }
  }
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function bindMaps(ui) {
  const showErrs = (errs) => {
    const el = $('#map-errors');
    if (!el) return ui.flashHint(errs.join(' '));
    el.hidden = !errs.length;
    el.textContent = errs.length ? `• ${errs.join('\n• ')}` : '';
  };
  const list = getMaps();
  $('#map-new')?.addEventListener('click', () => {
    const seed = parseInt($('#map-seed').value, 10) || 1;
    ui.mapEdit = draftFromSeed(seed, $('#map-biome').value);
    ui.showMenuTab('maps');
  });
  document.querySelectorAll('[data-map-edit]').forEach((el) => el.addEventListener('click', () => {
    const m = list[+el.dataset.mapEdit];
    ui.mapEdit = { id: m.id, name: m.name, codes: unpackCells(m.cells, MAP_W * MAP_H), start: m.start, brush: 'd', size: 2, tool: 'paint' };
    ui.showMenuTab('maps');
  }));
  document.querySelectorAll('[data-map-delete]').forEach((el) => el.addEventListener('click', () => {
    list.splice(+el.dataset.mapDelete, 1);
    setMaps(list);
    ui.showMenuTab('maps');
  }));
  document.querySelectorAll('[data-map-export]').forEach((el) => el.addEventListener('click', () => {
    const m = list[+el.dataset.mapExport];
    download(`${m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.map.json`, JSON.stringify(m));
  }));
  document.querySelectorAll('[data-map-play]').forEach((el) => el.addEventListener('click', () => {
    ui.preset = { map: list[+el.dataset.mapPlay].id };
    ui.showMenuTab('new');
  }));
  $('#map-file')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then((text) => {
      let m;
      try {
        m = JSON.parse(text);
      } catch (err) {
        return showErrs([`This is not valid JSON: ${err.message}`]);
      }
      const errs = validateMap(m);
      if (errs.length) return showErrs(errs);
      list.push({ ...m, id: Date.now().toString(36) });
      setMaps(list);
      ui.showMenuTab('maps');
    });
  });
  const ed = ui.mapEdit;
  if (!ed) return;
  draw(ed);
  const cv = $('#map-canvas');
  let down = false;
  const at = (e) => {
    const r = cv.getBoundingClientRect();
    return { x: Math.floor(((e.clientX - r.left) / r.width) * MAP_W), y: Math.floor(((e.clientY - r.top) / r.height) * MAP_H) };
  };
  cv.addEventListener('pointerdown', (e) => {
    down = ed.tool === 'paint';
    const { x, y } = at(e);
    paint(ed, x, y);
    draw(ed);
  });
  cv.addEventListener('pointermove', (e) => {
    if (!down) return;
    const { x, y } = at(e);
    paint(ed, x, y);
    draw(ed);
  });
  window.addEventListener('pointerup', () => { down = false; }, { once: true });
  document.querySelectorAll('[data-map-brush]').forEach((el) => el.addEventListener('click', () => {
    ed.brush = el.dataset.mapBrush;
    ed.tool = 'paint';
    ed.name = $('#map-name').value;
    ui.showMenuTab('maps');
  }));
  $('#map-start-tool').addEventListener('click', () => {
    ed.tool = 'start';
    ed.name = $('#map-name').value;
    ui.showMenuTab('maps');
  });
  $('#map-size').addEventListener('change', (e) => { ed.size = +e.target.value; });
  $('#map-cancel').addEventListener('click', () => {
    ui.mapEdit = null;
    ui.showMenuTab('maps');
  });
  $('#map-save').addEventListener('click', () => {
    ed.name = $('#map-name').value.trim() || 'Untitled land';
    const m = toMap(ed);
    const errs = validateMap(m);
    if (errs.length) return showErrs(errs);
    const id = ed.id ?? Date.now().toString(36);
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) list[i] = { ...m, id };
    else list.push({ ...m, id });
    setMaps(list);
    ui.mapEdit = null;
    ui.flashHint('Map saved. Choose it under New world → Map.');
    ui.showMenuTab('maps');
  });
}
