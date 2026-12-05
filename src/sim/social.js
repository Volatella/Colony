// Conversations, friendships, rivalries, romance, births and ageing.
import { inheritName, register } from './legacy.js';
import { TRAITS, TICKS_PER_DAY, DAYS_PER_SEASON, SKILLS } from './defs.js';
import { addThought, changeOpinion, opinion, hasTrait, traitVal, makeChild, kill } from './pawn.js';
import { cheb } from './jobs.js';
import { assignBackstory, hasCommandment, breakCommandment } from './society.js';

const CHAT_TOPICS = [
  'the weather', 'the harvest', 'old times', 'the Director', 'the stars', 'a strange dream', 'the stew', 'the wolves',
  'their childhood', 'the future of the colony', 'a bad joke', 'the river',
];

function socialMul(p) {
  return traitVal(p, 'social', 1) * (1 + p.skills.social * 0.03);
}

function canSocialize(p) {
  return !p.dead && !p.downed && !p.asleep && !p.mental && !(p.job && p.job.combat);
}

/** Hourly: some colonists strike up conversations with those nearby. */
export function hourlySocial(sim) {
  const { world, rng } = sim;
  const cols = world.colonists(false);
  for (const p of cols) {
    if (!canSocialize(p) || !rng.chance(0.3)) continue;
    const near = cols.filter((o) => o.id !== p.id && canSocialize(o) && cheb(p.x, p.y, o.x, o.y) <= 7);
    if (!near.length) continue;
    const o = rng.pick(near);
    interact(sim, p, o);
  }
}

function interact(sim, p, o) {
  const { rng } = sim;
  const op = opinion(p, o);
  const abrasive = hasTrait(p, 'abrasive');
  const peace = hasCommandment(sim, 'peace') && !p.cultist;
  const insultChance = (hasTrait(p, 'kind') ? 0 : (abrasive ? 0.22 : 0.03) + (op < -20 ? 0.2 : 0)) * (peace ? 0.35 : 1);
  if (rng.chance(insultChance)) {
    if (peace) breakCommandment(sim, p, 'insulting a neighbour');
    changeOpinion(o, p, -rng.int(5, 10));
    changeOpinion(p, o, -rng.int(0, 2));
    addThought(sim, o, 'insulted');
    sim.effects.push({ type: 'bubble', icon: '!', x: p.x, y: p.y, t: 0, life: 90, color: '#e05050' });
    if (opinion(o, p) < -45 && !hasTrait(o, 'kind') && !o.child && rng.chance(0.3)) {
      sim.log(`${o.first} and ${p.first} came to blows!`, 'bad', o.id);
      p.hp -= rng.range(3, 9);
      o.hp -= rng.range(3, 9);
      p.injuries.push({ kind: 'blunt', sev: 4, tended: false, tick: sim.tick });
      o.injuries.push({ kind: 'blunt', sev: 4, tended: false, tick: sim.tick });
      changeOpinion(o, p, -15);
      changeOpinion(p, o, -15);
    }
    return;
  }
  // romance
  if (!p.child && !o.child && p.age >= 18 && o.age >= 18 && !p.partner && !o.partner && op > 35 && p.gender !== o.gender && rng.chance(0.12)) {
    const accept = opinion(o, p) > 25 && rng.chance(0.3 + opinion(o, p) / 150);
    if (accept) {
      p.partner = o.id;
      o.partner = p.id;
      p.loversSince = o.loversSince = sim.tick;
      changeOpinion(p, o, 15);
      changeOpinion(o, p, 15);
      addThought(sim, p, 'newLove');
      addThought(sim, o, 'newLove');
      sim.effects.push({ type: 'bubble', icon: '♥', x: p.x, y: p.y, t: 0, life: 120, color: '#ff7aa8' });
      sim.log(`${p.first} and ${o.first} have fallen in love.`, 'good', p.id);
    } else {
      addThought(sim, p, 'rejected');
      changeOpinion(p, o, -5);
    }
    return;
  }
  const deep = op > 20 && rng.chance(0.25);
  const gain = (deep ? rng.range(4, 8) : rng.range(0.5, 3.5)) * socialMul(p);
  changeOpinion(p, o, gain);
  changeOpinion(o, p, gain * socialMul(o));
  addThought(sim, p, deep ? 'deepTalk' : 'chat');
  addThought(sim, o, deep ? 'deepTalk' : 'chat');
  p.needs.joy = Math.min(1, p.needs.joy + 0.05);
  o.needs.joy = Math.min(1, o.needs.joy + 0.05);
  if (p.faith > 60 && o.faith < p.faith && rng.chance(0.25)) {
    // preaching
    o.faith = Math.min(100, o.faith + 1.5 * traitVal(o, 'faith', 1));
  }
  p.lastChat = { with: o.id, topic: rng.pick(CHAT_TOPICS), tick: sim.tick };
  sim.effects.push({ type: 'bubble', icon: deep ? '…' : '·', x: p.x, y: p.y, t: 0, life: 60, color: '#e8e0c8' });
}

/** Daily: relationships progress, children are born and grow. */
export function dailySocial(sim) {
  const { world, rng } = sim;
  const cols = world.colonists();
  for (const p of cols) {
    // slow opinion drift toward neutral
    for (const k in p.opinions) p.opinions[k] *= 0.985;
    // proposals
    if (p.partner && !p.spouse) {
      const o = world.getPawn(p.partner);
      if (o && !o.dead && sim.tick - p.loversSince > 4 * TICKS_PER_DAY && opinion(p, o) > 55 && opinion(o, p) > 50 && rng.chance(0.12)) {
        p.spouse = o.spouse = true;
        addThought(sim, p, 'married');
        addThought(sim, o, 'married');
        for (const c of cols) if (c.id !== p.id && c.id !== o.id) addThought(sim, c, 'attendedWedding');
        sim.log(`${p.first} and ${o.first} were married beneath the open sky.`, 'good', p.id);
        sim.effects.push({ type: 'bubble', icon: '♥', x: p.x, y: p.y, t: 0, life: 200, color: '#ffd0e0' });
      }
      if (o && !o.dead && opinion(p, o) < -10 && rng.chance(0.3)) {
        p.partner = o.partner = null;
        p.spouse = o.spouse = false;
        addThought(sim, p, 'heartbroken');
        addThought(sim, o, 'heartbroken');
        sim.log(`${p.first} and ${o.first} have parted ways.`, 'bad', p.id);
      }
    }
    // pregnancy
    if (p.gender === 'f' && p.partner && !p.pregnant && p.age >= 18 && p.age <= 45 && !p.downed) {
      const o = world.getPawn(p.partner);
      const crowd = cols.length >= sim.options.popCap ? 0 : 1;
      const fed = sim.colony.foodDays > 3 ? 1 : 0.3;
      if (o && !o.dead && rng.chance(0.045 * crowd * fed * (sim.director.fertility ?? 1))) {
        p.pregnant = { father: o.id, due: sim.tick + DAYS_PER_SEASON * 1.2 * TICKS_PER_DAY };
        sim.log(`${p.first} is expecting a child with ${o.first}.`, 'good', p.id);
      }
    }
    // growing up: children age one year per season
    if (p.child) {
      p.age += 1 / DAYS_PER_SEASON;
      if (p.age >= 14) comeOfAge(sim, p);
    }
    // old age
    if (p.age > 62 && rng.chance((p.age - 62) * 0.0018)) {
      kill(sim, p, 'old age');
    }
  }
  // births
  for (const p of cols) {
    if (p.pregnant && sim.tick >= p.pregnant.due && !p.dead) birth(sim, p);
  }
}

function birth(sim, mother) {
  const { world } = sim;
  const father = world.getPawn(mother.pregnant.father);
  mother.pregnant = null;
  const child = makeChild(sim, mother.x, mother.y, mother, father);
  inheritName(sim, child, mother, father);
  world.addPawn(child);
  register(sim, child);
  sim.stats.births++;
  addThought(sim, mother, 'ownBaby');
  if (father && !father.dead) addThought(sim, father, 'ownBaby');
  for (const c of world.colonists()) if (c !== mother && c !== father && c !== child) addThought(sim, c, 'newBaby');
  changeOpinion(mother, child, 60);
  changeOpinion(child, mother, 60);
  if (father) {
    changeOpinion(father, child, 55);
    changeOpinion(child, father, 55);
  }
  sim.log(`${mother.first} gave birth to ${child.gender === 'f' ? 'a daughter' : 'a son'}, ${child.first}.`, 'birth', child.id);
}

function comeOfAge(sim, p) {
  const { rng } = sim;
  p.child = false;
  p.age = 14;
  const keys = Object.keys(TRAITS);
  p.traits = [rng.pick(keys)];
  for (const s of SKILLS) p.skills[s] = Math.max(p.skills[s], rng.int(0, 5));
  p.skills[rng.pick(SKILLS)] += rng.int(3, 6);
  assignBackstory(rng, p, false);
  sim.log(`${p.first} has come of age and joins the work of the colony.`, 'good', p.id);
}
