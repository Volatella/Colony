// Husbandry and the textile chain: taming wild goats and wolves, pens, milk and eggs, breeding,
// winter fodder; the loom (flax into cloth) and irrigation ditches that carry water to the fields.
import { BUILDINGS, SPECIES, T, TICKS_PER_DAY, TICKS_PER_HOUR } from './defs.js';
import { makeJob, cheb, hereOf, nearestBuilding, nearestStorage, randomNearbyTile, takeFromStorageToils, RUNNING } from './jobs.js';
import { makeAnimal, addThought } from './pawn.js';
import { knows } from './tech.js';
import { an } from './text.js';

/** Farm animals: what they give and how they breed. Wolves can be tamed as guard dogs. */
export const LIVESTOCK = {
  goat: { product: 'milk', qty: 2, every: 1, breed: 0.12, fodder: 0.5 },
  chicken: { product: 'eggs', qty: 1, every: 1, breed: 0.2, fodder: 0.2 },
};
export const PEN_CAPACITY = 8;

export function isLivestock(a) {
  return !!a && a.tamed && !a.dead && !a.left && !!LIVESTOCK[a.species];
}
export function isDog(a) {
  return !!a && a.tamed && !a.dead && !a.left && a.species === 'wolf';
}

export function livestock(world) {
  return world.pawns.filter(isLivestock);
}
export function dogs(world) {
  return world.pawns.filter(isDog);
}
export function pens(world) {
  return world.buildingsOf('pen').filter((b) => b.built);
}
export function penCapacity(world) {
  return pens(world).length * PEN_CAPACITY;
}

/** Make an animal the colony's own. */
export function tame(sim, a, by = null, count = true) {
  a.tamed = true;
  a.manhunter = false;
  a.leaving = false;
  a.alarmUntil = 0;
  a.tamedBy = by?.id ?? null;
  a.name = a.species === 'wolf' ? 'Tame wolf' : SPECIES[a.species].name;
  a.needs.food = Math.max(a.needs.food, 0.6);
  a.job = null;
  a.path = null;
  const pen = pens(sim.world)[0];
  a.home = pen ? penCenter(pen) : { ...sim.world.center };
  if (count) sim.stats.tamed = (sim.stats.tamed ?? 0) + 1;
}

/** Buy or receive farm animals: they arrive already tame. */
export function addLivestock(sim, species, n, x, y) {
  const { world } = sim;
  let made = 0;
  for (let k = 0; k < n; k++) {
    const t = sim.findNear(x ?? world.center.x, y ?? world.center.y, 3);
    const a = makeAnimal(sim, species, world.tx(t), world.ty(t));
    world.addPawn(a);
    tame(sim, a, null, false);
    made++;
  }
  return made;
}

function penCenter(b) {
  return { x: b.x + (b.w >> 1), y: b.y + (b.h >> 1) };
}

// ------------------------------------------------------------------ colony needs

export function husbandryNeeds(sim) {
  const { world } = sim;
  const c = sim.colony;
  const stock = livestock(world);
  const cap = penCapacity(world);
  c.livestock = stock.length;
  c.dogs = dogs(world).length;
  c.penCap = cap;
  // nobody chases goats through a blizzard or with raiders about
  const calm = !sim.raids.some((r) => !r.over);
  const mild = sim.env.temperature > 0 && sim.env.temperature < 32;
  const safe = calm && mild && c.pop >= 3 && (c.foodDays ?? 0) > 2;
  c.wantTame = safe && ((cap > stock.length && countWild(world, 'goat') > 0) || (wantsDog(sim) && countWild(world, 'wolf') > 0));
  c.wantProduce = calm && stock.some((a) => a.produce > 0) || pens(world).some((b) => (b.eggs ?? 0) > 0);
  c.wantIrrigate = calm && mild && knows(sim, 'irrigation') && irrigable(sim) != null;
  c.wantCloth = world.buildingsOf('loom').some((b) => b.built) && (world.inventory.flax ?? 0) >= 3 && (world.inventory.cloth ?? 0) < c.pop * 2 + 4;
}

function countWild(world, species) {
  let n = 0;
  for (const a of world.pawns) if (a.species === species && !a.tamed && !a.dead && !a.left && !a.leaving && !a.manhunter) n++;
  return n;
}

/** A colony of six or more, with meat to spare, takes on a guard dog or two. */
function wantsDog(sim) {
  const c = sim.colony;
  return (c.dogs ?? 0) < Math.min(2, Math.floor((c.pop ?? 0) / 5)) && (c.pop ?? 0) >= 6 && sim.day >= 5 && (sim.world.inventory.meat ?? 0) >= 8 && (c.foodDays ?? 0) > 6;
}

// ------------------------------------------------------------------ jobs

/** Approach a wild goat or wolf and win it over. Wolves must be bribed with meat. */
export function jobTame(sim, p) {
  const { world } = sim;
  if (p.child) return null;
  const c = sim.colony;
  const center = world.center;
  const wantDog = wantsDog(sim) && p.skills.farming >= 4;
  const wantGoat = penCapacity(world) > livestock(world).length;
  let best = null, bd = 34;
  for (const a of world.pawns) {
    if (a.dead || a.left || a.leaving || a.tamed || a.manhunter || a.kind !== 'animal') continue;
    if (!((a.species === 'goat' && wantGoat) || (a.species === 'wolf' && wantDog))) continue;
    if (world.isReserved('tame:' + a.id, p.id) || (a.tameRefused ?? 0) > sim.tick) continue;
    const d = cheb(a.x, a.y, center.x, center.y);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  if (!best) return null;
  const a = best;
  const wolf = a.species === 'wolf';
  const toils = [];
  if (wolf) {
    const storage = nearestStorage(world, p);
    if (!storage) return null;
    toils.push(...takeFromStorageToils(sim, p, storage, 'meat', 2));
  }
  world.reserve('tame:' + a.id, p.id);
  a.calmUntil = sim.tick + 6 * TICKS_PER_HOUR;
  toils.push(
    { k: 'gotoPawn', target: a.id, range: 1, timeout: 900 },
    {
      k: 'work', ticks: wolf ? 150 : 90, skill: 'farming',
      done: () => {
        if (a.dead || a.tamed) return false;
        if (wolf) p.carry = null; // the meat is offered
        const f = p.skills.farming;
        const chance = wolf ? 0.12 + f * 0.035 : 0.3 + f * 0.05;
        if (sim.rng.chance(Math.min(0.9, chance))) {
          tame(sim, a, p);
          addThought(sim, p, 'tamedAnimal');
          sim.log(`${p.first} has tamed ${an(SPECIES[a.species].name.toLowerCase())}${wolf ? '. It will guard the colony' : ''}.`, 'good', p.id);
        } else {
          a.tameRefused = sim.tick + (wolf ? 2 : 1) * TICKS_PER_DAY;
          if (wolf && sim.rng.chance(0.15)) {
            a.alarmUntil = sim.tick + 240;
            a.alarmedBy = p.id;
            a.manhunter = true;
            a.manhunterUntil = sim.tick + 6 * TICKS_PER_HOUR;
            sim.log(`The wolf ${p.first} tried to tame turns on them!`, 'bad', p.id);
          }
        }
      },
    },
  );
  return makeJob('tame', `Taming ${an(SPECIES[a.species].name.toLowerCase())}`, toils, { targetPawn: a.id });
}

/** Milk the goats and gather eggs from the pens. */
export function jobProduce(sim, p) {
  const { world } = sim;
  if (world.storageFree() < 3) return null;
  const goat = livestock(world).filter((a) => a.produce > 0 && !world.isReserved('milk:' + a.id, p.id))
    .sort((a, b) => cheb(p.x, p.y, a.x, a.y) - cheb(p.x, p.y, b.x, b.y))[0];
  if (goat) {
    world.reserve('milk:' + goat.id, p.id);
    return makeJob('milk', `Milking ${an(goat.name.toLowerCase())}`, [
      { k: 'gotoPawn', target: goat.id, range: 1, timeout: 900 },
      {
        k: 'work', ticks: 40, skill: 'farming',
        done: () => {
          if (!goat.produce) return false;
          p.carry = { type: 'milk', qty: goat.produce };
          goat.produce = 0;
        },
      },
      { k: 'deliver' },
    ]);
  }
  const pen = nearestBuilding(world, p, (b) => b.built && b.type === 'pen' && (b.eggs ?? 0) > 0 && !world.isReserved('eggs:' + b.id, p.id));
  if (!pen) return null;
  world.reserve('eggs:' + pen.id, p.id);
  return makeJob('eggs', 'Gathering eggs', [
    { k: 'goto', tile: world.idx(pen.x + (pen.w >> 1), pen.y + (pen.h >> 1)) },
    {
      k: 'work', ticks: 25, skill: 'farming',
      done: () => {
        if (!pen.eggs) return false;
        p.carry = { type: 'eggs', qty: pen.eggs };
        pen.eggs = 0;
      },
    },
    { k: 'deliver' },
  ]);
}

/** Weave flax into cloth at the loom. */
export function jobWeave(sim, p) {
  const { world } = sim;
  if ((world.inventory.flax ?? 0) < 3) return null;
  const loom = nearestBuilding(world, p, (b) => b.built && b.type === 'loom' && !world.isReserved('loom:' + b.id, p.id));
  const storage = nearestStorage(world, p);
  if (!loom || !storage) return null;
  world.reserve('loom:' + loom.id, p.id);
  const batch = Math.min(9, world.inventory.flax - (world.inventory.flax % 3));
  return makeJob('weave', 'Weaving cloth', [
    ...takeFromStorageToils(sim, p, storage, 'flax', batch),
    { k: 'goto', tile: world.entrance(loom), adj: true },
    {
      k: 'work', ticks: 40 * batch, skill: 'crafting',
      done: () => {
        if (!p.carry || p.carry.type !== 'flax') return false;
        p.carry = { type: 'cloth', qty: Math.floor(p.carry.qty / 3) + (p.skills.crafting >= 8 && sim.rng.chance(0.3) ? 1 : 0) };
      },
    },
    { k: 'deliver' },
  ]);
}

/** Is this tile a source of water for a ditch: open water, a well, or a ditch already dug? */
function watered(world, x, y) {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (!world.inBounds(nx, ny)) continue;
      const j = world.idx(nx, ny);
      const t = world.terrain[j];
      if (t === T.WATER || t === T.DEEP || world.irrigated[j]) return true;
      const b = world.buildingAt[j] >= 0 ? world.buildings.get(world.buildingAt[j]) : null;
      if (b && b.built && b.type === 'well') return true;
    }
  }
  return false;
}

/** A field tile that a ditch can reach next. */
export function irrigable(sim, near = null) {
  const { world } = sim;
  let best = null, bd = Infinity;
  for (const i of sim.farmTiles) {
    if (world.irrigated[i] || world.isReserved('ditch:' + i)) continue;
    const x = world.tx(i), y = world.ty(i);
    if (!watered(world, x, y)) continue;
    const d = near ? cheb(near.x, near.y, x, y) : 0;
    if (d < bd) {
      bd = d;
      best = i;
      if (!near) break;
    }
  }
  return best;
}

/** Dig an irrigation ditch along a field. Water creeps tile by tile from the river or a well. */
export function jobIrrigate(sim, p) {
  const { world } = sim;
  const i = irrigable(sim, p);
  if (i == null) return null;
  world.reserve('ditch:' + i, p.id);
  return makeJob('irrigate', 'Digging an irrigation ditch', [
    { k: 'goto', tile: i, adj: true },
    {
      k: 'work', ticks: 60, skill: 'farming',
      done: () => {
        world.irrigated[i] = 1;
        world.dirty.add(i);
        sim.stats.ditches = (sim.stats.ditches ?? 0) + 1;
      },
    },
  ]);
}

// ------------------------------------------------------------------ the animals' own minds

/** What a tame animal does: guard dogs defend, livestock graze in their pen. */
export function tameAnimalJob(sim, a) {
  const { world, rng } = sim;
  if (isDog(a)) {
    // guard dogs go for raiders, manhunters and wild wolves near the colony
    let foe = null, bd = 13;
    for (const o of world.pawns) {
      if (o.dead || o.downed || o.left || o.id === a.id) continue;
      const hostile = (o.faction === 'raiders' && !o.retreating) || (o.kind === 'animal' && (o.manhunter || (o.species === 'wolf' && !o.tamed && cheb(o.x, o.y, world.center.x, world.center.y) < 14)) && !o.tamed);
      if (!hostile) continue;
      const d = cheb(a.x, a.y, o.x, o.y);
      if (d < bd) {
        bd = d;
        foe = o;
      }
    }
    if (foe) return makeJob('fight', 'Defending the colony', [{ k: 'attack', target: foe.id, range: 1, timeout: 400 }], { combat: true });
    // a hungry dog eats scraps from the stores, if the people have enough
    if (a.needs.food < 0.4 && (world.inventory.meat ?? 0) > 0 && (sim.colony.foodDays ?? 0) > 3) {
      world.inventory.meat--;
      a.needs.food = Math.min(1, a.needs.food + 0.5);
    }
    // otherwise trot after a settler
    const cols = world.colonists(false);
    const friend = cols.find((p) => p.id === a.tamedBy) ?? cols[0];
    a.home = friend ? { x: friend.x, y: friend.y } : { ...world.center };
  } else {
    const pen = pens(world).sort((x, y) => cheb(a.x, a.y, x.x, x.y) - cheb(a.x, a.y, y.x, y.y))[0];
    a.home = pen ? penCenter(pen) : a.home ?? { ...world.center };
    // flee wild predators, never people
    const scare = world.pawnsNear(a.x, a.y, 4, (o) => (o.species === 'wolf' && !o.tamed) || o.faction === 'raiders');
    if (scare.length) {
      const t = randomNearbyTile(sim, a.x + Math.sign(a.x - scare[0].x) * 5, a.y + Math.sign(a.y - scare[0].y) * 5, 2);
      if (t != null) return makeJob('flee', 'Fleeing', [{ k: 'goto', tile: t, maxNodes: 800 }]);
    }
  }
  const pen = !isDog(a) && pens(world).find((b) => cheb(b.x + 1, b.y + 1, a.home.x, a.home.y) <= 2);
  const r = pen ? (pen.w >> 1) - 1 : isDog(a) ? 3 : 5;
  const tile = randomNearbyTile(sim, a.home.x + rng.int(-r, r), a.home.y + rng.int(-r, r), Math.max(1, r));
  if (tile == null) return makeJob('idle', 'Resting', [{ k: 'work', ticks: 60 }]);
  return makeJob('graze', isDog(a) ? 'Following' : 'Grazing', [
    { k: 'goto', tile, maxNodes: 1500 },
    {
      k: 'work', ticks: rng.int(60, 200),
      onTick: () => {
        const t = world.terrain[hereOf(world, a)];
        if (!isDog(a) && (t === T.GRASS || t === T.SOIL) && world.snowLevel < 0.5) a.needs.food = Math.min(1, a.needs.food + 0.002);
        return RUNNING;
      },
    },
  ]);
}

// ------------------------------------------------------------------ daily round

export function dailyHusbandry(sim) {
  const { world, rng } = sim;
  const stock = livestock(world);
  const winter = sim.season === 3 || world.snowLevel > 0.5;
  // winter fodder: grain and cabbage from the stores; hungry animals give nothing
  for (const a of stock) {
    const L = LIVESTOCK[a.species];
    let fed = !winter && a.needs.food > 0.2;
    // people come first: no fodder from the stores when the colony itself is short
    if (!fed && (sim.colony.foodDays ?? 0) > 4) {
      for (const f of ['grain', 'cabbage', 'flax']) {
        if ((world.inventory[f] ?? 0) >= 1) {
          if (rng.chance(L.fodder)) world.inventory[f]--;
          fed = true;
          break;
        }
      }
    }
    a.fed = fed;
    if (fed) a.needs.food = Math.min(1, a.needs.food + 0.4);
    if (!fed || a.child) continue;
    if (a.species === 'goat') a.produce = Math.min(6, (a.produce ?? 0) + L.qty);
    else if (a.species === 'chicken') {
      const pen = pens(world).find((b) => cheb(b.x + 1, b.y + 1, a.x, a.y) <= 3);
      if (pen) pen.eggs = Math.min(20, (pen.eggs ?? 0) + L.qty);
    }
  }
  // breeding, in pens, in the warm months
  const cap = penCapacity(world);
  if (!winter && cap > stock.length) {
    for (const species of Object.keys(LIVESTOCK)) {
      const herd = stock.filter((a) => a.species === species && a.fed);
      if (herd.length >= 2 && rng.chance(LIVESTOCK[species].breed * Math.min(3, herd.length / 2))) {
        const parent = rng.pick(herd);
        addLivestock(sim, species, 1, parent.x, parent.y);
        if (rng.chance(0.4)) sim.log(`A ${species === 'goat' ? 'kid' : 'chick'} is born in the pens.`, 'good');
      }
    }
  }
  // in a famine the herd is the larder of last resort
  const c = sim.colony;
  if (stock.length > 2 && (c.foodDays ?? 99) < 1.2) {
    const a = stock.sort((x, y) => (x.produce ?? 0) - (y.produce ?? 0))[0];
    a.dead = true;
    a.left = true;
    world.inventory.meat = (world.inventory.meat ?? 0) + SPECIES[a.species].meat;
    sim.log(`Hunger forces the settlers to slaughter ${an(a.name.toLowerCase())}.`, 'bad');
  }
  // the livestock drift back to a pen built after they were tamed
  const pen = pens(world)[0];
  if (pen) for (const a of stock) if (cheb(a.home?.x ?? 0, a.home?.y ?? 0, pen.x, pen.y) > 20) a.home = penCenter(pen);
}

/** How many settlers it is worth keeping animals for: used by the planner. */
export function wantPen(sim) {
  const { world } = sim;
  const c = sim.colony;
  if (c.pop < 4 || world.inventory.wood < 30) return false;
  const built = world.buildingsOf('pen').length;
  if (!built) return countWild(world, 'goat') > 0 || livestock(world).length > 0;
  return livestock(world).length >= built * PEN_CAPACITY - 1 && built < 3;
}

export { TICKS_PER_DAY, BUILDINGS };
