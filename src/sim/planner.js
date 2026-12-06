// The colony's own mind: what it needs and what it decides to build. The Director never controls this directly.
import { knows, ensureProject, eraOf } from './tech.js';
import { CROP_IDS } from './world.js';
import { BUILDINGS, P, TERRAIN, RAW_FOOD, T, CROPS, MODDED } from './defs.js';
import { cheb } from './jobs.js';
import { bedsFor } from './pawn.js';
import { an } from './text.js';
import { husbandryNeeds, wantPen } from './husbandry.js';
import { wantBoat, findDockSite, hasCoast } from './seas.js';
import { nextWonder, canBegin } from './wonders.js';
import { planWalls } from './walls.js';

export function updateColonyNeeds(sim) {
  const { world } = sim;
  const c = sim.colony;
  const cols = world.colonists();
  const adults = cols.filter((p) => !p.child);
  c.pop = cols.length;
  c.adults = adults.length;
  let sites = 0, woodNeed = 0, stoneNeed = 0;
  for (const b of world.buildings.values()) {
    if (b.built) continue;
    sites++;
    const d = BUILDINGS[b.type];
    woodNeed += Math.max(0, (d.cost.wood ?? 0) - (b.delivered.wood ?? 0));
    stoneNeed += Math.max(0, (d.cost.stone ?? 0) - (b.delivered.stone ?? 0));
  }
  c.sites = sites;
  c.corpses = world.corpses.filter((k) => !k.buried).length;
  c.needsFeeding = cols.filter((p) => (p.downed || (p.inBed && p.disease)) && p.needs.food < 0.4).length;
  c.downed = cols.filter((p) => p.downed && !p.inBed && !p.carriedBy).length;
  if (!sim.raids.some((r) => !r.over && !r.retreating) && (sim.society?.commandment?.id === 'mercy' || (c.foodDays ?? 0) > 1.5)) {
    c.downed += sim.world.pawns.filter((p) => (p.faction === 'raiders' || p.faction === 'prisoner') && p.kind === 'human' && p.downed && !p.dead && !p.inBed && !p.carriedBy).length;
  }
  c.prisoners = sim.world.pawns.filter((p) => p.faction === 'prisoner' && !p.dead && !p.left && !p.downed).length;
  c.needsTending = cols.filter((p) => (p.bleeding > 0.05 || p.disease || p.injuries.some((i) => !i.tended) || p.downed) && (p.lastTended ?? -1e9) < sim.tick - 480).length;
  let ripe = 0, unsown = 0, farmTiles = 0;
  for (const i of sim.farmTiles) {
    farmTiles++;
    if (world.plant[i] === P.CROP && world.growth[i] >= 1) ripe++;
    else if (world.plant[i] === P.NONE) unsown++;
  }
  c.ripe = ripe;
  c.unsown = unsown;
  c.farmTiles = farmTiles;
  c.fireNear = sim.env.fires.some((i) => cheb(world.tx(i), world.ty(i), world.center.x, world.center.y) < 22);
  const food = world.foodStock();
  c.food = food;
  c.foodDays = c.pop ? food / (c.pop * 1.1) : 99;
  const winterSoon = sim.season === 2 || (sim.season === 1 && sim.dayOfSeason > 6);
  const full = world.storageFree() < 10;
  c.wantFood = !full && c.foodDays < (winterSoon ? 16 : 9);
  c.wantHunt = !full && c.foodDays < (winterSoon ? 10 : 5);
  const raw = RAW_FOOD.reduce((s, f) => s + world.inventory[f], 0);
  c.wantMeals = world.inventory.meal < Math.max(4, c.pop * 3) && raw >= 2;
  // building materials may never crowd food out of the stores
  const cap = world.storageCapacity();
  c.woodTarget = Math.min(woodNeed + 30 + c.pop * 6 + (winterSoon ? 30 : 0), Math.max(40, cap * 0.45));
  c.stoneTarget = Math.min(stoneNeed + 15, Math.max(20, cap * 0.2));
  c.wantWood = !full && world.inventory.wood < c.woodTarget;
  c.wantStone = !full && world.inventory.stone < c.stoneTarget && (stoneNeed > 0 || world.inventory.stone < 15);
  const hasShop = world.buildingsOf('workshop').length > 0 || world.buildingsOf('smithy').length > 0;
  c.wantIron = !full && hasShop && world.inventory.iron < 12;
  const toolsOwned = world.inventory.tools + adults.filter((p) => p.gear.tool).length;
  const weaponsOwned = world.inventory.weapons + adults.filter((p) => p.gear.weapon).length;
  const bowsOwned = (world.inventory.bows ?? 0) + adults.filter((p) => p.gear.bow).length;
  const coatsOwned = (world.inventory.parkas ?? 0) + adults.filter((p) => p.gear.coat).length;
  const clothesOwned = (world.inventory.tunics ?? 0) + adults.filter((p) => p.gear.clothes).length;
  const wantClothes = clothesOwned < adults.length && (world.inventory.cloth ?? 0) >= 2;
  const wantCoats = knows(sim, 'tailoring') && coatsOwned < cols.length && (world.inventory.hides ?? 0) >= 4;
  c.craftWant = null;
  if (hasShop) {
    if (wantCoats && sim.season >= 2) c.craftWant = 'parkas';
    else if (toolsOwned < adults.length && world.inventory.iron >= 3 && world.inventory.wood >= 6) c.craftWant = 'tools';
    else if (weaponsOwned < Math.ceil(adults.length * 0.6) && world.inventory.stone >= 3 && world.inventory.wood >= 5) c.craftWant = 'weapons';
    else if ((sim.stats.raids ?? 0) > 0 && bowsOwned < Math.ceil(adults.length * 0.4) && world.inventory.wood >= 20) c.craftWant = 'bows';
    else if (wantCoats) c.craftWant = 'parkas';
    else if (wantClothes) c.craftWant = 'tunics';
  }
  // economy and knowledge
  c.hearthLit = knows(sim, 'hearth') && world.inventory.wood > 0;
  c.wantBread = world.buildingsOf('bakery').some((b) => b.built) && world.inventory.grain >= 3 && (world.inventory.bread ?? 0) < c.pop * 4;
  // boats make fishing worth more of the colony's time
  const boatFree = sim.seas.boats.some((b) => b.state === 'docked');
  c.wantFish = knows(sim, 'fishing') && (c.foodDays ?? 0) < (boatFree ? 18 : 12) && !full;
  c.wantBoat = !!wantBoat(sim);
  c.research = world.buildingsOf('bench').some((b) => b.built) && !!ensureProject(sim);
  // curious settlers poke around the old ruins once the colony is settled and safe
  c.exploreRuins = world.ruins.some((r) => !r.explored && (r.blockedUntil ?? 0) <= sim.tick) && sim.day >= 3 && c.pop >= 3 && (c.foodDays ?? 0) > 2.5 &&
    !sim.raids.some((r) => !r.over) && sim.env.temperature > -5;
  const moods = cols.filter((p) => !p.child);
  c.avgMood = moods.length ? moods.reduce((s, p) => s + p.mood, 0) / moods.length : 50;
  c.beds = bedsFor(world);
  husbandryNeeds(sim);
}

/** Choose and place a new project. Called every few game hours. */
export function planProjects(sim) {
  const { world } = sim;
  const c = sim.colony;
  if (!c.pop) return;
  const unbuilt = [...world.buildings.values()].filter((b) => !b.built && b.type !== 'grave').length;
  const has = (t, all = true) => world.countBuildings((b) => b.type === t && (all || b.built));

  if (!has('stockpile')) return place(sim, 'stockpile', 0);
  if (!has('campfire')) return place(sim, 'campfire', 1);

  // farms are zones, not construction, so they don't count toward the site limit
  const wantFarm = Math.min(200, c.pop * 12);
  // millet laughs at the drought, so the steppe sows it in place of grain
  const staple = knows(sim, 'cabbage') && (sim.options.biome === 'arid' || sim.farmTilesOf('millet') > 0) ? 'millet' : 'grain';
  if (c.farmTiles < wantFarm && sim.season !== 3) designateFarm(sim, staple);
  else if (c.pop >= 4 && !sim.farmTilesOf('herbs') && sim.season !== 3) designateFarm(sim, 'herbs', 3, 3);
  else if (knows(sim, 'cabbage') && sim.options.biome !== 'arid' && sim.farmTilesOf('cabbage') < Math.min(40, c.pop * 4)) designateFarm(sim, 'cabbage', 4, 3);
  else if (knows(sim, 'weaving') && c.pop >= 4 && sim.farmTilesOf('flax') < Math.min(24, c.pop * 2) && sim.season !== 3) designateFarm(sim, 'flax', 4, 3);
  else if (MODDED.crops.length) {
    // crops that mods bring are sown once the colony knows how and is big enough
    const crop = MODDED.crops.find((id) => {
      const d = CROPS[id];
      return (!d.tech || knows(sim, d.tech)) && c.pop >= (d.plan.pop ?? 1) && (sim.season !== 3 || d.hardy) && sim.farmTilesOf(id) < Math.min(d.plan.tiles ?? 20, c.pop * 3);
    });
    if (crop) designateFarm(sim, crop, 4, 3);
  }

  // a full yard chokes everything (nothing can be mined or stored); a new one costs nothing
  if (world.storageFree() < 25 && has('stockpile') < 4) return place(sim, 'stockpile', 0);

  if (unbuilt >= 2) return;
  const beds = c.beds;
  if (beds < c.pop && world.countBuildings((b) => b.type === 'hut' && !b.built) === 0) return place(sim, 'hut', 2);
  if (world.storedTotal() > world.storageCapacity() * 0.75 && !world.countBuildings((b) => b.type === 'storehouse' && !b.built)) {
    return place(sim, 'storehouse', 3);
  }
  if (c.pop >= 3 && !has('shrine') && avgFaith(sim) > 20) return place(sim, 'shrine', 4);
  if (c.pop >= 4 && !has('kitchen')) return place(sim, 'kitchen', 4);
  if (c.pop >= 4 && !has('storehouse')) return place(sim, 'storehouse', 5);
  if (c.pop >= 5 && !has('workshop')) return place(sim, 'workshop', 5);
  if (c.pop >= 6 && !has('infirmary')) return place(sim, 'infirmary', 5);
  if (c.pop >= 10 && has('shrine') < 2 && avgFaith(sim) > 50) return place(sim, 'shrine', 6);
  if (c.pop >= 9 && has('campfire') < 2) return place(sim, 'campfire', 6);
  // temples rise as faith deepens and the age allows; a scenario of ascension pushes harder
  const zeal = sim.options.scenario === 'ascension' ? 10 : 0;
  if (eraOf(sim) >= 1 && has('shrine') && !has('temple') && c.pop >= 6 - zeal / 5 && avgFaith(sim) > 45 - zeal) return place(sim, 'temple', 6);
  if (eraOf(sim) >= 2 && has('temple') && !has('greattemple') && c.pop >= 8 - zeal / 5 && avgFaith(sim) > 55 - zeal) return place(sim, 'greattemple', 7);
  // the wonders of the late game, one at a time (wonders.js)
  const wonder = nextWonder(sim);
  if (wonder && canBegin(sim, wonder) && (BUILDINGS[wonder].coastal ? placeOnShore(sim, wonder, 7) : place(sim, wonder, 7))) return;
  // knowledge and the buildings it unlocks
  if (c.pop >= 4 && !has('bench') && has('kitchen')) return place(sim, 'bench', 5);
  if (knows(sim, 'baking') && !has('bakery')) return place(sim, 'bakery', 4);
  if (knows(sim, 'wells') && has('well') < (c.pop >= 10 ? 2 : 1)) return place(sim, 'well', 5);
  if (knows(sim, 'bronze') && !has('smithy')) return place(sim, 'smithy', 5);
  if (knows(sim, 'tavern') && !has('tavern') && c.pop >= 5) return place(sim, 'tavern', 6);
  if (knows(sim, 'masonry') && beds < c.pop + 2 && world.inventory.stone >= 30) return place(sim, 'house', 3);
  // husbandry, cloth and trade
  if (wantPen(sim)) return place(sim, 'pen', 6);
  if (knows(sim, 'weaving') && !has('loom') && c.pop >= 4) return place(sim, 'loom', 6);
  if (knows(sim, 'trade') && !has('market') && c.pop >= 4) return place(sim, 'market', 6);
  // the harbour: a dock for the boats, a second once the colony is large, and a lighthouse
  if (knows(sim, 'boats') && hasCoast(sim) && has('dock') < (c.pop >= 14 ? 2 : 1) && world.inventory.wood >= 30 && placeOnShore(sim, 'dock', 5)) return;
  if (knows(sim, 'navigation') && has('dock') && !has('lighthouse') && world.inventory.stone >= 30 && placeOnShore(sim, 'lighthouse', 6)) return;
  // buildings that mods bring, once they are known and the colony is big enough
  for (const id of MODDED.buildings) {
    const d = BUILDINGS[id];
    const plan = d.plan;
    if ((d.tech && !knows(sim, d.tech)) || (d.era && eraOf(sim) < d.era) || c.pop < (plan.pop ?? 1) || has(id) >= (plan.max ?? 1)) continue;
    if (!Object.entries(d.cost).every(([k, n]) => world.inventory[k] >= n * 0.5)) continue;
    if (place(sim, id, plan.priority ?? 6)) return;
  }
  // a wall, once the colony has resolved to build one
  if (planWalls(sim)) return;
  // defences, once the colony has learned that raiders come
  if ((sim.stats.raids ?? 0) > 0 && c.pop >= 4) {
    if (!has('watchtower') && world.inventory.wood >= 25) return placeTower(sim);
    if (has('barricade') < Math.min(10, 2 + c.pop) && world.inventory.wood >= 20) return placeBarricades(sim);
  }
  // a spare hut lets the colony grow
  if (beds < c.pop + 2 && c.pop >= 4 && world.inventory.wood > 60) return place(sim, 'hut', 7);
}

/** Docks and lighthouses stand on the shore of open water. */
function placeOnShore(sim, type, priority) {
  const spot = findDockSite(sim, type);
  if (!spot) return null;
  const b = sim.world.placeBuilding(type, spot.x, spot.y, false);
  b.priority = priority;
  sim.log(`The settlers have begun ${an(BUILDINGS[type].name.toLowerCase())} on the shore.`, 'info');
  return b;
}

/** A watchtower on the side raiders last came from. */
function placeTower(sim) {
  const { world } = sim;
  const { x: cx, y: cy } = world.center;
  const from = sim.lastRaidFrom ?? { x: cx + 10, y: cy };
  const ang = Math.atan2(from.y - cy, from.x - cx);
  for (let r = 6; r < 14; r++) {
    for (let k = 0; k < 7; k++) {
      const a = ang + (k - 3) * 0.25;
      const x = Math.round(cx + Math.cos(a) * r) - 1, y = Math.round(cy + Math.sin(a) * r) - 1;
      if (world.canPlace('watchtower', x, y, 1)) {
        const b = world.placeBuilding('watchtower', x, y, false);
        b.priority = 4;
        sim.log('The settlers have begun a watchtower.', 'info');
        return b;
      }
    }
  }
  return place(sim, 'watchtower', 5);
}

/** A short line of barricades, every other tile, across the approach raiders last used. */
function placeBarricades(sim) {
  const { world } = sim;
  const { x: cx, y: cy } = world.center;
  const from = sim.lastRaidFrom ?? { x: cx + 10, y: cy };
  const ang = Math.atan2(from.y - cy, from.x - cx);
  let placed = 0;
  for (const r of [8, 9, 7]) {
    for (let k = -4; k <= 4 && placed < 3; k += 2) {
      const a = ang + k * 0.11;
      const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
      if (!world.inBounds(x, y) || !world.canPlace('barricade', x, y, 0) || world.farm[world.idx(x, y)]) continue;
      // keep gaps so the line never walls anyone in
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = world.inBounds(x + dx, y + dy) ? world.buildingAt[world.idx(x + dx, y + dy)] : -1;
        if (j >= 0 && world.buildings.get(j)?.type === 'barricade') near = true;
      }
      if (near) continue;
      const b = world.placeBuilding('barricade', x, y, false);
      b.priority = 6;
      placed++;
    }
    if (placed) break;
  }
  if (placed) sim.log(`The settlers are raising barricades against raiders.`, 'info');
  return placed;
}

function avgFaith(sim) {
  const cols = sim.world.colonists();
  return cols.length ? cols.reduce((s, p) => s + p.faith, 0) / cols.length : 0;
}

export function findSpot(sim, type, maxR = 26) {
  const { world } = sim;
  const { x: cx, y: cy } = world.center;
  const d = BUILDINGS[type];
  const margin = type === 'campfire' || type === 'grave' ? 0 : 1;
  for (let r = type === 'stockpile' || type === 'campfire' ? 0 : 2; r < maxR; r++) {
    const cands = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx - (d.w >> 1), y = cy + dy - (d.h >> 1);
        if (world.canPlace(type, x, y, margin)) cands.push({ x, y });
      }
    }
    if (cands.length) return sim.rng.pick(cands);
  }
  return null;
}

function place(sim, type, priority) {
  const spot = findSpot(sim, type);
  if (!spot) return null;
  const b = sim.world.placeBuilding(type, spot.x, spot.y, false);
  b.priority = priority;
  if (BUILDINGS[type].work <= 30 && !Object.keys(BUILDINGS[type].cost).length) {
    // trivial: zones like the stockpile are marked out instantly
    b.built = true;
    b.progress = BUILDINGS[type].work;
    b.hp = 100;
    sim.onBuilt(b, true);
  } else {
    sim.log(`The settlers have begun ${an(BUILDINGS[type].name.toLowerCase())}.`, 'info');
  }
  return b;
}

function designateFarm(sim, crop, fw = 5, fh = 4) {
  const { world } = sim;
  const { x: cx, y: cy } = world.center;
  const cropId = CROP_IDS.indexOf(crop);
  const nearWater = knows(sim, 'irrigation') || sim.options.biome === 'arid';
  let best = null, bestScore = -Infinity;
  for (let k = 0; k < 160; k++) {
    const r = 4 + Math.floor(k / 8);
    const x = cx + sim.rng.int(-r, r) - (fw >> 1), y = cy + sim.rng.int(-r, r) - (fh >> 1);
    let ok = true, score = 0;
    for (let yy = y - 1; yy < y + fh + 1 && ok; yy++) {
      for (let xx = x - 1; xx < x + fw + 1 && ok; xx++) {
        if (!world.inBounds(xx, yy)) { ok = false; break; }
        const i = world.idx(xx, yy);
        const inside = xx >= x && yy >= y && xx < x + fw && yy < y + fh;
        if (inside) {
          const t = world.terrain[i];
          if (!TERRAIN[t].buildable || world.buildingAt[i] >= 0 || world.farm[i]) ok = false;
          score += TERRAIN[t].fert;
          if (nearWater && sim.world.irrigated && nearWaterAt(world, xx, yy)) score += 0.1;
          if (world.plant[i] === P.TREE) score -= 0.5;
        } else if (world.buildingAt[i] >= 0) ok = false;
      }
    }
    if (!ok) continue;
    score -= Math.hypot(x - cx, y - cy) * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  if (!best) return;
  for (let yy = best.y; yy < best.y + fh; yy++) {
    for (let xx = best.x; xx < best.x + fw; xx++) {
      const i = world.idx(xx, yy);
      world.farm[i] = cropId;
      sim.farmTiles.add(i);
      if (world.plant[i] === P.TREE) world.marks.add(i);
      else if (world.plant[i] === P.BUSH) world.setPlant(i, P.NONE);
      world.dirty.add(i);
    }
  }
}

export function chooseGraveyard(sim) {
  const { world } = sim;
  const { x: cx, y: cy } = world.center;
  for (let k = 0; k < 200; k++) {
    const ang = sim.rng.range(0, Math.PI * 2);
    const dist = sim.rng.range(11, 16);
    const x = Math.round(cx + Math.cos(ang) * dist), y = Math.round(cy + Math.sin(ang) * dist);
    let ok = true;
    for (let dy = 0; dy < 4 && ok; dy++) for (let dx = 0; dx < 6 && ok; dx++) {
      if (!world.inBounds(x + dx, y + dy)) ok = false;
      else if (!world.buildable(world.idx(x + dx, y + dy))) ok = false;
    }
    if (ok) return { x, y };
  }
  return { x: cx + 12, y: cy + 8 };
}


/** Water within three tiles: a field there can be irrigated quickly. */
function nearWaterAt(world, x, y) {
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (!world.inBounds(x + dx, y + dy)) continue;
      if (world.terrain[world.idx(x + dx, y + dy)] <= T.WATER) return true;
    }
  }
  return false;
}
