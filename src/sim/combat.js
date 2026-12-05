// Melee and short-range attacks between creatures.
import { SPECIES } from './defs.js';
import { damage, gainSkill, addThought } from './pawn.js';

export function attack(sim, a, d, dist) {
  const { rng } = sim;
  const sp = SPECIES[a.species];
  const skill = a.skills.combat ?? 3;
  const ranged = dist > 1;
  let hit = 0.55 + skill * 0.022 - (ranged ? (dist - 1) * 0.07 : 0);
  if (d.downed || d.asleep) hit = 0.95;
  if (a.mental?.type === 'berserk') hit += 0.1;
  a.attackCd = ranged ? 75 : 50;
  sim.effects.push({ type: ranged ? 'shot' : 'swing', x: a.x, y: a.y, tx: d.x, ty: d.y, t: 0, life: 12 });
  if (a.kind === 'human') gainSkill(a, 'combat', 0.01);
  // the defender notices
  if (d.kind === 'animal') {
    d.alarmedBy = a.id;
    d.alarmUntil = sim.tick + 600;
  }
  if (!rng.chance(hit)) return false;
  let dmg = sp.damage * rng.range(0.7, 1.3) * (1 + skill * 0.035);
  if (a.gear?.weapon) dmg *= 1.6;
  // settlers fight harder on home ground
  if (a.faction === 'colony') dmg *= 1.15;
  if (a.mental?.type === 'berserk') dmg *= 1.3;
  const kind = a.kind === 'animal' ? 'bite' : a.gear?.weapon ? 'cut' : 'blunt';
  const verb = a.kind === 'animal' ? `a ${sp.name.toLowerCase()} attack` : a.faction === d.faction ? `a fight with ${a.first}` : `wounds from ${a.first ?? a.name}`;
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
