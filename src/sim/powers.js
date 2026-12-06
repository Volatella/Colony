// The Director's powers. Every power spends Favor (unless the sandbox is unlimited) and the
// settlers react to what they see: miracles build faith, wrath builds fear.
import { TICKS_PER_DAY, P, T, TERRAIN, SPECIES } from './defs.js';
import { addThought, damage, changeOpinion, hasTrait, traitVal } from './pawn.js';
import { addCondition, setWeather } from './environment.js';
import { startMentalBreak } from './ai.js';
import { cheb } from './jobs.js';
import { addResearch, ensureProject, TECH_BY_ID, eraOf } from './tech.js';
import { recordPower } from './lore.js';
import { statusOf, changeAttitude, sendAllies, recruitPrisoner } from './factions.js';
import { startFlood, startTornado, startEruption, startRats, startLocusts } from './catastrophes.js';
import { spawnBeast, raiseRuin } from './wilds.js';
import { lockReason, gainDomain } from './director.js';
import { startExodus, generationTitle } from './legacy.js';
import { startSquall, spawnLeviathan, MAX_FISH } from './seas.js';
import { rivalWitness } from './rival.js';
import { nomadWitness } from './nomads.js';

export const CATEGORIES = [
  { id: 'grace', name: 'Grace', desc: 'Gifts and mercies' },
  { id: 'nature', name: 'Nature', desc: 'Sky, soil and beast' },
  { id: 'wrath', name: 'Wrath', desc: 'Ruin and terror' },
  { id: 'fate', name: 'Fate', desc: 'Hearts and destinies' },
];

/** Settlers who see (or hear of) a divine act react to it. */
export function witness(sim, x, y, radius, kind, strength = 1) {
  if (sim.rivalActing) sim.rivalWitnessed = true;
  if (sim.nomads?.bands.length) {
    for (const p of sim.world.pawns) {
      if (p.faction !== 'nomads' || p.dead || p.left) continue;
      if (radius === Infinity || cheb(p.x, p.y, x, y) <= radius) nomadWitness(sim, p, kind);
    }
  }
  for (const p of sim.world.colonists()) {
    if (radius !== Infinity && cheb(p.x, p.y, x, y) > radius) continue;
    if (sim.rivalActing) {
      // the deed is not the Director's: those who see it turn toward the other god
      rivalWitness(sim, p, kind, strength);
      continue;
    }
    const fm = traitVal(p, 'faith', 1);
    if (kind === 'miracle') {
      p.faith = Math.min(100, p.faith + 4 * strength * fm);
      p.fear = Math.max(0, p.fear - 2 * strength);
      addThought(sim, p, 'miracle');
    } else {
      p.fear = Math.min(100, p.fear + 7 * strength * (hasTrait(p, 'brave') ? 0.5 : 1));
      p.faith = Math.max(0, Math.min(100, p.faith + (hasTrait(p, 'devout') ? 2 : hasTrait(p, 'skeptic') ? -3 : -0.5) * strength));
      addThought(sim, p, 'wrath');
    }
  }
}

function aliveColonist(sim, pawnId) {
  const p = sim.world.getPawn(pawnId);
  return p && !p.dead && p.kind === 'human' && p.faction === 'colony' ? p : null;
}

export const POWERS = [
  // ------------------------------------------------------------ grace
  {
    id: 'bless', name: 'Blessing', icon: '✦', cat: 'grace', cost: 12, target: 'pawn', kind: 'miracle',
    desc: 'Heal a settler\'s wounds, ease their sickness and lift their heart.',
    apply(sim, { pawn }) {
      const p = aliveColonist(sim, pawn);
      if (!p) return 'Choose a living settler.';
      p.hp = Math.min(p.maxHp, p.hp + 45);
      p.bleeding = 0;
      for (const i of p.injuries) i.tended = true;
      if (p.disease) p.disease.immunity += 0.4;
      if (p.downed && p.hp > p.maxHp * 0.35) p.downed = false;
      p.faith = Math.min(100, p.faith + 12 * traitVal(p, 'faith', 1));
      addThought(sim, p, 'blessed');
      witness(sim, p.x, p.y, 8, 'miracle', 0.5);
      sim.effects.push({ type: 'glow', x: p.x, y: p.y, t: 0, life: 90, color: '#ffe9a0' });
      sim.log(`A warm light settles over ${p.first}. They are blessed.`, 'divine', p.id);
    },
  },
  {
    id: 'inspire', name: 'Inspiration', icon: '☀', cat: 'grace', cost: 25, target: 'none', kind: 'miracle',
    desc: 'Every settler wakes filled with purpose: +50% work speed and high spirits for a day.',
    apply(sim) {
      for (const p of sim.world.colonists()) {
        addThought(sim, p, 'inspired');
        p.inspiredUntil = sim.tick + TICKS_PER_DAY;
      }
      witness(sim, 0, 0, Infinity, 'miracle', 0.5);
      sim.log('A wave of inspiration sweeps through the colony.', 'divine');
    },
  },
  {
    id: 'mend', name: 'Mass Mending', icon: '✚', cat: 'grace', cost: 45, target: 'none', kind: 'miracle',
    desc: 'All wounds close and all sickness lifts.',
    apply(sim) {
      for (const p of sim.world.colonists()) {
        p.hp = p.maxHp;
        p.bleeding = 0;
        p.injuries = [];
        p.disease = null;
        p.downed = false;
        sim.effects.push({ type: 'glow', x: p.x, y: p.y, t: 0, life: 80, color: '#a0ffc0' });
      }
      witness(sim, 0, 0, Infinity, 'miracle', 1.2);
      sim.log('Every wound in the colony closes as if it had never been.', 'divine');
    },
  },
  {
    id: 'manna', name: 'Manna', icon: '❂', cat: 'grace', cost: 18, target: 'tile', kind: 'miracle',
    desc: 'Bread falls from the sky: a pile of meals appears.',
    apply(sim, { tile }) {
      const { world } = sim;
      if (!world.passable(tile)) return 'Choose open ground.';
      world.dropItem(tile, 'meal', sim.rng.int(18, 28));
      sim.effects.push({ type: 'glow', x: world.tx(tile), y: world.ty(tile), t: 0, life: 80, color: '#fff0c0' });
      witness(sim, world.tx(tile), world.ty(tile), 15, 'miracle', 0.8);
      sim.log('Food has fallen from a clear sky.', 'divine');
    },
  },
  {
    id: 'wanderer', name: 'Lost Soul', icon: '☺', cat: 'grace', cost: 35, target: 'none', kind: 'miracle',
    desc: 'Guide a wanderer to the colony. They will ask to join.',
    apply(sim) {
      const p = sim.spawnWanderer();
      if (!p) return 'No path into the colony.';
    },
  },
  {
    id: 'caravan', name: 'Trade Caravan', icon: '⚖', cat: 'grace', cost: 22, target: 'none', kind: 'neutral',
    desc: 'Steer a merchant caravan toward the colony. They trade surplus for what the colony lacks.',
    apply(sim) {
      if (!sim.spawnCaravan()) return 'No path into the colony.';
    },
  },
  {
    id: 'treaty', name: 'Peace Treaty', icon: '☮', cat: 'grace', cost: 30, target: 'none', kind: 'miracle',
    desc: 'Soften the hearts of the most hostile settlement. Their raiders lay down arms and go home.',
    apply(sim) {
      const fs = (sim.factions?.list ?? []).filter((f) => f.kind === 'settlement').sort((a, b) => a.attitude - b.attitude);
      const f = fs[0];
      if (!f) return 'There is no one to make peace with.';
      changeAttitude(sim, f, 45, 'a dream of peace');
      f.peaceUntil = sim.tick + 5 * TICKS_PER_DAY;
      for (const p of sim.world.pawns) {
        if (p.faction === 'raiders' && p.fromFaction === f.id && !p.dead) {
          p.retreating = true;
          if (p.job) sim.endJob(p, 'peace');
        }
      }
      sim.log(`${f.leader} of ${f.name} wakes from a dream of the Director and sends word of peace.`, 'divine');
    },
  },
  {
    id: 'callallies', name: 'Call to Arms', icon: '⚐', cat: 'grace', cost: 35, target: 'none', kind: 'miracle',
    desc: 'Stir a friendly settlement to send warriors to the colony\'s defence for a day.',
    apply(sim) {
      const fs = (sim.factions?.list ?? []).filter((f) => f.kind === 'settlement' && f.attitude >= 10).sort((a, b) => b.attitude - a.attitude);
      if (!fs.length) return 'No neighbour is friendly enough to answer.';
      if (!sendAllies(sim, fs[0], sim.rng.int(3, 4), 'call')) return 'No path into the colony.';
    },
  },
  {
    id: 'resurrect', name: 'Resurrection', icon: '☥', cat: 'grace', cost: 80, target: 'tile', kind: 'miracle',
    desc: 'Raise a fallen settler from their body or grave.',
    apply(sim, { tile }) {
      return sim.resurrectAt(tile);
    },
  },

  // ------------------------------------------------------------ nature
  {
    id: 'rain', name: 'Summon Rain', icon: '☂', cat: 'nature', cost: 8, target: 'none', kind: 'neutral',
    desc: 'Rain for half a day. Douses fires, breaks droughts, waters crops.',
    apply(sim) {
      sim.env.conditions = sim.env.conditions.filter((c) => c.type !== 'drought');
      setWeather(sim, 'rain', 12);
      sim.log('Clouds gather at the Director\'s call.', 'divine');
    },
  },
  {
    id: 'clear', name: 'Clear Skies', icon: '☼', cat: 'nature', cost: 6, target: 'none', kind: 'neutral',
    desc: 'Banish clouds for half a day.',
    apply(sim) {
      setWeather(sim, 'clear', 12);
      sim.log('The sky clears.', 'divine');
    },
  },
  {
    id: 'storm', name: 'Thunderstorm', icon: '☈', cat: 'nature', cost: 14, target: 'none', kind: 'wrath',
    desc: 'A violent storm with stray lightning.',
    apply(sim) {
      setWeather(sim, 'storm', 8);
      sim.log('A storm rolls in, black and rumbling.', 'divine');
    },
  },
  {
    id: 'harvest', name: 'Bountiful Earth', icon: '❀', cat: 'nature', cost: 20, target: 'area', radius: 4, kind: 'miracle',
    desc: 'Crops in the area surge toward ripeness and yield half again as much. Wild land sprouts berries.',
    apply(sim, { tile }) {
      const { world } = sim;
      const x0 = world.tx(tile), y0 = world.ty(tile);
      let crops = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        if (dx * dx + dy * dy > 18 || !world.inBounds(x0 + dx, y0 + dy)) continue;
        const i = world.idx(x0 + dx, y0 + dy);
        if (world.farm[i]) {
          world.blessed.add(i);
          if (world.plant[i] === P.CROP) {
            world.growth[i] = Math.min(1, world.growth[i] + 0.6);
            crops++;
          }
        } else if (world.plant[i] === P.NONE && TERRAIN[world.terrain[i]].buildable && world.buildingAt[i] < 0 && sim.rng.chance(0.2)) {
          world.setPlant(i, P.BUSH, 1);
        } else if (world.plant[i] === P.BUSH) world.growth[i] = 1;
      }
      sim.effects.push({ type: 'ring', x: x0, y: y0, r: 4, t: 0, life: 90, color: '#b0ff90' });
      witness(sim, x0, y0, 12, 'miracle', 0.6);
      if (crops) for (const p of sim.world.colonists()) addThought(sim, p, 'harvest');
      sim.log('The earth swells with life.', 'divine');
    },
  },
  {
    id: 'fertile', name: 'Fertile Season', icon: '❦', cat: 'nature', cost: 30, target: 'none', kind: 'miracle',
    desc: 'For three days every plant grows at double speed.',
    apply(sim) {
      addCondition(sim, 'fertile', 72);
      sim.log('A fertile season begins. Green things grow with startling speed.', 'divine');
    },
  },
  {
    id: 'herd', name: 'Call the Herd', icon: '♞', cat: 'nature', cost: 10, target: 'tile', kind: 'neutral',
    desc: 'Draw a herd of deer, wild goats or boar to this spot. Goats can be tamed.',
    apply(sim, { tile }) {
      const { world } = sim;
      if (!world.passable(tile)) return 'Choose open ground.';
      const r = sim.rng.next();
      const n = sim.spawnAnimals(r < 0.6 ? 'deer' : r < 0.82 ? 'goat' : 'boar', sim.rng.int(4, 7), world.tx(tile), world.ty(tile));
      sim.log(`A herd of ${n} animals wanders in.`, 'divine');
    },
  },
  {
    id: 'forest', name: 'Verdant Growth', icon: '♣', cat: 'nature', cost: 12, target: 'area', radius: 3, kind: 'neutral',
    desc: 'A grove of mature trees springs up.',
    apply(sim, { tile }) {
      const { world } = sim;
      const x0 = world.tx(tile), y0 = world.ty(tile);
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        if (dx * dx + dy * dy > 10 || !world.inBounds(x0 + dx, y0 + dy)) continue;
        const i = world.idx(x0 + dx, y0 + dy);
        const t = world.terrain[i];
        if ((t === T.GRASS || t === T.SOIL || t === T.DIRT || t === T.SAND) && world.plant[i] === P.NONE && world.buildingAt[i] < 0 && !world.farm[i] && sim.rng.chance(0.7)) {
          if (t === T.DIRT || t === T.SAND) world.setTerrain(i, T.GRASS);
          world.setPlant(i, P.TREE, sim.rng.range(0.7, 1));
        }
      }
      sim.effects.push({ type: 'ring', x: x0, y: y0, r: 3, t: 0, life: 80, color: '#60d070' });
      sim.log('A grove rises from the earth.', 'divine');
    },
  },
  {
    id: 'flood', name: 'Flood', icon: '≋', cat: 'nature', cost: 25, target: 'none', kind: 'wrath',
    desc: 'Swell the rivers and lakes until they burst their banks. Fields drown, goods wash away, and rich silt is left behind.',
    apply(sim) {
      if (!startFlood(sim)) return 'There is no water here to rise.';
      witness(sim, 0, 0, Infinity, 'wrath', 0.6);
    },
  },
  {
    id: 'calmwaters', name: 'Calm the Waters', icon: '◠', cat: 'nature', cost: 15, target: 'none', kind: 'miracle',
    desc: 'Smooth the sea and the rivers. A squall dies away at once, and the shoals return to the fishing grounds.',
    apply(sim) {
      const { world } = sim;
      if (!sim.seas.deep) return 'There is no open water to calm.';
      const raging = !!sim.seas.squall;
      if (raging) {
        sim.seas.squall = null;
        setWeather(sim, 'clear', 8);
      }
      for (let i = 0; i < world.fish.length; i++) if (world.terrain[i] === T.DEEP) world.fish[i] = Math.min(MAX_FISH, world.fish[i] + 30);
      sim.log(raging ? 'At a word the squall falls still. The water lies flat as glass, and the fish rise.' : 'The water lies flat as glass, and fish rise thick in the shallows of the deep.', 'divine');
      witness(sim, 0, 0, Infinity, 'miracle', raging ? 1 : 0.5);
    },
  },
  {
    id: 'squall', name: 'Squall', icon: '≈', cat: 'nature', cost: 22, target: 'none', kind: 'wrath',
    desc: 'Whip the open water into a fury. Boats caught out may capsize, the docks are battered and the shoals scatter.',
    apply(sim) {
      if (sim.seas.squall) return 'A squall already rages.';
      const err = startSquall(sim);
      if (err) return err;
      witness(sim, 0, 0, Infinity, 'wrath', 0.5);
    },
  },
  {
    id: 'unearth', name: 'Unearth Ruin', icon: '⌂', cat: 'nature', cost: 25, target: 'tile', kind: 'neutral',
    desc: 'Lift the ruins of a forgotten age out of the earth. Something old waits inside — a relic, a treasure, or a guardian.',
    apply(sim, { tile }) {
      if (!raiseRuin(sim, tile)) return 'Choose open, empty ground away from buildings.';
    },
  },
  {
    id: 'aurora', name: 'Aurora', icon: '≋', cat: 'nature', cost: 15, target: 'none', kind: 'miracle',
    desc: 'Lights dance in the sky for a night. Every settler is uplifted.',
    apply(sim) {
      addCondition(sim, 'aurora', 14);
      witness(sim, 0, 0, Infinity, 'miracle', 0.4);
      sim.log('Ribbons of green and violet light fill the sky.', 'divine');
    },
  },

  // ------------------------------------------------------------ wrath
  {
    id: 'lightning', name: 'Lightning', icon: 'ϟ', cat: 'wrath', cost: 8, target: 'tile', kind: 'wrath',
    desc: 'Strike a spot with lightning. Burns, wounds, ignites.',
    apply(sim, { tile }) {
      sim.lightning(sim.world.tx(tile), sim.world.ty(tile), true);
    },
  },
  {
    id: 'wildfire', name: 'Wildfire', icon: '♨', cat: 'wrath', cost: 12, target: 'tile', kind: 'wrath',
    desc: 'Set the land ablaze.',
    apply(sim, { tile }) {
      const { world } = sim;
      const x0 = world.tx(tile), y0 = world.ty(tile);
      let lit = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (world.inBounds(x0 + dx, y0 + dy) && sim.ignite(world.idx(x0 + dx, y0 + dy), 1)) lit++;
      }
      if (!lit) return 'Nothing there will burn.';
      witness(sim, x0, y0, 14, 'wrath', 0.6);
      sim.log('Fire erupts from nowhere.', 'divine');
    },
  },
  {
    id: 'meteor', name: 'Meteor', icon: '☄', cat: 'wrath', cost: 35, target: 'tile', kind: 'wrath',
    desc: 'Call down a falling star. Devastation, fire — and precious iron.',
    apply(sim, { tile }) {
      sim.pendingMeteors.push({ tile, at: sim.tick + 50 });
      sim.effects.push({ type: 'meteor', x: sim.world.tx(tile), y: sim.world.ty(tile), t: 0, life: 50 });
    },
  },
  {
    id: 'smite', name: 'Smite', icon: '☠', cat: 'wrath', cost: 25, target: 'pawn', kind: 'wrath',
    desc: 'Strike down one creature with divine fire.',
    apply(sim, { pawn }) {
      const p = sim.world.getPawn(pawn);
      if (!p || p.dead) return 'Choose a living creature.';
      sim.effects.push({ type: 'bolt', x: p.x, y: p.y, t: 0, life: 25 });
      sim.env.flash = 8;
      if (p.kind === 'human') addThought(sim, p, 'struck');
      damage(sim, p, 70 + sim.rng.int(0, 60), 'divine wrath', 'burn');
      witness(sim, p.x, p.y, 16, 'wrath', 1.2);
      sim.log(`${p.first ?? p.name} is struck down by the Director's hand.`, 'divine', p.id);
    },
  },
  {
    id: 'plague', name: 'Plague', icon: '☣', cat: 'wrath', cost: 40, target: 'pawn', kind: 'wrath',
    desc: 'Infect a settler with a contagious, deadly plague.',
    apply(sim, { pawn }) {
      const p = aliveColonist(sim, pawn);
      if (!p) return 'Choose a living settler.';
      sim.infect(p, 'plague');
      sim.log(`${p.first} has fallen ill with a wasting plague.`, 'bad', p.id);
    },
  },
  {
    id: 'raid', name: 'Raiders', icon: '⚔', cat: 'wrath', cost: 35, target: 'none', kind: 'wrath',
    desc: 'Draw the attention of a raiding gang. Strength grows with the colony.',
    apply(sim) {
      if (!sim.spawnRaid(1)) return 'No path into the colony.';
    },
  },
  {
    id: 'bigraid', name: 'Warband', icon: '⚑', cat: 'wrath', cost: 75, target: 'none', kind: 'wrath',
    desc: 'A large, well-armed warband descends.',
    apply(sim) {
      if (!sim.spawnRaid(2.2)) return 'No path into the colony.';
    },
  },
  {
    id: 'enmity', name: 'Sow Enmity', icon: '☍', cat: 'wrath', cost: 30, target: 'none', kind: 'wrath',
    desc: 'Poison the friendliest neighbour against the colony. Alliances break; raids follow.',
    apply(sim) {
      const fs = (sim.factions?.list ?? []).filter((f) => f.kind === 'settlement' && statusOf(f) !== 'hostile').sort((a, b) => b.attitude - a.attitude);
      const f = fs[0];
      if (!f) return 'Every neighbour already hates the colony.';
      f.allied = false;
      changeAttitude(sim, f, Math.min(-75, -45 - f.attitude), 'a rumour of betrayal');
      f.peaceUntil = 0;
      sim.factions.pendingRaids.push({ at: sim.tick + sim.rng.int(8, 24) * 60, f: f.id, scale: 1 });
      sim.log(`Whispers spread through ${f.name}: ${sim.colonyName} plots against them.`, 'bad');
    },
  },
  {
    id: 'darkage', name: 'Dark Age', icon: '◐', cat: 'wrath', cost: 50, target: 'none', kind: 'wrath',
    desc: 'Rob the colony of its latest discovery. Knowledge, once lost, must be learned again.',
    apply(sim) {
      const t = sim.tech;
      if (!t.known.length) return 'They know nothing worth forgetting.';
      const lost = t.known.pop();
      t.era = eraOf(sim);
      t.progress = 0;
      t.current = null;
      sim.log(`A fog settles over every mind. The secret of ${TECH_BY_ID[lost].name.toLowerCase()} is forgotten.`, 'bad');
      witness(sim, 0, 0, Infinity, 'wrath', 0.6);
    },
  },
  {
    id: 'wolves', name: 'Wolf Pack', icon: '☾', cat: 'wrath', cost: 20, target: 'none', kind: 'wrath',
    desc: 'A starving wolf pack hunts the settlers.',
    apply(sim) {
      const n = sim.spawnAnimals('wolf', sim.rng.int(3, 4) + Math.floor((sim.colony.pop ?? 0) / 5), null, null, true);
      if (!n) return 'No path into the colony.';
      sim.log('Howls echo from the treeline. A starving pack is hunting.', 'bad');
    },
  },
  {
    id: 'coldsnap', name: 'Cold Snap', icon: '❄', cat: 'wrath', cost: 22, target: 'none', kind: 'wrath',
    desc: 'Two days of bitter, killing cold.',
    apply(sim) {
      addCondition(sim, 'coldsnap', 48);
      sim.log('The temperature plummets. A cold snap has begun.', 'bad');
    },
  },
  {
    id: 'heatwave', name: 'Heat Wave', icon: '♁', cat: 'wrath', cost: 22, target: 'none', kind: 'wrath',
    desc: 'Two days of scorching heat.',
    apply(sim) {
      addCondition(sim, 'heatwave', 48);
      sim.log('A heat wave settles over the land.', 'bad');
    },
  },
  {
    id: 'drought', name: 'Drought', icon: '◌', cat: 'wrath', cost: 22, target: 'none', kind: 'wrath',
    desc: 'Four rainless days. Crops wither and fires spread.',
    apply(sim) {
      addCondition(sim, 'drought', 96);
      sim.log('The rains have failed. Drought grips the land.', 'bad');
    },
  },
  {
    id: 'blight', name: 'Blight', icon: '✗', cat: 'wrath', cost: 25, target: 'none', kind: 'wrath',
    desc: 'A rot sweeps the fields, killing a third of all crops and lingering for two days.',
    apply(sim) {
      const { world } = sim;
      let killed = 0;
      for (const i of sim.farmTiles) if (world.plant[i] === P.CROP && sim.rng.chance(0.33)) {
        world.setPlant(i, P.NONE);
        killed++;
      }
      addCondition(sim, 'blight', 48);
      sim.log(`Blight! ${killed} crops rot where they stand.`, 'bad');
    },
  },
  {
    id: 'quake', name: 'Earthquake', icon: '≈', cat: 'wrath', cost: 55, target: 'none', kind: 'wrath',
    desc: 'The ground heaves. Buildings crack, settlers are thrown down, and new iron veins are exposed.',
    apply(sim) {
      sim.earthquake();
    },
  },
  {
    id: 'tornado', name: 'Tornado', icon: '᠀', cat: 'wrath', cost: 30, target: 'tile', kind: 'wrath',
    desc: 'A whirlwind touches down here and tears its way toward the settlement, ripping up trees, crops and roofs.',
    apply(sim, { tile }) {
      const { world } = sim;
      const x = world.tx(tile), y = world.ty(tile);
      let tx = world.center.x, ty = world.center.y;
      if (cheb(x, y, tx, ty) < 4) {
        tx = x + sim.rng.int(-20, 20);
        ty = y + sim.rng.int(-20, 20);
      }
      startTornado(sim, x, y, tx, ty);
      witness(sim, x, y, 25, 'wrath', 0.8);
    },
  },
  {
    id: 'eruption', name: 'Eruption', icon: '▲', cat: 'wrath', cost: 45, target: 'none', kind: 'wrath',
    desc: 'Wake a distant volcano. Ash veils the sun for days: bitter cold, failing crops and a gloomy sky.',
    apply(sim) {
      startEruption(sim);
      witness(sim, 0, 0, Infinity, 'wrath', 1);
    },
  },
  {
    id: 'rats', name: 'Plague Rats', icon: '⁂', cat: 'wrath', cost: 20, target: 'none', kind: 'wrath',
    desc: 'A swarm of rats overruns the stores, gnawing at the food and spreading fever until the settlers drive them out.',
    apply(sim) {
      if (!startRats(sim, sim.rng.int(6, 10))) return 'The rats cannot find a way in.';
      witness(sim, 0, 0, Infinity, 'wrath', 0.4);
    },
  },
  {
    id: 'locusts', name: 'Locust Swarm', icon: '⁘', cat: 'wrath', cost: 25, target: 'tile', kind: 'wrath',
    desc: 'A cloud of locusts descends here and eats its way through the fields. Heavy rain scatters them.',
    apply(sim, { tile }) {
      startLocusts(sim, sim.world.tx(tile), sim.world.ty(tile));
      witness(sim, 0, 0, Infinity, 'wrath', 0.6);
    },
  },
  {
    id: 'beast', name: 'Summon Beast', icon: 'Ѫ', cat: 'wrath', cost: 60, target: 'none', kind: 'wrath',
    desc: 'Call a legendary beast — the Great Bear or the Ash Wyrm — out of the wilds and set it upon the colony. Slay it and the settlers win glory.',
    apply(sim) {
      if (sim.world.pawns.some((a) => !a.dead && !a.left && SPECIES[a.species]?.mythic)) return 'A legend already walks the land.';
      const species = sim.rng.chance(0.55) ? 'greatbear' : 'wyrm';
      const beast = spawnBeast(sim, species, null, null, true);
      if (!beast) return 'The beast finds no way in.';
      sim.log(`The earth trembles. The ${SPECIES[species].name} has come, and it is hungry. ${SPECIES[species].desc}`, 'bad', beast.id);
      witness(sim, 0, 0, Infinity, 'wrath', 1);
    },
  },
  {
    id: 'leviathan', name: 'Leviathan', icon: '𝔏', cat: 'wrath', cost: 60, target: 'none', kind: 'wrath',
    desc: 'Wake the Leviathan in the deep. It hunts the boats and anyone at the water\'s edge until it tires. Kill it from the shore and the settlers will sing of it.',
    apply(sim) {
      if (sim.world.pawns.some((a) => !a.dead && !a.left && SPECIES[a.species]?.mythic)) return 'A legend already walks the land.';
      const beast = spawnLeviathan(sim);
      if (!beast) return 'There is no deep water wide enough for it.';
      sim.log(`The sea heaves. Something vast surfaces far out and is gone again: the Leviathan has woken. ${SPECIES.leviathan.desc}`, 'bad', beast.id);
      witness(sim, 0, 0, Infinity, 'wrath', 1);
    },
  },
  {
    id: 'eclipse', name: 'Eclipse', icon: '●', cat: 'wrath', cost: 18, target: 'none', kind: 'wrath',
    desc: 'Swallow the sun for half a day. Dread spreads.',
    apply(sim) {
      addCondition(sim, 'eclipse', 12);
      witness(sim, 0, 0, Infinity, 'wrath', 0.8);
      sim.log('The sun goes dark at midday.', 'bad');
    },
  },

  // ------------------------------------------------------------ fate
  {
    id: 'cupid', name: 'Kindle Love', icon: '♥', cat: 'fate', cost: 10, target: 'pawn', kind: 'neutral',
    desc: 'The chosen settler falls for the most compatible single settler, who may love them back.',
    apply(sim, { pawn }) {
      const p = aliveColonist(sim, pawn);
      if (!p || p.child) return 'Choose an adult settler.';
      const cands = sim.world.colonists().filter((o) => o.id !== p.id && !o.child && o.gender !== p.gender && !o.partner && o.age >= 18);
      if (!cands.length) return `There is no one for ${p.first} to love.`;
      cands.sort((a, b) => (b.opinions[p.id] ?? 0) - (a.opinions[p.id] ?? 0));
      const o = cands[0];
      if (p.partner) {
        const old = sim.world.getPawn(p.partner);
        if (old) {
          old.partner = null;
          old.spouse = false;
          addThought(sim, old, 'heartbroken');
          changeOpinion(old, p, -40);
          sim.log(`${p.first} has left ${old.first}.`, 'bad', old.id);
        }
      }
      changeOpinion(p, o, 70);
      changeOpinion(o, p, 45);
      p.partner = o.id;
      o.partner = p.id;
      p.spouse = o.spouse = false;
      p.loversSince = o.loversSince = sim.tick;
      addThought(sim, p, 'newLove');
      addThought(sim, o, 'newLove');
      sim.effects.push({ type: 'bubble', icon: '♥', x: p.x, y: p.y, t: 0, life: 160, color: '#ff7aa8' });
      sim.log(`${p.first} and ${o.first} are suddenly, hopelessly in love.`, 'divine', p.id);
    },
  },
  {
    id: 'discord', name: 'Sow Discord', icon: '⚡', cat: 'fate', cost: 10, target: 'pawn', kind: 'neutral',
    desc: 'Poison the chosen settler\'s heart against those around them.',
    apply(sim, { pawn }) {
      const p = aliveColonist(sim, pawn);
      if (!p) return 'Choose a living settler.';
      for (const o of sim.world.colonists()) {
        if (o.id === p.id) continue;
        changeOpinion(p, o, -sim.rng.int(25, 50));
        changeOpinion(o, p, -sim.rng.int(5, 20));
      }
      addThought(sim, p, 'visions');
      sim.log(`Dark whispers fill ${p.first}'s mind. They glare at their neighbours.`, 'divine', p.id);
    },
  },
  {
    id: 'turncoat', name: 'Turn Coat', icon: '⇋', cat: 'fate', cost: 25, target: 'pawn', kind: 'neutral',
    desc: 'Whisper to a raider or prisoner. They turn on their own and join the colony.',
    apply(sim, { pawn }) {
      const p = sim.world.getPawn(pawn);
      if (!p || p.dead || (p.faction !== 'raiders' && p.faction !== 'prisoner')) return 'Choose a raider or prisoner.';
      if (p.faction === 'raiders') {
        p.prisoner = { from: p.fromFaction ?? null, resistance: 0, since: sim.tick };
        if (p.job) sim.endJob(p, 'turned');
      }
      p.raidLeader = false;
      recruitPrisoner(sim, p, 'hears a voice no one else can, throws down their arms');
      sim.effects.push({ type: 'glow', x: p.x, y: p.y, t: 0, life: 90, color: '#d0c0ff' });
    },
  },
  {
    id: 'revelation', name: 'Revelation', icon: '✧', cat: 'fate', cost: 30, target: 'none', kind: 'miracle',
    desc: 'Whisper an idea into the colony\'s dreams: a great leap in their current research.',
    apply(sim) {
      const proj = ensureProject(sim);
      if (!proj) return 'They have learned all there is to learn.';
      sim.log(`The settlers wake with the same idea, half-remembered from a dream: ${proj.name}.`, 'divine');
      addResearch(sim, Math.max(40, proj.cost * 0.5));
      for (const p of sim.world.colonists()) addThought(sim, p, 'discovery');
      witness(sim, 0, 0, Infinity, 'miracle', 0.4);
    },
  },
  {
    id: 'madness', name: 'Madness', icon: '✺', cat: 'fate', cost: 15, target: 'pawn', kind: 'wrath',
    desc: 'Drive a settler into a frenzy.',
    apply(sim, { pawn }) {
      const p = aliveColonist(sim, pawn);
      if (!p || p.downed) return 'Choose a conscious settler.';
      addThought(sim, p, 'visions');
      startMentalBreak(sim, p, sim.rng.chance(0.4) ? 3 : 2);
    },
  },
  {
    id: 'vision', name: 'Divine Vision', icon: '◉', cat: 'fate', cost: 10, target: 'pawn', kind: 'miracle',
    desc: 'Reveal yourself to one settler. Their faith soars; they may become a prophet.',
    apply(sim, { pawn }) {
      const p = aliveColonist(sim, pawn);
      if (!p) return 'Choose a living settler.';
      p.faith = Math.min(100, p.faith + 35 * traitVal(p, 'faith', 1));
      if (p.faith >= 90 && !p.prophet) {
        p.prophet = true;
        sim.log(`${p.first} has seen the Director and now preaches as a prophet.`, 'divine', p.id);
      } else sim.log(`${p.first} has a vision of the Director.`, 'divine', p.id);
      sim.effects.push({ type: 'glow', x: p.x, y: p.y, t: 0, life: 90, color: '#d0c0ff' });
    },
  },
  {
    id: 'exodus', name: 'Exodus', icon: '⇶', cat: 'fate', cost: 40, target: 'none', kind: 'neutral',
    desc: 'Stir restlessness in the colony: a band of pioneers leaves to found a daughter village. Those who part unhappy may become rivals.',
    apply(sim) {
      const r = startExodus(sim, true);
      if (typeof r === 'string') return r;
    },
  },
  {
    id: 'fertility', name: 'Fertility', icon: '✿', cat: 'fate', cost: 20, target: 'none', kind: 'miracle',
    desc: 'For five days, couples are far more likely to conceive.',
    apply(sim) {
      sim.director.fertility = 5;
      sim.director.fertilityUntil = sim.tick + 5 * TICKS_PER_DAY;
      sim.log('Something in the air makes the settlers think of family.', 'divine');
    },
  },
];

export const POWER_BY_ID = Object.fromEntries(POWERS.map((p) => [p.id, p]));

export function powerCost(sim, power) {
  return sim.director.unlimited ? 0 : power.cost;
}

/** Use a power. Returns null on success or an error string. */
export function usePower(sim, id, target = {}, free = false) {
  const power = POWER_BY_ID[id];
  if (!power) return 'Unknown power';
  const cost = free ? 0 : powerCost(sim, power);
  if (sim.director.favor < cost) return 'Not enough Favor';
  if (!free) {
    const locked = lockReason(sim, power);
    if (locked) return locked;
  }
  if (power.target === 'pawn' && target.pawn == null) return 'Choose a target';
  if ((power.target === 'tile' || power.target === 'area') && target.tile == null) return 'Choose a location';
  const err = power.apply(sim, target);
  if (typeof err === 'string') return err;
  sim.director.favor -= cost;
  if (!free) {
    sim.director.used[id] = (sim.director.used[id] ?? 0) + 1;
    if (power.kind === 'miracle') sim.director.grace += cost;
    if (power.kind === 'wrath') sim.director.wrath += cost;
    gainDomain(sim, power.cat, power.cost, POWERS);
    recordPower(sim, power, target);
  }
  return null;
}

export function directorTitle(sim) {
  const base = baseTitle(sim);
  const gen = generationTitle(sim);
  return gen ? `${base}, ${gen}` : base;
}

function baseTitle(sim) {
  const { grace, wrath } = sim.director;
  const total = grace + wrath;
  if (total < 40) return 'The Silent Watcher';
  const r = grace / total;
  if (r > 0.85) return 'The Gentle Shepherd';
  if (r > 0.6) return 'The Benevolent';
  if (r > 0.4) return 'The Capricious';
  if (r > 0.15) return 'The Stern Judge';
  return 'The Wrathful One';
}

