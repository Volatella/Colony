// World codes: a short text that carries everything needed to begin the same world again —
// seed, land, scenario (a custom one travels whole), a hand-drawn map, settlers, storyteller and
// which mods.
import { modSignature } from './mods.js';

const PREFIX = 'PRV1.';

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code) {
  const s = atob(code.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (code.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
}

/** The options a new game was (or will be) started with → a world code. */
export function encodeWorld(opts) {
  const o = {
    s: opts.seed, b: opts.biome ?? 'temperate', c: opts.colonists ?? 5, sc: opts.scenario ?? 'sandbox',
    st: opts.storyteller ?? 'fate', u: opts.unlimited ? 1 : 0,
  };
  if (opts.scenarioDef) o.sd = opts.scenarioDef;
  if (opts.mods?.length) o.m = modSignature(opts.mods);
  if (opts.map) o.mp = opts.map;
  return PREFIX + toBase64Url(JSON.stringify(o));
}

/**
 * A world code → new-game options. Mods are only named (id and fingerprint): `mods` lists the
 * ids with their hashes so the caller can match them against what the player has installed.
 */
export function decodeWorld(code) {
  const text = String(code ?? '').trim().replace(/^.*#w=/, '');
  if (!text.startsWith(PREFIX)) throw new Error('That is not a Providence world code (they begin with PRV1.).');
  let o;
  try {
    o = JSON.parse(fromBase64Url(text.slice(PREFIX.length)));
  } catch {
    throw new Error('That world code is damaged — check it was copied whole.');
  }
  if (!o || typeof o !== 'object' || !Number.isFinite(o.s)) throw new Error('That world code has no seed.');
  return {
    seed: o.s, biome: String(o.b ?? 'temperate'), colonists: Math.max(1, Math.min(12, o.c | 0 || 5)), scenario: String(o.sc ?? 'sandbox'),
    storyteller: String(o.st ?? 'fate'), unlimited: !!o.u, scenarioDef: o.sd ?? undefined, map: o.mp && typeof o.mp === 'object' ? o.mp : undefined,
    mods: Array.isArray(o.m) ? o.m.filter((x) => Array.isArray(x) && x.length === 2).map(([id, hash]) => ({ id: String(id), hash: String(hash) })) : [],
  };
}

/** The world code for a game in progress: how it began, not where it is now. */
export function worldCodeOf(sim) {
  return encodeWorld({ ...sim.options, seed: sim.seed });
}
