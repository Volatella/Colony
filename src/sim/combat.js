// Melee and short-range attacks between creatures.
import { SPECIES, BUILDINGS } from './defs.js';
import { damage, gainSkill, addThought } from './pawn.js';
import { an } from './text.js';

export function attack(sim, a, d, dist) {
  const { rng } = sim;
  const sp = SPECIES[a.species];
  const skill = a.skills.combat ?? 3;
  const ranged = dist > 1;
  const bow = ranged && a.gear?.bow;
  let hit = bow ? 0.5 + skill * 0.03 - Math.max(0, dist - 3) * 0.04 : 0.55 + skill * 0.022 - (ranged ? (dist - 1) * 0.07 : 0);
  if (d.downed || d.asleep) hit = 0.95;
  else if (ranged && inCover(sim, d)) hit -= 0.22;
  if (a.mental?.type === 'berserk') hit += 0.1;
  a.attackCd = bow ? 90 : ranged ? 75 : 50;
  sim.effects.push({ type: bow ? 'arrow' : ranged ? 'shot' : 'swing', x: a.x, y: a.y, tx: d.x, ty: d.y, t: 0, life: bow ? 20 : 12 });
  if (a.kind === 'human') gainSkill(a, 'combat', 0.01);
  // the defender notices
  if (d.kind === 'animal') {
    d.alarmedBy = a.id;
    d.alarmUntil = sim.tick + 600;
  }
  if (!rng.chance(hit)) return false;
  let dmg = sp.damage * rng.range(0.7, 1.3) * (1 + skill * 0.035);
  if (bow) dmg = 8 * rng.range(0.7, 1.3) * (1 + skill * 0.045);
  else if (a.gear?.weapon) dmg *= a.faction === 'colony' && sim.tech?.known.includes('iron') ? 1.9 : 1.6;
  if (!ranged && inCover(sim, d) && d.faction === 'colony') dmg *= 0.85;
  // settlers fight harder on home ground
  if (a.faction === 'colony') dmg *= sim.artifacts?.includes('warhorn') ? 1.3 : 1.15;
  if (a.mental?.type === 'berserk') dmg *= 1.3;
  if (a.heirloom && (a.heirloom.gear === 'weapon' || a.heirloom.gear === 'bow')) dmg *= 1.15;
  const kind = a.kind === 'animal' ? 'bite' : bow ? 'arrow' : a.gear?.weapon ? 'cut' : 'blunt';
  const verb = a.kind === 'animal' ? `${an(sp.name.toLowerCase())} attack` : a.faction === d.faction ? `a fight with ${a.first}` : `wounds from ${a.first ?? a.name}`;
  damage(sim, d, dmg, verb, kind, a);
  // raiders lose their nerve when badly hurt
  if (d.faction === 'raiders' && !d.dead && d.hp < d.maxHp * 0.5 && !d.retreating) {
    d.retreating = true;
    if (d.job) sim.endJob(d, 'retreat');
  }
  sim.effects.push({ type: 'hit', x: d.x, y: d.y, t: 0, life: 10 });
  if (d.kind === 'human' && d.faction === 'colony' && a.faction === 'raiders') addThought(sim, d, 'raided');
  return true;
}

/** Whether a creature stands beside a barricade (or inside a watchtower's footprint). */
export function inCover(sim, d) {
  const { world } = sim;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = d.x + dx, y = d.y + dy;
      if (!world.inBounds(x, y)) continue;
      const id = world.buildingAt[world.idx(x, y)];
      if (id < 0) continue;
      const b = world.buildings.get(id);
      if (b && b.built && (BUILDINGS[b.type].cover || BUILDINGS[b.type].tower)) return true;
    }
  }
  return false;
}

/** Watchtowers loose arrows at enemies in range while a settler is close enough to man them. */
export function towerVolley(sim) {
  const { world, rng } = sim;
  for (const b of world.buildingsOf('watchtower')) {
    if (!b.built) continue;
    const cx = b.x + 1, cy = b.y + 1;
    const manned = world.colonists(false).some((p) => !p.child && !p.asleep && Math.max(Math.abs(p.x - cx), Math.abs(p.y - cy)) <= 5);
    if (!manned) continue;
    let target = null, bd = 10;
    for (const o of world.pawns) {
      if (o.dead || o.downed || o.left) continue;
      const hostile = o.faction === 'raiders' || (o.kind === 'animal' && o.manhunter);
      if (!hostile) continue;
      const dd = Math.max(Math.abs(o.x - cx), Math.abs(o.y - cy));
      if (dd < bd) {
        bd = dd;
        target = o;
      }
    }
    if (!target) continue;
    sim.effects.push({ type: 'arrow', x: cx, y: cy - 1, tx: target.x, ty: target.y, t: 0, life: 20 });
    if (rng.chance(0.55 - bd * 0.02)) {
      damage(sim, target, 7 * rng.range(0.8, 1.3), 'an arrow from the watchtower', 'arrow');
      if (target.faction === 'raiders' && !target.dead && target.hp < target.maxHp * 0.5 && !target.retreating) {
        target.retreating = true;
        if (target.job) sim.endJob(target, 'retreat');
      }
    }
  }
}
