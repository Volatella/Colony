// Hand-drawn maps. A map is plain data, so it can ride in a world code, a mod or a save:
//   { name, w, h, cells, start: {x, y} | null }
// `cells` is run-length encoded: a count (omitted for 1) then a letter per run. a–i are the
// terrains in T order (deep water … marsh); F is grass with a tree, G rich soil with a tree.
import { T, P, TERRAIN } from './defs.js';

const LETTERS = 'abcdefghi';
export const MAP_W = 120, MAP_H = 80;

/** The brushes the editor offers, as cell codes. */
export const BRUSHES = [
  { code: 'd', name: 'Grass', t: T.GRASS },
  { code: 'F', name: 'Forest', t: T.GRASS, tree: true },
  { code: 'e', name: 'Rich soil', t: T.SOIL },
  { code: 'f', name: 'Bare earth', t: T.DIRT },
  { code: 'c', name: 'Sand', t: T.SAND },
  { code: 'i', name: 'Marsh', t: T.MARSH },
  { code: 'b', name: 'Shallow water', t: T.WATER },
  { code: 'a', name: 'Deep water', t: T.DEEP },
  { code: 'g', name: 'Rock', t: T.ROCK },
  { code: 'h', name: 'Iron vein', t: T.ORE },
];

export function cellOf(code) {
  if (code === 'F') return { t: T.GRASS, tree: true };
  if (code === 'G') return { t: T.SOIL, tree: true };
  return { t: LETTERS.indexOf(code), tree: false };
}

export function codeOf(t, tree) {
  if (tree && t === T.SOIL) return 'G';
  if (tree) return 'F';
  return LETTERS[t];
}

/** An array of one-letter codes → the run-length string. */
export function packCells(codes) {
  let out = '';
  for (let i = 0; i < codes.length;) {
    let n = 1;
    while (i + n < codes.length && codes[i + n] === codes[i]) n++;
    out += (n > 1 ? n : '') + codes[i];
    i += n;
  }
  return out;
}

/** The run-length string → an array of one-letter codes, or null if it is malformed. */
export function unpackCells(s, size) {
  const out = [];
  const re = /(\d*)([a-iFG])/gy;
  let m;
  let used = 0;
  while ((m = re.exec(s))) {
    const n = m[1] ? +m[1] : 1;
    for (let k = 0; k < n && out.length <= size; k++) out.push(m[2]);
    used = re.lastIndex;
  }
  if (used !== s.length || out.length !== size) return null;
  return out;
}

/** A map from an existing world (the editor starts from a generated one). */
export function mapFromWorld(world, name = 'Untitled land') {
  const codes = [];
  for (let i = 0; i < world.w * world.h; i++) codes.push(codeOf(world.terrain[i], world.plant[i] === P.TREE));
  return { name, w: world.w, h: world.h, cells: packCells(codes), start: world.center ? { ...world.center } : null };
}

/** Problems with a map, as readable strings; empty when it can be played. */
export function validateMap(map) {
  const errs = [];
  if (!map || typeof map !== 'object') return ['A map must be an object.'];
  if (map.w !== MAP_W || map.h !== MAP_H) errs.push(`A map must be ${MAP_W} × ${MAP_H} tiles.`);
  const codes = typeof map.cells === 'string' ? unpackCells(map.cells, MAP_W * MAP_H) : null;
  if (!codes) return [...errs, 'The map\'s tiles are damaged or the wrong size.'];
  const count = { water: 0, trees: 0, stone: 0, land: 0 };
  for (const c of codes) {
    const { t, tree } = cellOf(c);
    if (t === T.WATER || t === T.DEEP) count.water++;
    if (tree) count.trees++;
    if (t === T.ROCK || t === T.ORE) count.stone++;
    if (TERRAIN[t].buildable) count.land++;
  }
  if (count.water < 12) errs.push('The settlers need water: paint a lake, a river or the sea.');
  if (count.trees < 40) errs.push('There is too little forest for timber (paint at least 40 trees).');
  if (count.stone < 12) errs.push('There is no stone to quarry: paint some rock.');
  if (count.land < 400) errs.push('There is too little open land to build on.');
  const s = map.start;
  if (s) {
    if (!(s.x >= 6 && s.y >= 6 && s.x < MAP_W - 6 && s.y < MAP_H - 6)) errs.push('The landing site is too close to the edge of the world.');
    else {
      let open = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (TERRAIN[cellOf(codes[(s.y + dy) * MAP_W + s.x + dx]).t].passable) open++;
      if (open < 40) errs.push('The landing site is hemmed in: choose open ground.');
    }
  }
  return errs;
}

/** Lay a map onto a fresh world. Bushes are scattered, the landing site found and cleared. */
export function applyMap(world, rng, map) {
  const codes = unpackCells(map.cells, world.w * world.h);
  for (let i = 0; i < codes.length; i++) {
    const { t, tree } = cellOf(codes[i]);
    world.terrain[i] = t;
    if (tree) world.setPlant(i, P.TREE, rng.range(0.5, 1));
    else if ((t === T.GRASS || t === T.SOIL || t === T.MARSH) && rng.chance(0.012)) world.setPlant(i, P.BUSH, rng.range(0, 1));
  }
}
