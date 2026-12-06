// Weather that travels. From the second season, rain and storms are no longer a map-wide
// state: they are fronts that form beyond one edge of the map, drift across the land and pass
// over the colony, or miss it. Fields under a front are watered, fires under it are damped,
// and lightning only strikes beneath a storm. A storm building on the horizon is seen hours
// before it arrives, and the settlers hurry to bring in the harvest and the goods lying out.
//
// Fronts draw from their own random stream (`sim.sky`), so they never disturb the main one.
import { TICKS_PER_DAY, TICKS_PER_HOUR, BIOMES } from './defs.js';
import { RNG } from './rng.js';
import { WEATHER, setWeather, hasCondition } from './environment.js';

export const FRONTS_FROM_DAY = 13;
// the share of wet weather each season had when weather was map-wide (rain + storm weights)
const WET = [4 / 12, 3 / 11.3, 4 / 12, 4 / 11];
const STORMY = [0.18, 0.4, 0.18, 0.2];
const SPAWN = 0.38; // spawn chance per hour per unit of wet share

export function makeFronts(seed) {
  return { list: [], next: 1, warned: null, stormNear: 0, sky: new RNG((seed * 2654435761) ^ 0x5ca1ab1e).s };
}

/** Whether fronts govern the rain (rather than the old map-wide weather). */
export function frontsActive(sim) {
  return !!sim.fronts && sim.day >= FRONTS_FROM_DAY;
}

function sky(sim) {
  const r = new RNG(1);
  r.s = sim.fronts.sky;
  return r;
}

/** How hard it rains on this tile: the strongest front over it (0–1). */
export function frontRainAt(sim, x, y) {
  let best = 0;
  for (const f of sim.fronts.list) {
    const d = Math.hypot(x - f.x, y - f.y);
    if (d > f.r) continue;
    // heaviest at the heart of the front, thinning to its edge
    const r = WEATHER[f.type].rain * f.strength * (1 - 0.6 * (d / f.r));
    if (r > best) best = r;
  }
  return best;
}

/** The rain falling on tile i, for crops and fires. */
export function rainAt(sim, i) {
  const env = sim.env;
  const here = WEATHER[env.weather].rain;
  if (!frontsActive(sim) || env.forced) return here;
  const { world } = sim;
  return frontRainAt(sim, world.tx(i), world.ty(i));
}

export function frontOver(sim, x, y) {
  return sim.fronts.list.find((f) => Math.hypot(x - f.x, y - f.y) <= f.r) ?? null;
}

/** Hourly: fronts are born, drift and fade; the colony's weather follows the one overhead. */
export function hourlyFronts(sim) {
  if (!frontsActive(sim)) return;
  const F = sim.fronts;
  const rng = sky(sim);
  const { world } = sim;
  const biome = BIOMES[sim.options?.biome] ?? BIOMES.temperate;
  // a new front beyond an edge, mostly from the west
  const drought = hasCondition(sim, 'drought');
  if (!drought && F.list.length < 7 && rng.chance(WET[sim.season] * (biome.rain ?? 1) * SPAWN)) {
    const side = rng.weighted(['w', 'n', 's', 'e'], (s) => (s === 'w' ? 4 : s === 'e' ? 1 : 1.5));
    const r = rng.range(11, 22);
    const speed = rng.range(1.2, 3);
    const lat = rng.range(0.1, 0.9);
    let x, y, vx, vy;
    if (side === 'w') [x, y, vx, vy] = [-r, lat * world.h, speed, rng.range(-0.6, 0.6)];
    else if (side === 'e') [x, y, vx, vy] = [world.w + r, lat * world.h, -speed, rng.range(-0.6, 0.6)];
    else if (side === 'n') [x, y, vx, vy] = [lat * world.w, -r, rng.range(-0.6, 0.6), speed];
    else [x, y, vx, vy] = [lat * world.w, world.h + r, rng.range(-0.6, 0.6), -speed];
    const type = rng.chance(STORMY[sim.season]) ? 'storm' : 'rain';
    F.list.push({ id: F.next++, type, x, y, r, vx, vy, strength: rng.range(0.7, 1), born: sim.tick, side });
  }
  // drift and fade
  for (const f of F.list) {
    f.x += f.vx;
    f.y += f.vy;
    f.strength -= 0.006;
  }
  F.list = F.list.filter((f) => f.strength > 0.25 && f.x > -f.r - 2 && f.y > -f.r - 2 && f.x < world.w + f.r + 2 && f.y < world.h + f.r + 2);
  F.sky = rng.s;
  // the weather over the colony is the front overhead
  const c = world.center;
  const over = frontOver(sim, c.x, c.y);
  if (over && !sim.env.forced) setWeather(sim, over.type, 1.5, true);
  // a storm on the horizon
  const coming = F.list.find((f) => f.type === 'storm' && f !== over && approaching(f, c) && Math.hypot(c.x - f.x, c.y - f.y) < f.r + 24);
  if (coming) {
    F.stormNear = sim.tick + 2 * TICKS_PER_HOUR;
    if (F.warned !== coming.id) {
      F.warned = coming.id;
      const dir = compass(coming.x - c.x, coming.y - c.y);
      sim.log(`Dark clouds are building in the ${dir}: a storm is coming. The settlers hurry to bring the harvest in.`, 'info');
    }
  }
}

function approaching(f, c) {
  return (c.x - f.x) * f.vx + (c.y - f.y) * f.vy > 0;
}

export function compass(dx, dy) {
  const a = Math.atan2(dy, dx);
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return names[(Math.round(a / (Math.PI / 4)) + 8) % 8];
}

/** Lightning beneath storms (per tick, from the sky's own stream). */
export function frontLightning(sim) {
  const F = sim.fronts;
  if (!F.list.length) return;
  const rng = sky(sim);
  for (const f of F.list) {
    if (f.type !== 'storm' || !rng.chance(0.0035 * f.strength)) continue;
    const a = rng.range(0, Math.PI * 2), d = rng.range(0, f.r);
    const x = Math.round(f.x + Math.cos(a) * d), y = Math.round(f.y + Math.sin(a) * d);
    if (sim.world.inBounds(x, y) && sim.env.temperature > 0) sim.lightning(x, y, false);
  }
  F.sky = rng.s;
}

/** A line for the weather readout: what is near, if it is not overhead. */
export function frontNews(sim) {
  if (!frontsActive(sim)) return null;
  const c = sim.world.center;
  if (frontOver(sim, c.x, c.y)) return null;
  let best = null, bd = Infinity;
  for (const f of sim.fronts.list) {
    const d = Math.hypot(c.x - f.x, c.y - f.y) - f.r;
    if (d < bd && d < 30) {
      bd = d;
      best = f;
    }
  }
  if (!best) return null;
  const cold = sim.env.temperature < 0;
  const what = best.type === 'storm' ? (cold ? 'A blizzard' : 'A storm') : cold ? 'Snow' : 'Rain';
  return `${what} to the ${compass(best.x - c.x, best.y - c.y)}${approaching(best, c) ? ', coming this way' : ''}`;
}

/** Storm warning: harvest and hauling come first for a while. */
export function stormHaste(sim) {
  return sim.fronts && sim.fronts.stormNear > sim.tick;
}

export { TICKS_PER_DAY };
