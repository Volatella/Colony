// The Director's own journey: divine domains that grow with use, faith milestones, temples,
// scenarios with goals, and achievements.
import { DAYS_PER_YEAR, TICKS_PER_DAY, BUILDINGS, ARTIFACTS, ITEMS } from './defs.js';
import { eraOf, ERAS } from './tech.js';
import { POWERS } from './powers.js';

// ------------------------------------------------------------------ domains

/** XP needed for each domain level (I, II, III). */
export const DOMAIN_XP = [0, 60, 200];
export const ROMAN = ['', 'I', 'II', 'III'];

/** Powers that must be earned. Anything not listed is tier 1 (available from the start). */
export const POWER_TIER = {
  mend: 2, callallies: 2, resurrect: 3,
  fertile: 2, flood: 2, unearth: 2,
  meteor: 2, plague: 2, tornado: 2, enmity: 2, darkage: 2, bigraid: 3, quake: 3, eruption: 3, beast: 3,
  turncoat: 2, revelation: 2, madness: 2, fertility: 2, exodus: 2,
  squall: 2, leviathan: 3,
};

/** Powers a scenario forbids. */
const BANNED = { ruin: ['smite', 'lightning', 'meteor'] };

export function makeDomains() {
  return { grace: { xp: 0 }, nature: { xp: 0 }, wrath: { xp: 0 }, fate: { xp: 0 } };
}

export function tierOf(power) {
  return POWER_TIER[power.id] ?? 1;
}

export function domainLevel(sim, cat) {
  const xp = sim.director.domains?.[cat]?.xp ?? 0;
  let lvl = 1;
  for (let k = 1; k < DOMAIN_XP.length; k++) if (xp >= DOMAIN_XP[k]) lvl = k + 1;
  return lvl;
}

/** Why a power cannot be used yet, or null if it can. */
export function lockReason(sim, power) {
  if ((BANNED[sim.options.scenario] ?? SCENARIOS[sim.options.scenario]?.banned)?.includes(power.id)) return 'Forbidden in this scenario.';
  if (sim.director.unlimited) return null;
  const tier = tierOf(power);
  if (domainLevel(sim, power.cat) >= tier) return null;
  const need = DOMAIN_XP[tier - 1] - (sim.director.domains?.[power.cat]?.xp ?? 0);
  const name = power.cat[0].toUpperCase() + power.cat.slice(1);
  return `Unlocks at ${name} ${ROMAN[tier]} (${Math.ceil(need)} more ${name} to spend).`;
}

/** Spending Favor in a domain deepens it; new powers are announced. */
export function gainDomain(sim, cat, xp, powers = null) {
  const d = sim.director;
  if (!d.domains) d.domains = makeDomains();
  const before = domainLevel(sim, cat);
  d.domains[cat].xp += xp;
  const after = domainLevel(sim, cat);
  if (after > before) {
    const name = cat[0].toUpperCase() + cat.slice(1);
    const fresh = (powers ?? []).filter((p) => p.cat === cat && tierOf(p) === after).map((p) => p.name);
    sim.log(`Your dominion over ${name} deepens to ${ROMAN[after]}.${fresh.length ? ` New powers: ${fresh.join(', ')}.` : ''}`, 'divine');
  }
}

// ------------------------------------------------------------------ faith & temples

export const FAITH_MILESTONES = [
  { at: 40, name: 'Belief', text: 'The settlers speak of you openly now. Your reach grows.' },
  { at: 60, name: 'Devotion', text: 'Faith runs deep in the colony. Prayers rise like smoke, and you grow stronger.' },
  { at: 80, name: 'Zeal', text: 'The colony burns with zeal. Your name is on every tongue.' },
];

export function avgFaith(sim) {
  const cols = sim.world.colonists().filter((p) => !p.child && !p.cultist);
  return cols.length ? cols.reduce((s, p) => s + p.faith, 0) / cols.length : 0;
}

/** The finest place of worship the colony has built, and how strongly it amplifies prayer. */
export function bestTemple(sim) {
  const { world } = sim;
  for (const type of ['greattemple', 'temple', 'shrine']) {
    const b = world.buildingsOf(type)[0];
    if (b) return { b, mult: BUILDINGS[type].worshipMult ?? 1, type };
  }
  return null;
}

export function favorCap(sim) {
  const { world } = sim;
  const d = sim.director;
  return 100 + 30 * world.buildingsOf('shrine').length + 60 * world.buildingsOf('temple').length +
    150 * world.buildingsOf('greattemple').length + 25 * (d.milestones?.length ?? 0);
}

function checkMilestones(sim) {
  const d = sim.director;
  if (!d.milestones) d.milestones = [];
  const f = avgFaith(sim);
  for (const m of FAITH_MILESTONES) {
    if (f >= m.at && !d.milestones.includes(m.at)) {
      d.milestones.push(m.at);
      sim.log(`Faith milestone — ${m.name}. ${m.text} (+25 max Favor)`, 'divine');
      for (const cat of Object.keys(d.domains ?? makeDomains())) gainDomain(sim, cat, 25, POWERS);
    }
  }
}

// ------------------------------------------------------------------ scenarios

export const SCENARIOS = {
  sandbox: { name: 'Free play', icon: '∞', desc: 'No goal. Watch, nurture, test or ruin the colony as you please.' },
  shepherd: {
    name: 'The Shepherd', icon: '✦', desc: 'Guide the colony to 20 settlers and the Iron Age. If every settler dies, you have failed.',
  },
  ascension: {
    name: 'Ascension', icon: '⌂', desc: 'Inspire the settlers to raise a Great Temple and reach an average faith of 80.',
  },
  ruin: {
    name: 'The Adversary', icon: '☠', desc: 'Bring the colony to ruin within two years, without striking anyone down directly: Smite, Lightning and Meteor are forbidden.',
  },
  exodus: {
    name: 'Exodus', icon: '❄', desc: 'The settlers flee to the frozen north. Keep someone alive through three tundra winters.', biome: 'tundra',
  },
  twogods: {
    name: 'Two Gods', icon: '☯', desc: 'Another god walks this land, and two of the settlers already listen to it. Starve it of worship until it leaves. If it holds most of the colony for a year, you have lost them.', rival: true,
  },
};

export function makeGoal(scenario) {
  return { id: scenario ?? 'sandbox', status: 'active', at: null };
}

/** Progress toward the scenario goal: [{label, value, target}] and an overall fraction. */
export function goalProgress(sim) {
  const g = sim.goal;
  const pop = sim.world.colonists().length;
  switch (g?.id) {
    case 'shepherd':
      return [
        { label: 'Settlers', value: pop, target: 20 },
        { label: 'Era', value: eraOf(sim), target: 2, text: ERAS[eraOf(sim)] },
      ];
    case 'ascension':
      return [
        { label: 'Great Temple', value: sim.world.buildingsOf('greattemple').length ? 1 : 0, target: 1, text: sim.world.buildingsOf('greattemple').length ? 'Raised' : sim.world.buildingsOf('greattemple', false).length ? 'Being built' : 'Not begun' },
        { label: 'Average faith', value: Math.round(avgFaith(sim)), target: 80 },
      ];
    case 'ruin':
      return [
        { label: 'Settlers left', value: pop, target: 0, invert: true },
        { label: 'Days left', value: Math.max(0, 2 * DAYS_PER_YEAR - sim.day), target: 0, invert: true, text: `${Math.max(0, 2 * DAYS_PER_YEAR - sim.day)} days` },
      ];
    case 'exodus': {
      const winters = Math.min(3, Math.floor(sim.day / DAYS_PER_YEAR));
      return [
        { label: 'Winters survived', value: winters, target: 3 },
        { label: 'Settlers', value: pop, target: 1 },
      ];
    }
    case 'twogods': {
      const R = sim.rival;
      const adults = sim.world.colonists().filter((p) => !p.child).length;
      const n = R && !R.departed ? sim.world.colonists().filter((p) => p.cultist).length : 0;
      const held = R?.majoritySince != null ? Math.floor((sim.tick - R.majoritySince) / TICKS_PER_DAY) : 0;
      return [
        { label: 'Its followers', value: n, target: 0, invert: true, text: `${n} of ${adults}` },
        { label: 'Its strength', value: Math.round(R && !R.departed ? R.favor : 0), target: 0, invert: true, text: R?.departed ? 'Gone' : `${Math.round(R?.favor ?? 0)} Favor` },
        { label: 'Days it has held the colony', value: held, target: 0, invert: true, text: held ? `${held} of ${DAYS_PER_YEAR}` : 'None' },
      ];
    }
    default:
      return customProgress(sim, SCENARIOS[g?.id]);
  }
}

/** Where the colony stands on one goal of a scenario made in the editor or by a mod. */
export function goalValue(sim, goal) {
  const { world } = sim;
  switch (goal.kind) {
    case 'pop': return world.colonists().length;
    case 'era': return eraOf(sim);
    case 'faith': return Math.round(avgFaith(sim));
    case 'years': return world.colonists().length ? Math.floor(sim.day / DAYS_PER_YEAR) : 0;
    case 'building': return world.buildingsOf(goal.building).length;
    case 'techs': return sim.tech.known.length;
    case 'item': return Math.floor(world.inventory[goal.item] ?? 0);
    default: return 0;
  }
}

function goalLabel(goal) {
  switch (goal.kind) {
    case 'pop': return 'Settlers';
    case 'era': return 'Era';
    case 'faith': return 'Average faith';
    case 'years': return 'Years survived';
    case 'building': return `${BUILDINGS[goal.building]?.name ?? goal.building}s built`;
    case 'techs': return 'Technologies known';
    case 'item': return `${ITEMS[goal.item]?.name ?? goal.item} stored`;
    default: return goal.kind;
  }
}

function customProgress(sim, sc) {
  if (!sc?.goals) return [];
  const rows = sc.goals.map((goal) => {
    const value = goalValue(sim, goal);
    return { label: goalLabel(goal), value: Math.min(value, goal.target), target: goal.target, text: goal.kind === 'era' ? ERAS[value] : undefined };
  });
  if (sc.days) {
    const left = Math.max(0, sc.days - sim.day);
    rows.push({ label: 'Days left', value: left, target: 0, invert: true, text: `${left} days` });
  }
  return rows;
}

function decide(sim, status, text) {
  sim.goal.status = status;
  sim.goal.at = sim.tick;
  sim.log(`${status === 'won' ? 'Victory' : 'Defeat'} — ${text}`, 'divine');
}

/** Checked every hour. */
export function checkGoal(sim) {
  const g = sim.goal;
  if (!g || g.status !== 'active' || g.id === 'sandbox') return;
  const pop = sim.world.colonists().length;
  // a colony only counts as gone once it has stayed empty for a day: a Lost Soul may yet wander in
  if (pop === 0) g.emptySince ??= sim.tick;
  else g.emptySince = null;
  const extinct = pop === 0 && sim.tick - g.emptySince >= TICKS_PER_DAY;
  switch (g.id) {
    case 'shepherd':
      if (pop >= 20 && eraOf(sim) >= 2) decide(sim, 'won', `${sim.colonyName} has grown into a people of twenty in the Iron Age. The Shepherd's work is done.`);
      else if (extinct) decide(sim, 'lost', `the last of ${sim.colonyName} is gone. The flock is lost.`);
      break;
    case 'ascension':
      if (sim.world.buildingsOf('greattemple').length && avgFaith(sim) >= 80) decide(sim, 'won', `the Great Temple stands and every heart is yours. ${sim.colonyName} has ascended.`);
      else if (extinct) decide(sim, 'lost', 'no one is left to raise a temple.');
      break;
    case 'ruin':
      if (extinct) decide(sim, 'won', `${sim.colonyName} is dust. The Adversary is pleased.`);
      else if (sim.day >= 2 * DAYS_PER_YEAR) decide(sim, 'lost', `two years have passed and ${sim.colonyName} endures in spite of you.`);
      break;
    case 'exodus':
      if (extinct) decide(sim, 'lost', 'the north has claimed them all.');
      else if (sim.day >= 3 * DAYS_PER_YEAR) decide(sim, 'won', `three winters have come and gone, and ${sim.colonyName} still stands in the frozen north.`);
      break;
    case 'twogods': {
      const R = sim.rival;
      if (R?.departed && pop > 0) decide(sim, 'won', `${R.name} has left ${sim.colonyName}. There is one god here now.`);
      else if (R?.majoritySince != null && sim.tick - R.majoritySince >= DAYS_PER_YEAR * TICKS_PER_DAY) decide(sim, 'lost', `for a full year most of ${sim.colonyName} has knelt to ${R.name}. They are its people now.`);
      else if (extinct) decide(sim, 'lost', `the last of ${sim.colonyName} is gone, and neither god has a people.`);
      break;
    }
    default: {
      const sc = SCENARIOS[g.id];
      if (!sc?.goals) break;
      if (sc.goals.length && pop > 0 && sc.goals.every((goal) => goalValue(sim, goal) >= goal.target)) decide(sim, 'won', `${sim.colonyName} has done all that ${sc.name} asked of it.`);
      else if (extinct && sc.loseOnExtinct) decide(sim, 'lost', `the last of ${sim.colonyName} is gone.`);
      else if (sc.days && sim.day >= sc.days) {
        if (sc.goals.length) decide(sim, 'lost', `time has run out for ${sc.name}.`);
        else if (pop > 0) decide(sim, 'won', `${sim.colonyName} has endured to the end of ${sc.name}.`);
      }
    }
  }
}

// ------------------------------------------------------------------ achievements

/** Achievements are checked by the UI and kept across games in local storage. */
export const ACHIEVEMENTS = [
  { id: 'firstborn', name: 'New Blood', icon: '✿', desc: 'A child is born in the colony.', check: (s) => s.stats.births >= 1 },
  { id: 'generations', name: 'Generations', icon: '❦', desc: 'Ten children are born in one colony.', check: (s) => s.stats.births >= 10 },
  { id: 'yearone', name: 'First Year', icon: '☼', desc: 'The colony survives its first year.', check: (s) => s.day >= DAYS_PER_YEAR && s.world.colonists().length > 0 },
  { id: 'thriving', name: 'A Thriving People', icon: '☺', desc: 'Twenty settlers live at once.', check: (s) => s.world.colonists().length >= 20 },
  { id: 'iron', name: 'Age of Iron', icon: '⚔', desc: 'The colony enters the Iron Age.', check: (s) => eraOf(s) >= 2 },
  { id: 'zeal', name: 'True Believers', icon: '✧', desc: 'Average faith reaches 80.', check: (s) => (s.director.milestones ?? []).includes(80) },
  { id: 'temple', name: 'Great Works', icon: '⌂', desc: 'The settlers raise a Great Temple.', check: (s) => s.world.buildingsOf('greattemple').length > 0 },
  { id: 'legend', name: 'Monster Slayer', icon: 'Ѫ', desc: 'A legendary beast is slain.', check: (s) => (s.stats.legends ?? 0) >= 1 },
  { id: 'curator', name: 'Curator', icon: '☉', desc: 'Every relic of the old world is found.', check: (s) => Object.keys(ARTIFACTS).every((k) => s.artifacts.includes(k)) },
  { id: 'weathered', name: 'Weathered', icon: '≋', desc: 'The colony lives through five catastrophes.', check: (s) => (s.stats.catastrophes ?? 0) >= 5 && s.world.colonists().length > 0 },
  { id: 'mastery', name: 'Mastery', icon: 'Ⅲ', desc: 'Raise any domain to its third level.', check: (s) => ['grace', 'nature', 'wrath', 'fate'].some((c) => domainLevel(s, c) >= 3) },
  { id: 'wrathful', name: 'The Wrathful One', icon: '☄', desc: 'Spend 500 Favor on wrath.', check: (s) => s.director.wrath >= 500 },
  { id: 'shepherd', name: 'The Gentle Hand', icon: '♥', desc: 'Spend 300 Favor on miracles without a single act of wrath.', check: (s) => s.director.grace >= 300 && s.director.wrath === 0 },
  { id: 'ashes', name: 'Ashes', icon: '✝', desc: 'A colony dies out.', check: (s) => s.world.colonists().length === 0 && s.day > 0 },
  { id: 'inventive', name: 'Inventive Hands', icon: '⚱', desc: 'Your settlers find three crafts of their own.', check: (s) => Object.keys(s.crafts?.known ?? {}).length >= 3 },
  { id: 'allroads', name: 'All Roads', icon: '🛤️', desc: 'Pave 40 tiles of road along the paths your settlers wore.', check: (s) => (s.roads?.paved ?? 0) >= 40 },
  { id: 'openhearth', name: 'Open Hearth', icon: '⛺', desc: 'A band of travellers settles in the colony.', check: (s) => (s.nomads?.joined ?? 0) > 0 },
  { id: 'onegod', name: 'No Other Gods', icon: '☯', desc: 'A rival god is starved of worship and leaves.', check: (s) => !!s.rival?.departed },
  { id: 'victory', name: 'Fulfilled', icon: '♛', desc: 'Win any scenario.', check: (s) => s.goal?.status === 'won' },
  { id: 'dynasty', name: 'Dynasty', icon: '♜', desc: 'A family lives through three generations in one colony.', check: (s) => Object.values(s.legacy?.people ?? {}).some((r) => r.gen >= 3) },
  { id: 'heirloom', name: 'Handed Down', icon: '⚱', desc: 'An heirloom passes to a new hand.', check: (s) => (s.legacy?.heirlooms ?? []).length > 0 },
  { id: 'daughter', name: 'A Daughter Village', icon: '⌂', desc: 'Settlers leave to found a village of their own.', check: (s) => (s.legacy?.daughters ?? 0) > 0 },
  { id: 'herder', name: 'Good Shepherds', icon: '♈', desc: 'The colony keeps twelve head of livestock.', check: (s) => s.world.pawns.filter((a) => a.tamed && !a.dead && !a.left && a.species !== 'wolf').length >= 12 },
  { id: 'merchant', name: 'Merchant Princes', icon: '⚖', desc: 'Earn 1000 silver at the market.', check: (s) => (s.stats.silverEarned ?? 0) >= 1000 },
  { id: 'harbour', name: 'Harbour Town', icon: '⚓', desc: 'Keep three boats at once.', check: (s) => (s.seas?.boats.length ?? 0) >= 3 },
  { id: 'fishers', name: 'Fishers of the Deep', icon: '⋈', desc: 'Land 400 fish from the boats.', check: (s) => (s.seas?.catch ?? 0) >= 400 },
  { id: 'seaslayer', name: 'Slayer of the Deep', icon: '𝔏', desc: 'Kill the Leviathan.', check: (s) => (s.stats.leviathans ?? 0) > 0 },
  { id: 'wonder', name: 'Wonder of the Age', icon: '♖', desc: 'Raise a Great Library, Granary, Hall or Beacon.', check: (s) => (s.stats.wonders ?? 0) >= 1 },
  { id: 'council', name: 'The Elders Speak', icon: '⚖', desc: 'A council of houses votes on its first proposal.', check: (s) => (s.stats.councilVotes ?? 0) >= 1 },
  { id: 'festive', name: 'A Year of Feasts', icon: '♫', desc: 'Keep eight festivals in one colony.', check: (s) => (s.lore?.festivals ?? 0) >= 8 },
  { id: 'mythic', name: 'Made Myth', icon: '✶', desc: 'Your deeds are told around the fire ten times.', check: (s) => (s.stats.talesTold ?? 0) >= 10 },
  { id: 'green', name: 'Water in the Desert', icon: '≈', desc: 'Irrigate fifty field tiles on the arid steppe.', check: (s) => s.options.biome === 'arid' && (s.stats.ditches ?? 0) >= 50 },
];

export function newAchievements(sim, unlocked) {
  return ACHIEVEMENTS.filter((a) => !unlocked.includes(a.id) && a.check(sim));
}

// ------------------------------------------------------------------ hooks

export function hourlyDirector(sim) {
  checkMilestones(sim);
  checkGoal(sim);
}
