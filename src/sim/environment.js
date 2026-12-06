// Time of day, seasons, weather, temperature, plant growth, fire and spoilage.
import {
  TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, SEASON_TEMP, P, T, TERRAIN, BUILDINGS, ITEMS, CROPS, BIOMES,
} from './defs.js';
import { CROP_IDS, DIRS4 } from './world.js';
import { wonderEffects } from './wonders.js';
import { damage } from './pawn.js';
import { spoilFactor } from './crafts.js';
import { frontsActive, rainAt, frontLightning } from './fronts.js';

export const WEATHER = {
  clear: { name: 'Clear', rain: 0, temp: 1, mood: 0 },
  cloudy: { name: 'Overcast', rain: 0, temp: -1, mood: 0 },
  rain: { name: 'Rain', rain: 0.6, temp: -2, mood: -1 },
  storm: { name: 'Thunderstorm', rain: 1, temp: -3, mood: -2, lightning: true },
  fog: { name: 'Fog', rain: 0, temp: -1, mood: -1, fog: true },
  snow: { name: 'Snow', rain: 0.4, temp: -3, snow: true, mood: 0 },
  blizzard: { name: 'Blizzard', rain: 0.8, temp: -9, snow: true, mood: -3, fog: true },
};

const WEATHER_WEIGHTS = [
  { clear: 4, cloudy: 3, rain: 3, storm: 1, fog: 1 },
  { clear: 6, cloudy: 2, rain: 1.5, storm: 1.5, fog: 0.3 },
  { clear: 3, cloudy: 3, rain: 3, storm: 1, fog: 2 },
  { clear: 3, cloudy: 3, snow: 3, blizzard: 1, fog: 1 },
];

export const CONDITIONS = {
  drought: { name: 'Drought', desc: 'No rain falls; crops wither.', temp: 3 },
  heatwave: { name: 'Heat wave', desc: 'Scorching temperatures.', temp: 17 },
  coldsnap: { name: 'Cold snap', desc: 'A deadly, unseasonable chill.', temp: -22 },
  fertile: { name: 'Fertile season', desc: 'Plants grow at double speed.', temp: 0 },
  blight: { name: 'Blight', desc: 'A rot spreads through the fields.', temp: 0 },
  eclipse: { name: 'Eclipse', desc: 'The sun is swallowed; darkness and dread.', temp: -4 },
  aurora: { name: 'Aurora', desc: 'Shimmering lights fill the sky. Spirits are lifted.', temp: 0 },
  ashfall: { name: 'Ash winter', desc: 'Volcanic ash veils the sun. It is cold and dim, and crops struggle.', temp: -9 },
};

function biomeOf(sim) {
  return BIOMES[sim.options?.biome] ?? BIOMES.temperate;
}

export function makeEnv() {
  return {
    temperature: 12,
    tempDrift: 0,
    weather: 'clear',
    weatherUntil: 6 * TICKS_PER_HOUR,
    conditions: [],
    fires: [],
    growing: true,
    wind: { x: 1, y: 0 },
    flash: 0,
  };
}

export function hasCondition(sim, type) {
  return sim.env.conditions.some((c) => c.type === type);
}

export function addCondition(sim, type, hours) {
  const existing = sim.env.conditions.find((c) => c.type === type);
  const until = sim.tick + hours * TICKS_PER_HOUR;
  if (existing) existing.until = Math.max(existing.until, until);
  else sim.env.conditions.push({ type, until });
  if (type === 'drought' && WEATHER[sim.env.weather].rain > 0) setWeather(sim, 'clear', 12);
  if (type === 'coldsnap') sim.env.conditions = sim.env.conditions.filter((c) => c.type !== 'heatwave');
  if (type === 'heatwave') sim.env.conditions = sim.env.conditions.filter((c) => c.type !== 'coldsnap');
}

/** Set the weather over the colony. `fromSky` is the ordinary weather (fronts and the dry
 * rolls); anything else (a power, an event) covers the whole map until it passes. */
export function setWeather(sim, type, hours, fromSky = false) {
  const env = sim.env;
  env.forced = !fromSky;
  if (sim.env.temperature < 0 && type === 'rain') type = 'snow';
  if (sim.env.temperature < 0 && type === 'storm') type = 'blizzard';
  if (sim.env.temperature > 2 && type === 'snow') type = 'rain';
  if (sim.env.temperature > 2 && type === 'blizzard') type = 'storm';
  env.weather = type;
  env.weatherUntil = sim.tick + hours * TICKS_PER_HOUR;
}

export function computeTemperature(sim) {
  const env = sim.env;
  const s = sim.season;
  const frac = sim.dayOfSeason / DAYS_PER_SEASON + (sim.hour / 24) / DAYS_PER_SEASON;
  // blend toward next season in the second half
  const bt = biomeOf(sim).temp;
  const cur = SEASON_TEMP[s] + bt[s], next = SEASON_TEMP[(s + 1) % 4] + bt[(s + 1) % 4];
  let base = frac < 0.5 ? cur : cur + (next - cur) * (frac - 0.5);
  const daily = -5 * Math.cos(((sim.hour + sim.minute / 60 - 3) / 24) * Math.PI * 2);
  base += daily + WEATHER[env.weather].temp + env.tempDrift;
  for (const c of env.conditions) base += CONDITIONS[c.type].temp ?? 0;
  return base;
}

export function tickEnvironment(sim) {
  const { world, rng } = sim;
  const env = sim.env;
  // weather changes
  if (sim.tick >= env.weatherUntil) {
    const weights = { ...WEATHER_WEIGHTS[sim.season] };
    const wet = biomeOf(sim).rain;
    if (wet !== 1) for (const k in weights) if (WEATHER[k].rain > 0) weights[k] *= wet;
    // once fronts carry the rain, the sky between them is only clear, overcast or foggy
    if (hasCondition(sim, 'drought') || frontsActive(sim)) {
      for (const k in weights) if (WEATHER[k].rain > 0) weights[k] = 0;
    }
    const type = rng.weighted(Object.keys(weights), (k) => weights[k]) ?? 'clear';
    setWeather(sim, type, rng.int(4, 16), true);
  }
  if (sim.tick % 10 === 0) {
    env.temperature = computeTemperature(sim);
    env.growing = env.temperature > 3;
  }
  // conditions expire
  if (sim.tick % TICKS_PER_HOUR === 0) {
    env.tempDrift = Math.max(-5, Math.min(5, env.tempDrift + rng.range(-0.6, 0.6)));
    const ended = env.conditions.filter((c) => c.until <= sim.tick);
    for (const c of ended) sim.log(`The ${CONDITIONS[c.type].name.toLowerCase()} has ended.`, 'info');
    env.conditions = env.conditions.filter((c) => c.until > sim.tick);
    if (rng.chance(0.1)) env.wind = { x: rng.int(-1, 1), y: rng.int(-1, 1) };
  }
  const w = WEATHER[env.weather];
  // snow cover
  if (w.snow) world.snowLevel = Math.min(1, world.snowLevel + 0.0004 * (env.weather === 'blizzard' ? 2 : 1));
  else if (env.temperature > 0) world.snowLevel = Math.max(0, world.snowLevel - 0.0003 * Math.min(4, env.temperature / 3 + 0.5));
  // lightning
  const fronts = frontsActive(sim) && !env.forced;
  if (fronts) frontLightning(sim);
  else if (w.lightning && rng.chance(0.0035)) {
    const x = rng.int(0, world.w - 1), y = rng.int(0, world.h - 1);
    sim.lightning(x, y, false);
  }
  if (env.flash > 0) env.flash--;
  if (sim.tick % 10 === 0) growPlants(sim);
  randomTicks(sim);
  if (sim.tick % 5 === 0 && env.fires.length) tickFires(sim);
}

function growPlants(sim) {
  const { world } = sim;
  const env = sim.env;
  const temp = env.temperature;
  const rain = WEATHER[env.weather].rain;
  const fertile = (hasCondition(sim, 'fertile') ? 2 : 1) * (hasCondition(sim, 'ashfall') ? 0.4 : 1) * (sim.artifacts?.includes('earthmother') ? 1.2 : 1);
  const droughtOn = hasCondition(sim, 'drought');
  const blight = hasCondition(sim, 'blight');
  let tempF = temp < 3 ? 0 : temp < 10 ? (temp - 3) / 7 : temp > 36 ? 0.4 : 1;
  // hardy crops grow in the cold and survive all but the hardest frost
  const hardyF = temp < -4 ? 0 : temp < 6 ? (temp + 4) / 10 : temp > 36 ? 0.4 : 1;
  const frost = temp < -2;
  const hardFrost = temp < -12;
  const wells = sim.world.buildingsOf('well').some((b) => b.built);
  const local = frontsActive(sim) && !env.forced;
  let frostKilled = 0;
  for (const i of sim.farmTiles) {
    if (world.plant[i] !== P.CROP) continue;
    const crop = CROPS[CROP_IDS[world.farm[i]]];
    if (!crop) continue;
    const hardy = !!crop.hardy;
    if ((hardy ? hardFrost : frost) && world.growth[i] < 1) {
      world.setPlant(i, P.NONE);
      frostKilled++;
      continue;
    }
    if (blight && sim.rng.chance(0.004)) {
      world.setPlant(i, P.NONE);
      continue;
    }
    if (world.growth[i] >= 1) continue;
    const fert = TERRAIN[world.terrain[i]].fert || 0.3;
    const bless = world.blessed.has(i) ? 1.6 : 1;
    // irrigated fields drink from the ditches; millet barely notices a drought
    const wet = world.irrigated[i];
    const drought = droughtOn ? (wet ? 1 : crop.dry ? 0.85 : wells ? 0.75 : 0.3) : 1;
    const tf = hardy ? hardyF : crop.dry && temp > 36 ? 1 : tempF;
    const r = local ? rainAt(sim, i) : rain;
    world.growth[i] = Math.min(1, world.growth[i] + (10 * fert * tf * (1 + r * 0.25) * fertile * drought * bless * (wet ? 1.15 : 1)) / (crop.days * TICKS_PER_DAY));
  }
  if (frostKilled > 3 && sim.tick - (sim.lastFrostLog ?? -1e9) > TICKS_PER_DAY) {
    sim.lastFrostLog = sim.tick;
    sim.log(`A killing frost withered ${frostKilled} crops in the fields.`, 'bad');
  }
}

function randomTicks(sim) {
  const { world, rng } = sim;
  const env = sim.env;
  const n = world.w * world.h;
  const grow = env.temperature > 4 && !hasCondition(sim, 'drought');
  const fertile = hasCondition(sim, 'fertile') ? 2 : 1;
  for (let k = 0; k < 30; k++) {
    const i = Math.floor(rng.next() * n);
    const p = world.plant[i];
    if (p === P.TREE) {
      if (grow && world.growth[i] < 1) world.growth[i] = Math.min(1, world.growth[i] + 0.02 * fertile);
      if (grow && world.growth[i] > 0.8 && rng.chance(0.02 * fertile)) {
        // seed a sapling nearby
        const [dx, dy] = rng.pick(DIRS4);
        const x = world.tx(i) + dx * rng.int(1, 2), y = world.ty(i) + dy * rng.int(1, 2);
        if (world.inBounds(x, y)) {
          const j = world.idx(x, y);
          const t = world.terrain[j];
          if ((t === T.GRASS || t === T.SOIL || t === T.MARSH) && world.plant[j] === P.NONE && world.buildingAt[j] < 0 && !world.farm[j] &&
            Math.hypot(x - world.center.x, y - world.center.y) > 9) world.setPlant(j, P.TREE, 0.05);
        }
      }
    } else if (p === P.BUSH) {
      if (grow && world.growth[i] < 1) world.growth[i] = Math.min(1, world.growth[i] + 0.12 * fertile);
    } else if (p === P.NONE && world.buildingAt[i] < 0 && !world.farm[i]) {
      const t = world.terrain[i];
      if (t === T.DIRT && grow && rng.chance(0.15) && world.fire[i] <= 0) {
        // burnt or bare ground recovers if grass is adjacent
        for (const [dx, dy] of DIRS4) {
          const x = world.tx(i) + dx, y = world.ty(i) + dy;
          if (world.inBounds(x, y) && world.terrain[world.idx(x, y)] === T.GRASS) {
            world.setTerrain(i, T.GRASS);
            break;
          }
        }
      } else if ((t === T.GRASS || t === T.SOIL) && grow && rng.chance(0.004 * fertile)) {
        world.setPlant(i, P.BUSH, 0);
      }
    }
  }
}

// ------------------------------------------------------------------ fire

function fuelAt(world, i) {
  if (!TERRAIN[world.terrain[i]].passable && world.terrain[i] !== T.DEEP) return 0;
  if (world.terrain[i] <= T.WATER) return 0;
  let f = 0;
  if (world.plant[i] === P.TREE) f += 1;
  else if (world.plant[i] === P.BUSH || world.plant[i] === P.CROP) f += 0.6;
  if (world.terrain[i] === T.GRASS) f += 0.35;
  const bid = world.buildingAt[i];
  if (bid >= 0) {
    const b = world.buildings.get(bid);
    if (b && BUILDINGS[b.type].flammable) f += 1;
  }
  return f;
}

export function ignite(sim, i, intensity = 0.5) {
  const { world } = sim;
  if (fuelAt(world, i) <= 0 && intensity < 1) return false;
  if (world.terrain[i] <= T.WATER) return false;
  if (world.fire[i] <= 0) sim.env.fires.push(i);
  world.fire[i] = Math.max(world.fire[i], intensity);
  return true;
}

function tickFires(sim) {
  const { world, rng } = sim;
  const env = sim.env;
  const rain = WEATHER[env.weather].rain;
  const dry = hasCondition(sim, 'drought') || hasCondition(sim, 'heatwave') ? 1.8 : 1;
  const snow = world.snowLevel;
  const local = frontsActive(sim) && !env.forced;
  const next = [];
  const spread = [];
  for (const i of env.fires) {
    if (world.fire[i] <= 0) {
      world.fire[i] = 0;
      continue;
    }
    const fuel = fuelAt(world, i);
    world.fire[i] += fuel > 0 ? 0.06 : -0.15;
    const r = local ? rainAt(sim, i) : rain;
    world.fire[i] -= r * 0.12 + snow * 0.05;
    world.fire[i] = Math.min(1.5, world.fire[i]);
    // consume fuel
    if (world.fire[i] > 0.6) {
      if (world.plant[i] === P.TREE) {
        world.growth[i] -= 0.06;
        if (world.growth[i] <= 0) world.setPlant(i, P.NONE);
      } else if (world.plant[i] === P.BUSH || world.plant[i] === P.CROP) {
        world.setPlant(i, P.NONE);
      }
      if (world.terrain[i] === T.GRASS && rng.chance(0.2)) world.setTerrain(i, T.DIRT);
      const bid = world.buildingAt[i];
      if (bid >= 0) {
        const b = world.buildings.get(bid);
        if (b && BUILDINGS[b.type].flammable) {
          b.hp -= 1.2;
          if (b.hp <= 0) sim.destroyBuilding(b, 'burned to the ground');
        }
      }
      const st = world.items.get(i);
      if (st && (st.type === 'wood' || ITEMS[st.type].food)) {
        st.qty -= 1;
        if (st.qty <= 0) world.items.delete(i);
      }
    }
    if (world.fire[i] > 0) {
      next.push(i);
      // spread to neighbours, biased downwind
      const x = world.tx(i), y = world.ty(i);
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx, ny = y + dy;
        if (!world.inBounds(nx, ny)) continue;
        const j = world.idx(nx, ny);
        if (world.fire[j] > 0) continue;
        const fuel2 = fuelAt(world, j);
        if (fuel2 <= 0) continue;
        const windBias = dx === env.wind.x && dy === env.wind.y ? 2 : dx === -env.wind.x && dy === -env.wind.y ? 0.4 : 1;
        const p = 0.035 * world.fire[i] * fuel2 * windBias * dry * (1 - r * 0.8) * (1 - snow * 0.7);
        if (rng.chance(p)) spread.push(j);
      }
    } else {
      world.fire[i] = 0;
    }
  }
  for (const j of spread) {
    if (next.length > 900) break;
    if (world.fire[j] <= 0) {
      world.fire[j] = 0.3;
      next.push(j);
    }
  }
  env.fires = next;
  // burn creatures standing in fire
  for (const p of world.pawns) {
    if (p.dead || p.left) continue;
    const i = world.idx(p.x, p.y);
    if (world.fire[i] > 0.2) damage(sim, p, 2.5 * world.fire[i], 'burns', 'burn');
  }
}

// ------------------------------------------------------------------ spoilage

export function dailySpoilage(sim) {
  const { world } = sim;
  const temp = sim.env.temperature;
  if (temp < 0) return;
  const preserve = world.buildingsOf('storehouse').length > 0;
  const heat = temp > 28 ? 1.6 : 1;
  const granary = wonderEffects.spoilage(sim);
  for (const k in world.inventory) {
    if (!ITEMS[k].perish || world.inventory[k] <= 0) continue;
    const rate = (k === 'meal' ? 0.05 : ITEMS[k].keeps ? 0.012 : 0.03) * heat * (preserve ? 0.35 : 1) * granary * spoilFactor(sim, k);
    world.inventory[k] -= Math.floor(world.inventory[k] * rate + (sim.rng.chance(world.inventory[k] * rate % 1) ? 1 : 0));
    world.inventory[k] = Math.max(0, world.inventory[k]);
  }
  for (const [i, st] of world.items) {
    if (!ITEMS[st.type].perish) continue;
    st.qty -= Math.max(1, Math.floor(st.qty * 0.12));
    if (st.qty <= 0) world.items.delete(i);
  }
}

