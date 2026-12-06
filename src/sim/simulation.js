// The Simulation ties everything together and advances the world one tick (one game minute) at a time.
import {
  TICKS_PER_HOUR, TICKS_PER_DAY, DAYS_PER_SEASON, DAYS_PER_YEAR, SEASONS, SPECIES, BUILDINGS, TRAITS, T, P, BIOMES, MODDED,
} from './defs.js';
import { RNG } from './rng.js';
import { World, generateWorld, CROP_IDS } from './world.js';
import { findPath, afloat } from './path.js';
import {
  makeHuman, makeRaider, makeAnimal, addThought, traitVal, hasTrait, damage, kill, changeOpinion,
} from './pawn.js';
import { tickJob, hereOf, cheb, jobWander } from './jobs.js';
import {
  chooseColonistJob, chooseAnimalJob, chooseRaiderJob, chooseVisitorJob, chooseAllyJob, choosePrisonerJob, startMentalBreak, nearestThreat, leaveMapJob,
} from './ai.js';
import { makeEnv, tickEnvironment, ignite, dailySpoilage, WEATHER, hasCondition, computeTemperature } from './environment.js';
import { updateColonyNeeds, planProjects, chooseGraveyard } from './planner.js';
import { hourlySocial, dailySocial } from './social.js';
import { witness } from './powers.js';
import { makeStoryteller, tickStoryteller } from './storyteller.js';
import { RAIDER_GANGS, COLONY_NAMES } from './names.js';
import { an, capitalize } from './text.js';
import { serialize, restoreInto } from './save.js';
import { makeSociety, hourlySociety, dailySociety, societyMood, tryRepent, electLeader } from './society.js';
import { makeFactions, hourlyFactions, dailyFactions, pickRaider, pickTrader, onRaidStart, changeAttitude, factionById, carryOffCaptive } from './factions.js';
import { towerVolley } from './combat.js';
import { makeTech, knows } from './tech.js';
import { makeDisasters, tickDisasters } from './catastrophes.js';
import { placeRuins, tickWilds, dailyWilds, beastSlain } from './wilds.js';
import { makeLegacy, register, addDeed, onChronicle, onDeath, dailyLegacy, heirloomBonus } from './legacy.js';
import { dailyHusbandry, addLivestock, penCapacity, livestock } from './husbandry.js';
import { dailyMarket, VALUE, reserveOf, wishesOf, hasMarket, ANIMAL_PRICE } from './market.js';
import { makeSeas, initFish, tickSeas, dailySeas, seaBeastJob, jobRowHome, findBeach, bargeLanding } from './seas.js';
import { makeDomains, makeGoal, SCENARIOS, favorCap, hourlyDirector } from './director.js';
import { applyMods, registerScenario } from './mods.js';
import { makeLore, hourlyLore, dailyLore, recordSlaying, loreMood } from './lore.js';
import { makeCouncil, dailyCouncil, feudMood } from './council.js';
import { hourlyRival, dailyRival, rivalMood, arrive } from './rival.js';
import { makeNomads, hourlyNomads, dailyNomads, chooseNomadJob } from './nomads.js';
import { onWonderBuilt, dailyWonders } from './wonders.js';
import { validateMap } from './maps.js';
import { makeDefence, dailyWalls, wallMood, raidEnded, onWallBuilt } from './walls.js';
import { makeRoads, dailyRoads, kinArrive } from './roads.js';
import { makeCrafts, dailyCrafts, clothesBonus, sellTrinkets } from './crafts.js';
import { makeFronts, hourlyFronts } from './fronts.js';

const DISEASES = {
  flu: { name: 'Flu', rate: 0.012, imm: 0.022, drain: 0.15, contagion: 0.02 },
  plague: { name: 'Plague', rate: 0.03, imm: 0.021, drain: 0.45, contagion: 0.06 },
};

const SKILL_TITLES = {
  farming: 'farmer', construction: 'builder', mining: 'miner', cooking: 'cook', combat: 'hunter',
  medicine: 'healer', social: 'storyteller', crafting: 'artisan',
};

export class Simulation {
  constructor(opts = {}) {
    this.options = { width: 120, height: 80, colonists: 5, popCap: 30, seed: (Math.random() * 1e9) | 0, biome: 'temperate', scenario: 'sandbox', ...opts };
    // the rules this game is played by: mods first, then a scenario of the player's own
    this.modProblems = applyMods(this.options.mods ?? []);
    if (this.options.scenarioDef && registerScenario(this.options.scenario, this.options.scenarioDef)) this.options.scenario = 'sandbox';
    if (!SCENARIOS[this.options.scenario]) this.options.scenario = 'sandbox';
    const scenario = SCENARIOS[this.options.scenario];
    if (scenario.biome) this.options.biome = scenario.biome;
    if (scenario.custom && !opts.skipInit) {
      if (scenario.colonists) this.options.colonists = scenario.colonists;
      if (scenario.storyteller) this.options.storyteller = scenario.storyteller;
    }
    if (!BIOMES[this.options.biome]) this.options.biome = 'temperate';
    this.seed = this.options.seed;
    this.rng = new RNG(this.seed);
    this.world = new World(this.options.width, this.options.height);
    this.tick = 6 * TICKS_PER_HOUR; // dawn on the first day
    this.env = makeEnv();
    this.fronts = makeFronts(this.seed ?? this.options.seed);
    this.colony = {};
    this.director = {
      favor: 60, maxFavor: 100, unlimited: !!opts.unlimited, grace: 0, wrath: 0, used: {}, fertility: 1, fertilityUntil: 0,
      domains: makeDomains(), milestones: [],
    };
    this.goal = makeGoal(this.options.scenario);
    this.storyteller = makeStoryteller();
    this.society = makeSociety();
    this.tech = makeTech();
    this.disasters = makeDisasters();
    this.artifacts = [];
    this.legacy = makeLegacy();
    this.seas = makeSeas();
    this.lore = makeLore();
    this.council = makeCouncil();
    this.rival = null;
    this.nomads = makeNomads();
    this.defence = makeDefence();
    this.roads = makeRoads();
    this.crafts = makeCrafts();
    this.rivalActing = false;
    this.onBeastSlain = (a) => {
      beastSlain(this, a);
      if (a.species === 'leviathan') {
        this.stats.leviathans = (this.stats.leviathans ?? 0) + 1;
        for (const p of this.world.colonists()) addThought(this, p, 'leviathanSlain');
      }
      const hero = this.world.getPawn(a.lastHitBy);
      addDeed(this, hero, `Slew the ${SPECIES[a.species].name}`, 20);
      recordSlaying(this, a, hero);
    };
    this.onPawnDeath = (p) => {
      if (p.faction === 'colony') onDeath(this, p);
      else if (p.faction === 'raiders') {
        const hero = this.world.getPawn(p.lastHitBy);
        if (hero?.faction === 'colony') addDeed(this, hero, p.raidLeader ? `Struck down the warlord ${p.first}` : 'Slew a raider', p.raidLeader ? 8 : 1);
      }
    };
    // a separate stream so neighbours don't perturb world generation
    this.factions = makeFactions(new RNG((this.seed ^ 0x5f3759df) >>> 0));
    if (this.options.storyteller) this.storyteller.mode = this.options.storyteller;
    this.chronicle = [];
    this.effects = [];
    this.farmTiles = new Set();
    this.pendingMeteors = [];
    this.raids = [];
    this.caravans = [];
    this.stats = { births: 0, deaths: 0, harvested: 0, history: [], peakPop: 0 };
    this.colonyName = this.rng.pick(COLONY_NAMES);
    this.extinct = false;
    this.avoidFn = (i) => (this.world.fire[i] > 0 ? 25 : 0);
    this.listeners = [];
    if (!opts.skipInit) this.init();
  }

  static fromSave(json) {
    const d = typeof json === 'string' ? JSON.parse(json) : json;
    const sim = new Simulation({ ...d.options, skipInit: true });
    return restoreInto(sim, d);
  }

  save() {
    return serialize(this);
  }

  // ------------------------------------------------------------ time
  get day() { return Math.floor(this.tick / TICKS_PER_DAY); }
  get hour() { return Math.floor((this.tick % TICKS_PER_DAY) / TICKS_PER_HOUR); }
  get minute() { return this.tick % TICKS_PER_HOUR; }
  get season() { return Math.floor(this.day / DAYS_PER_SEASON) % 4; }
  get dayOfSeason() { return this.day % DAYS_PER_SEASON; }
  get year() { return Math.floor(this.day / DAYS_PER_YEAR) + 1; }
  dateString(tick = this.tick) {
    const day = Math.floor(tick / TICKS_PER_DAY);
    const season = SEASONS[Math.floor(day / DAYS_PER_SEASON) % 4];
    const h = Math.floor((tick % TICKS_PER_DAY) / TICKS_PER_HOUR);
    return `${season} ${(day % DAYS_PER_SEASON) + 1}, Year ${Math.floor(day / DAYS_PER_YEAR) + 1} · ${String(h).padStart(2, '0')}:00`;
  }

  // ------------------------------------------------------------ setup
  init() {
    const { world, rng } = this;
    const biome = BIOMES[this.options.biome];
    generateWorld(world, rng, biome, this.options.map && !validateMap(this.options.map).length ? this.options.map : null);
    placeRuins(this);
    initFish(this);
    const c = world.center;
    for (let k = 0; k < this.options.colonists; k++) {
      const tile = this.findNear(c.x, c.y, 3);
      const p = makeHuman(this, world.tx(tile), world.ty(tile));
      if (rng.chance(0.4)) p.gear.weapon = true;
      world.addPawn(p);
    }
    // a couple of the founders know each other already
    const cols = world.colonists();
    for (const a of cols) for (const b of cols) if (a !== b) changeOpinion(a, b, rng.int(-5, 20));
    // wildlife
    const fauna = (s, n) => Math.max(s === 'boar' ? 0 : 1, Math.round(n * (biome.animals[s] ?? 1)));
    for (let k = 0; k < 3; k++) this.spawnAnimals('deer', fauna('deer', rng.int(3, 6)), null, null, false, true);
    this.spawnAnimals('boar', fauna('boar', rng.int(2, 3)), null, null, false, true);
    this.spawnAnimals('wolf', fauna('wolf', rng.int(2, 3)), null, null, false, true);
    for (const s of MODDED.fauna) this.spawnAnimals(s, fauna(s, rng.int(...(SPECIES[s].wild.herd ?? [2, 4]))), null, null, false, true);
    this.env.temperature = computeTemperature(this);
    updateColonyNeeds(this);
    planProjects(this); // stockpile
    planProjects(this); // campfire site
    // starting supplies, already in the stockpile
    Object.assign(world.inventory, { wood: 70, meal: 20, grain: 25, berries: 10, herbs: 6, stone: 10 });
    for (const [k, n] of Object.entries(biome.start)) world.inventory[k] = (world.inventory[k] ?? 0) + n;
    for (const t of biome.startTech ?? []) if (!this.tech.known.includes(t)) this.tech.known.push(t);
    const scenario = SCENARIOS[this.options.scenario];
    if (scenario.custom) {
      for (const [k, n] of Object.entries(scenario.goods)) world.inventory[k] = (world.inventory[k] ?? 0) + n;
      for (const t of scenario.techs) if (!this.tech.known.includes(t)) this.tech.known.push(t);
    }
    for (const p of cols) register(this, p);
    electLeader(this);
    if (scenario.rival) {
      arrive(this, scenario.rival === true ? null : scenario.rival);
      // two of the founders already listen for the other voice
      for (const p of cols.filter((c) => !c.child).slice(-2)) {
        p.rivalFaith = 60;
        p.faith = Math.min(p.faith, 25);
        p.cultist = true;
      }
      this.society.cultName = this.rival.name;
      this.society.cultFounded = this.tick;
    }
    const land = { temperate: 'a land of deep forests', tundra: 'a cold, wind-scoured tundra', arid: 'a sun-baked steppe', marsh: 'a wet and misty fenland', coast: 'a windswept sea coast' }[this.options.biome] ?? biome.land ?? `${an(biome.name.toLowerCase())}`;
    this.log(`${cols.length} settlers arrive in ${land} and name their camp ${this.colonyName}.`, 'info');
    this.log('You are the Director. They cannot see you — but they will feel you.', 'divine');
    this.recordStats();
  }

  findNear(x, y, r) {
    const { world, rng } = this;
    for (let k = 0; k < 60; k++) {
      const tx = x + rng.int(-r, r), ty = y + rng.int(-r, r);
      if (world.inBounds(tx, ty) && world.passable(world.idx(tx, ty))) return world.idx(tx, ty);
      if (k > 20) r++;
    }
    return world.idx(x, y);
  }

  log(text, kind = 'info', ref = null) {
    if (this.rivalActing) {
      // the deed is the other god's, whatever the power's own words say
      const n = this.rival.name;
      text = text.replace(/\bthe Director's\b/g, `${n}'s`).replace(/\bThe Director's\b/g, `${n[0].toUpperCase() + n.slice(1)}'s`)
        .replace(/\bthe Director\b/g, n).replace(/\bThe Director\b/g, n[0].toUpperCase() + n.slice(1));
      if (kind === 'divine') kind = 'rival';
    }
    const entry = { tick: this.tick, date: this.dateString(), text, kind, ref };
    this.chronicle.push(entry);
    if (this.chronicle.length > 600) this.chronicle.shift();
    onChronicle(this, entry);
    for (const l of this.listeners) l(entry);
  }
  onLog(fn) {
    this.listeners.push(fn);
  }

  // ------------------------------------------------------------ main loop
  step() {
    this.tick++;
    tickEnvironment(this);
    const pawns = this.world.pawns;
    for (let k = 0; k < pawns.length; k++) this.updatePawn(pawns[k]);
    if (this.tick % TICKS_PER_HOUR === 0) this.hourly();
    if (this.tick % TICKS_PER_DAY === 0) this.daily();
    if (this.pendingMeteors.length) {
      const due = this.pendingMeteors.filter((m) => m.at <= this.tick);
      this.pendingMeteors = this.pendingMeteors.filter((m) => m.at > this.tick);
      for (const m of due) this.meteorImpact(m.tile);
    }
    tickStoryteller(this);
    tickDisasters(this);
    tickWilds(this);
    tickSeas(this);
    if (this.tick % 60 === 30) towerVolley(this);
    for (const e of this.effects) e.t++;
    if (this.tick % 10 === 0) this.effects = this.effects.filter((e) => e.t < e.life);
    // tidy creatures that are gone for good
    if (this.tick % 30 === 0) {
      this.world.pawns = this.world.pawns.filter((p) => !(p.left || (p.dead && p.kind === 'animal' && this.tick - p.deathTick > 5) || (p.dead && p.faction === 'raiders' && this.tick - p.deathTick > 5)));
    }
  }

  updatePawn(p) {
    if (p.dead || p.left) return;
    const { world } = this;
    if (p.carriedBy) {
      const c = world.getPawn(p.carriedBy);
      if (!c || c.dead || c.downed) p.carriedBy = null;
      else {
        p.x = c.x; p.y = c.y; p.px = c.px; p.py = c.py; p.moveT = c.moveT;
        return;
      }
    }
    this.tickNeeds(p);
    if (p.attackCd > 0) p.attackCd--;
    if (p.moveT < 1) {
      p.moveT = Math.min(1, p.moveT + 1 / p.moveDur);
      return;
    }
    if (p.downed || p.dead) return;
    // interrupt ordinary work when danger is close
    if (this.tick % 20 === p.id % 20 && p.kind === 'human' && p.faction === 'colony' && !p.mental && p.boat == null && (!p.job || !p.job.combat)) {
      const threat = nearestThreat(this, p, 7);
      const exhausted = p.needs.rest < 0.06 && p.job && p.job.type !== 'sleep' && p.job.type !== 'eat' && !p.job.combat;
      if (threat || exhausted || (p.needs.food < 0.08 && p.job?.type !== 'eat')) {
        if (p.job) this.endJob(p, 'interrupted');
      }
    }
    if (!p.job) {
      if (p.waitUntil > this.tick) return;
      p.job = this.chooseJob(p);
      if (!p.job) {
        p.waitUntil = this.tick + 15 + (p.id % 10);
        return;
      }
      p.job.started = this.tick;
    }
    tickJob(this, p);
    if (p.dead) return;
    if (p.path && p.path.length && p.moveT >= 1) this.beginStep(p);
  }

  chooseJob(p) {
    if (p.kind === 'animal') return SPECIES[p.species].swims ? seaBeastJob(this, p) : chooseAnimalJob(this, p);
    if (p.boat != null) return jobRowHome(this, p);
    if (p.faction === 'raiders') return chooseRaiderJob(this, p);
    if (p.faction === 'traders') return chooseVisitorJob(this, p);
    if (p.faction === 'nomads') return chooseNomadJob(this, p);
    if (p.faction === 'allies') return chooseAllyJob(this, p);
    if (p.faction === 'prisoner') return choosePrisonerJob(this, p);
    if (p.faction === 'released') return leaveMapJob(this, p, 'Heading home');
    if (p.faction === 'emigrant') return leaveMapJob(this, p, `Setting out for ${p.emigrantTo ?? 'a new home'}`);
    if (p.faction === 'colony') return chooseColonistJob(this, p);
    return jobWander(this, p);
  }

  beginStep(p) {
    const { world } = this;
    const next = p.path[0];
    const sailing = afloat(p);
    if (!(sailing ? world.terrain[next] <= T.WATER : world.passable(next) && !(world.wallCount && world.blocks(next, p))) || (world.fire[next] > 0.4 && !p.job?.combat && p.job?.type !== 'firefight')) {
      p.path = null;
      return;
    }
    p.path.shift();
    const nx = world.tx(next), ny = world.ty(next);
    const diag = nx !== p.x && ny !== p.y ? 1.41 : 1;
    let speed = SPECIES[p.species].speed;
    if (p.kind === 'human') {
      if (p.hp < 60) speed *= 0.7;
      if (p.child) speed *= 0.85;
      if (p.carry) speed *= 0.9;
      if (p.mental?.type === 'berserk') speed *= 1.2;
    }
    if (p.carrying) speed *= 0.6;
    if (p.job?.type === 'flee') speed *= 1.15;
    if (p.faction === 'colony' && world.foot[next] < 65535) world.foot[next]++;
    p.px = p.x; p.py = p.y;
    p.x = nx; p.y = ny;
    p.moveT = 0;
    // a boat under oar is about as quick as walking on open ground
    p.moveDur = Math.max(1, Math.round((3 * (sailing ? 1.1 : world.moveCost(next, p)) * diag) / speed));
  }

  endJob(p, reason) {
    const job = p.job;
    if (!job) return;
    p.job = null;
    if (reason === 'failed') p.waitUntil = this.tick + this.rng.int(20, 50);
    if (job.onEnd) job.onEnd(this, p, reason);
    this.world.releaseAll(p.id);
    p.path = null;
    p.asleep = false;
    if (p.carry && reason !== 'done' && !p.carry.stolen) {
      if (job.type === 'eat' && p.faction === 'colony') {
        // a half-eaten meal goes back to the stores rather than the dirt
        this.world.inventory[p.carry.type] += p.carry.qty;
        p.carry = null;
        return;
      }
      this.world.dropItem(hereOf(this.world, p), p.carry.type, p.carry.qty);
      p.carry = null;
    }
    if (p.inBed && !p.downed) p.inBed = null;
  }

  tickNeeds(p) {
    const n = p.needs;
    const human = p.kind === 'human';
    const hunger = human ? traitVal(p, 'hunger', 1) : SPECIES[p.species].predator ? 1.3 : 0.7;
    n.food = Math.max(0, n.food - (1.1 * hunger * (p.asleep || p.downed ? 0.6 : 1)) / TICKS_PER_DAY);
    if (!human) return;
    if (!p.asleep) n.rest = Math.max(0, n.rest - 1 / (17 * TICKS_PER_HOUR));
    n.joy = Math.max(0, n.joy - 1 / (1.6 * TICKS_PER_DAY));
    if ((this.tick + p.id) % 10 === 0) {
      const world = this.world;
      const i = world.idx(p.x, p.y);
      const temp = this.env.temperature;
      const heat = world.warmthAt(p.x, p.y);
      const shelter = world.shelterAt(i);
      // clothing and shelter keep out the cold; only shade and water help with heat
      // a hearth burning in the hut, and a fur parka, keep the worst of winter out
      const hearth = (shelter && this.colony.hearthLit ? 12 : 0) + (shelter && this.artifacts.includes('emberstone') ? 6 : 0);
      const coat = (p.gear?.coat ? 14 : 0) + (p.gear?.clothes ? 4 : 0) + heirloomBonus(p, 'warmth');
      const effCold = temp + 10 + heat + (shelter ? 16 : 0) + hearth + coat + (p.asleep || p.inBed ? 4 : 0);
      const effHeat = temp + heat * 0.5 - (shelter ? 7 : 0) - (world.terrain[i] <= T.WATER ? 8 : 0);
      p.feltTemp = effCold < 5 ? effCold : effHeat > 36 ? effHeat : temp;
      let delta;
      if (effCold < 5) delta = -(5 - effCold) / 60;
      else if (effHeat > 36) delta = -(effHeat - 36) / 50;
      else delta = 0.4;
      n.warmth = Math.max(0, Math.min(1, n.warmth + (delta * 10) / TICKS_PER_HOUR));
    }
  }

  // ------------------------------------------------------------ hourly / daily
  hourly() {
    const { world, rng } = this;
    hourlyFronts(this);
    updateColonyNeeds(this);
    if (this.hour % 3 === 1) planProjects(this);
    const cols = world.colonists();
    for (const p of world.pawns) {
      if (p.dead || p.left) continue;
      this.hourlyHealth(p);
    }
    for (const p of cols) {
      if (p.dead) continue;
      this.computeMood(p);
      this.checkMental(p);
      p.fear = Math.max(0, p.fear - 0.25);
      if (p.inspiredUntil && p.inspiredUntil < this.tick) p.inspiredUntil = 0;
      if (p.prophet && !p.downed) {
        for (const o of cols) if (o !== p && cheb(o.x, o.y, p.x, p.y) < 8) o.faith = Math.min(100, o.faith + 0.3 * traitVal(o, 'faith', 1));
      }
      // faith slowly fades without reminders
      if (p.faith > 20 && !p.prophet) p.faith -= 0.05;
      if (world.corpses.some((c) => !c.buried && c.faction === 'colony' && cheb(world.tx(c.tile), world.ty(c.tile), p.x, p.y) < 6)) addThought(this, p, 'sawCorpse');
    }
    hourlySocial(this);
    hourlySociety(this);
    hourlyLore(this);
    if (this.rival) hourlyRival(this);
    if (this.nomads.bands.length) hourlyNomads(this);
    hourlyFactions(this);
    // favor
    const d = this.director;
    d.maxFavor = favorCap(this);
    let regen = 0.5;
    for (const p of cols) if (!p.cultist) regen += (p.faith / 100) * 0.28 + (p.fear / 100) * 0.2 + (p.prophet ? 0.15 : 0);
    d.regen = regen;
    d.favor = Math.min(d.maxFavor, d.favor + regen);
    if (d.fertilityUntil && d.fertilityUntil < this.tick) {
      d.fertility = 1;
      d.fertilityUntil = 0;
    }
    hourlyDirector(this);
    this.updateRaids();
    this.updateCaravans();
    if (this.hour % 6 === 0) this.recordStats();
    // extinction
    const alive = cols.filter((p) => !p.dead).length;
    if (!alive && !this.extinct && this.tick > TICKS_PER_HOUR * 8) {
      this.extinct = true;
      this.log(`The last light of ${this.colonyName} has gone out. The colony has fallen.`, 'death');
    } else if (alive && this.extinct) {
      this.extinct = false;
      this.log(`Life returns to ${this.colonyName}.`, 'good');
    }
    this.stats.peakPop = Math.max(this.stats.peakPop, alive);
    if (rng.chance(0.002) && WEATHER[this.env.weather].rain > 0 && this.hour > 8 && this.hour < 18) {
      for (const p of cols) addThought(this, p, 'rainbow');
    }
  }

  hourlyHealth(p) {
    const { world } = this;
    // bleeding
    if (p.bleeding > 0) {
      p.hp -= p.bleeding;
      p.bleeding = Math.max(0, p.bleeding - 0.08 - (p.lastTended > this.tick - 480 ? 0.2 : 0));
      if (p.hp <= 0) return kill(this, p, 'blood loss');
    }
    // disease
    if (p.disease) {
      const dz = DISEASES[p.disease.type];
      const careBonus = (p.inBed ? 0.006 : 0) + (p.tendQuality ?? 0) * 0.012 + (world.inventory.herbs > 0 ? 0.002 : 0);
      p.disease.sev += dz.rate * (hasTrait(p, 'frail') ? 1.3 : 1);
      p.disease.immunity += dz.imm + careBonus;
      p.hp -= dz.drain;
      if (p.disease.sev >= 1) return kill(this, p, p.disease.name.toLowerCase());
      if (p.disease.immunity >= 1) {
        this.log(`${p.first} has recovered from ${p.disease.name.toLowerCase()}.`, 'good', p.id);
        p.immune = { ...(p.immune || {}), [p.disease.type]: this.tick + 20 * TICKS_PER_DAY };
        p.disease = null;
      } else {
        for (const o of world.colonists()) {
          if (o !== p && !o.disease && cheb(o.x, o.y, p.x, p.y) <= 2 && this.rng.chance(dz.contagion)) this.infect(o, p.disease.type, true);
        }
      }
    }
    if (p.kind === 'human') {
      if (p.needs.food <= 0) {
        p.hp -= 1.2;
        if (p.hp <= 0) return kill(this, p, 'starvation');
      }
      if (p.needs.warmth <= 0.05) {
        const cold = (p.feltTemp ?? 10) < 20;
        damage(this, p, 2, cold ? 'hypothermia' : 'heatstroke', 'burn');
        if (p.dead) return;
      }
    }
    // natural healing
    if (p.bleeding < 0.2 && p.hp < p.maxHp && !p.disease && (p.kind !== 'human' || p.needs.food > 0)) {
      let rate = p.downed ? 1 : 0.6;
      if (p.inBed) rate = world.buildings.get(p.inBed) && BUILDINGS[world.buildings.get(p.inBed).type].medical ? 2.2 : 1.3;
      else if (p.asleep) rate = 1.1;
      if (p.lastTended > this.tick - 24 * TICKS_PER_HOUR) rate *= 1 + (p.tendQuality ?? 0.3);
      p.hp = Math.min(p.maxHp, p.hp + rate);
      if (p.hp > p.maxHp * 0.95) p.injuries = [];
    }
    // with no one left standing to help, the downed crawl to the stores and struggle up sooner
    const alone = p.faction === 'colony' && p.kind === 'human' && p.downed && !world.colonists(false).length && !this.raids.some((r) => !r.over);
    if (alone && p.needs.food < 0.25) {
      const food = ['meal', 'bread', 'grain', 'cabbage', 'fish', 'berries', 'meat'].find((f) => world.inventory[f] > 0);
      if (food) {
        world.inventory[food]--;
        p.needs.food = Math.min(1, p.needs.food + 0.6);
      }
    }
    if (p.downed && p.hp >= p.maxHp * (alone ? 0.28 : 0.42) && p.bleeding < 0.3) {
      p.downed = false;
      if (p.inBed) {
        p.inBed = null;
        world.releaseAll(p.id);
      }
      if ((p.faction === 'raiders' || p.faction === 'prisoner') && !tryRepent(this, p) && p.faction === 'raiders') p.retreating = true;
      if (p.kind === 'human' && p.faction === 'colony') this.log(`${p.first} is back on their feet.`, 'good', p.id);
    }
    // downed humans in the open slowly worsen if untreated
    if (p.downed && !p.inBed && p.kind === 'human' && p.bleeding < 0.05 && p.hp < 20 && this.rng.chance(0.05)) p.bleeding += 0.3;
  }

  computeMood(p) {
    const parts = [];
    const add = (label, v) => {
      if (Math.abs(v) >= 0.5) parts.push({ label, v: Math.round(v) });
    };
    let m = 50;
    const tm = traitVal(p, 'mood', 0);
    if (tm) add(tm > 0 ? 'Optimist' : 'Pessimist', tm);
    p.thoughts = p.thoughts.filter((t) => t.expires > this.tick);
    for (const t of p.thoughts) add(t.label, t.mood);
    const n = p.needs;
    if (n.food < 0.05) add('Starving', -22);
    else if (n.food < 0.25) add('Hungry', -8);
    if (n.rest < 0.12) add('Exhausted', -10);
    else if (n.rest < 0.3) add('Tired', -4);
    if (n.joy < 0.15) add('Restless and bored', -8);
    else if (n.joy > 0.75) add('Content with life', 5);
    if (n.warmth < 0.3) add((p.feltTemp ?? 10) < 20 ? 'Freezing' : 'Overheated', -12);
    else if (n.warmth < 0.6) add('Uncomfortable temperature', -4);
    if (p.hp < 80) add('In pain', -(80 - p.hp) / 4);
    if (p.disease) add('Sick', -6);
    if (p.faith > 90) add('Zealous faith', 9);
    else if (p.faith > 65) add('Faithful', 5);
    if (p.fear > 45) add('Dread of the Director', -(p.fear - 45) / 3);
    const wm = WEATHER[this.env.weather].mood;
    if (wm < 0) add('Gloomy weather', wm);
    if (hasCondition(this, 'aurora')) add('Gazing at the aurora', 8);
    if (hasCondition(this, 'eclipse')) add('The sun has vanished', -8);
    if (hasCondition(this, 'ashfall')) add('Ash-choked sky', -4);
    if (p.gear?.clothes) add(this.crafts?.known.dyes ? 'Wearing dyed clothes' : 'Wearing fine clothes', 4 + clothesBonus(this));
    if (p.heirloom) add(`Carries ${p.heirloom.name}`, 3);
    if (p.partner) {
      const o = this.world.getPawn(p.partner);
      if (o && !o.dead) add(p.spouse ? 'Married' : 'In a relationship', p.spouse ? 6 : 4);
    }
    if (this.extinct) add('Alone', -10);
    societyMood(this, p, add);
    loreMood(this, p, add);
    feudMood(this, p, add);
    if (this.rival) rivalMood(this, p, add);
    wallMood(this, p, add);
    for (const part of parts) m += part.v;
    p.moodParts = parts.sort((a, b) => a.v - b.v);
    p.moodTarget = Math.max(0, Math.min(100, m));
    const diff = p.moodTarget - p.mood;
    p.mood += Math.sign(diff) * Math.min(Math.abs(diff), 7);
  }

  checkMental(p) {
    if (p.mental) {
      if (this.tick >= p.mental.until) {
        p.mental = null;
        if (p.job) this.endJob(p, 'mental-end');
        addThought(this, p, 'catharsis');
        p.lastBreak = this.tick;
        this.log(`${p.first} has come back to their senses.`, 'info', p.id);
      }
      return;
    }
    if (p.child || p.downed || p.asleep) return;
    if (p.lastBreak && this.tick - p.lastBreak < TICKS_PER_DAY) return;
    if (p.mood >= 28) return;
    const chance = 0.02 + (28 - p.mood) * 0.004;
    if (!this.rng.chance(chance)) return;
    const sev = p.mood >= 16 ? 1 : p.mood >= 7 ? 2 : 3;
    startMentalBreak(this, p, sev);
  }

  daily() {
    const { world, rng } = this;
    dailySpoilage(this);
    dailySocial(this);
    dailySociety(this);
    dailyFactions(this);
    // hearths burn wood through the cold; iron tools once the colony can make them
    if (knows(this, 'hearth') && this.env.temperature < 8 ) {
      const fires = world.countBuildings((b) => b.built && BUILDINGS[b.type].shelter);
      world.inventory.wood = Math.max(0, world.inventory.wood - fires * 2);
    }
    if (knows(this, 'iron')) for (const p of world.colonists()) if (p.gear.tool) p.ironTools = true;
    if (this.dayOfSeason === 0) {
      const s = SEASONS[this.season];
      if (this.season === 0 && this.day > 0) {
        this.log(`A new year dawns over ${this.colonyName}: Year ${this.year}.`, 'info');
        for (const p of world.colonists()) if (!p.child) p.age++;
      }
      this.log(`${s} has come.`, 'info');
    }
    // wildlife breeds, migrates and follows the herds; ruins, beasts and relics
    dailyWilds(this);
    // the herds in the pens, and market day at the stall
    dailyHusbandry(this);
    dailyMarket(this);
    // the families, their deeds and heirlooms, the history book and those who leave
    dailyLegacy(this);
    // the late game: the council of houses, wonders, tales by the fire
    dailyCouncil(this);
    dailyWonders(this);
    dailyLore(this);
    if (this.rival) dailyRival(this);
    dailyNomads(this);
    dailyWalls(this);
    dailyRoads(this);
    dailyCrafts(this);
    dailySeas(this);
    // manhunting rages burn out
    for (const a of world.pawns) {
      if (a.manhunter && a.manhunterUntil && a.manhunterUntil < this.tick) a.manhunter = false;
    }
    // starving wild predators may turn on the colony
    const starving = world.pawns.filter((w) => !w.dead && w.species === 'wolf' && !w.tamed && !w.manhunter && w.needs.food < 0.1);
    if (starving.length && this.season === 3 && rng.chance(0.15)) {
      const w = rng.pick(starving);
      w.manhunter = true;
      w.manhunterUntil = this.tick + TICKS_PER_DAY;
      this.log('A starving wolf has begun stalking the settlers.', 'bad', w.id);
    }
    // blessed tiles fade at the end of each season
    if (this.dayOfSeason === DAYS_PER_SEASON - 1) world.blessed.clear();
  }

  recordStats() {
    const cols = this.world.colonists();
    const alive = cols.filter((p) => !p.dead);
    this.stats.history.push({
      tick: this.tick,
      pop: alive.length,
      food: Math.round(this.world.foodStock()),
      mood: alive.length ? Math.round(alive.reduce((s, p) => s + p.mood, 0) / alive.length) : 0,
      faith: alive.length ? Math.round(alive.reduce((s, p) => s + p.faith, 0) / alive.length) : 0,
      favor: Math.round(this.director.favor),
    });
    if (this.stats.history.length > 500) this.stats.history.shift();
  }

  // ------------------------------------------------------------ colony events
  onBuilt(b, silent = false) {
    const def = BUILDINGS[b.type];
    if (b.type === 'grave') return;
    if (!silent) this.log(`The settlers completed ${an(def.name.toLowerCase())}.`, 'good');
    onWonderBuilt(this, b);
    if (def.wall || def.gate) onWallBuilt(this, b);
    if (b.type === 'shrine') {
      const first = this.world.buildingsOf('shrine').length === 1;
      if (first) {
        this.log('A shrine now stands in your honour. Prayers will strengthen you.', 'divine');
        for (const p of this.world.colonists()) p.faith = Math.min(100, p.faith + 5);
      }
    }
  }

  destroyBuilding(b, reason) {
    const { world } = this;
    if (!world.buildings.has(b.id)) return;
    const def = BUILDINGS[b.type];
    if (b.type !== 'grave' && b.built) this.log(`${capitalize(an(def.name.toLowerCase()))} was ${reason}.`, 'bad');
    // some materials survive
    const tile = world.entrance(b);
    for (const k in b.delivered) {
      const q = Math.floor((b.delivered[k] ?? 0) * (b.built ? 0.25 : 1));
      if (q > 0) world.dropItem(tile, k, q);
    }
    if (def.storage) {
      // stored goods spill or are lost
      const cap = world.storageCapacity() - def.storage;
      if (cap < world.storedTotal()) {
        let excess = world.storedTotal() - Math.max(0, cap);
        for (const k in world.inventory) {
          if (excess <= 0) break;
          const q = Math.min(world.inventory[k], excess);
          world.inventory[k] -= q;
          excess -= q;
          if (q > 2 && this.rng.chance(0.5)) world.dropItem(tile, k, Math.floor(q / 2));
        }
      }
    }
    for (const p of world.pawns) if (p.inBed === b.id) p.inBed = null;
    world.removeBuilding(b);
  }

  farmTilesOf(crop) {
    const id = CROP_IDS.indexOf(crop);
    let n = 0;
    for (const i of this.farmTiles) if (this.world.farm[i] === id) n++;
    return n;
  }

  ignite(tile, intensity) {
    return ignite(this, tile, intensity);
  }

  findGraveSpot() {
    const { world } = this;
    if (!this.graveyard) this.graveyard = chooseGraveyard(this);
    const g = this.graveyard;
    for (let r = 0; r < 10; r++) {
      for (let dy = 0; dy <= r; dy++) {
        for (let dx = 0; dx <= r * 2; dx += 2) {
          if (Math.max(dx / 2, dy) !== r) continue;
          const x = g.x + dx, y = g.y + dy;
          if (!world.inBounds(x, y)) continue;
          const i = world.idx(x, y);
          if (world.isReserved('grave:' + i, -1)) continue;
          if (world.canPlace('grave', x, y) && world.passable(i)) return i;
        }
      }
    }
    return null;
  }

  infect(p, type, quiet = false) {
    if (p.disease || p.dead) return false;
    if (p.immune?.[type] > this.tick) return false;
    const dz = DISEASES[type];
    p.disease = { type, name: dz.name, sev: 0.05, immunity: 0 };
    if (quiet) this.log(`${p.first} has caught the ${dz.name.toLowerCase()}.`, 'bad', p.id);
    return true;
  }

  findEdgeTile() {
    const { world, rng } = this;
    const c = world.idx(world.center.x, world.center.y);
    for (let k = 0; k < 40; k++) {
      const side = rng.int(0, 3);
      const x = side === 0 ? 0 : side === 1 ? world.w - 1 : rng.int(0, world.w - 1);
      const y = side === 2 ? 0 : side === 3 ? world.h - 1 : rng.int(0, world.h - 1);
      const i = world.idx(x, y);
      if (!world.passable(i)) continue;
      if (findPath(world, i, { goal: c, adjacent: true, maxNodes: 30000 })) return i;
    }
    return null;
  }

  spawnRaid(scale = 1, factionId = null) {
    const { world, rng } = this;
    // on the coast, some warbands come by boat and land on the beach
    const beach = BIOMES[this.options.biome]?.sea && rng.chance(0.5) ? findBeach(this) : null;
    const edge = beach ?? this.findEdgeTile();
    if (edge == null) return false;
    const faction = factionId ? factionById(this, factionId) : pickRaider(this);
    const gang = faction?.name ?? rng.pick(RAIDER_GANGS);
    const pop = this.colony.pop ?? 3;
    const early = this.day < 15 ? 0.7 : 1;
    const n = Math.max(1, Math.min(16, Math.round((1 + pop * 0.3) * scale * early + rng.int(0, 1))));
    const raid = { id: world.newId(), gang, factionId: faction?.id ?? null, members: [], start: this.tick, size: n, retreating: false, leader: null };
    const tower = world.buildingsOf('watchtower').some((b) => b.built);
    for (let k = 0; k < n; k++) {
      const t = this.findNear(world.tx(edge), world.ty(edge), 2);
      const r = makeRaider(this, world.tx(t), world.ty(t), gang);
      r.raidId = raid.id;
      r.fromFaction = faction?.id ?? null;
      if (k === 0 && n >= 3) {
        // a warlord leads larger raids; if they fall, the rest lose heart
        r.raidLeader = true;
        r.skills.combat = Math.min(20, r.skills.combat + 3);
        r.gear.weapon = true;
        r.hp = r.maxHp = r.maxHp * 1.25;
        raid.leader = r.id;
      }
      // spotted from the watchtower: the raiders are seen long before they strike
      if (tower) r.waitUntil = this.tick + 90;
      world.addPawn(r);
      raid.members.push(r.id);
    }
    this.raids.push(raid);
    raid.bySea = beach != null;
    if (raid.bySea) this.log('Longboats run up onto the beach, and warriors leap into the surf!', 'bad');
    const lead = raid.leader ? world.getPawn(raid.leader) : null;
    this.log(`Raiders! ${n} warriors of ${gang} are coming${lead ? `, led by ${lead.first}` : ''}.`, 'bad', lead?.id ?? null);
    if (tower) this.log('Lookouts in the watchtower sound the horn: the settlers have time to ready themselves.', 'info');
    this.effects.push({ type: 'alert', x: world.tx(edge), y: world.ty(edge), t: 0, life: 240 });
    this.stats.raids = (this.stats.raids ?? 0) + 1;
    this.lastRaidFrom = { x: world.tx(edge), y: world.ty(edge) };
    onRaidStart(this, raid);
    return true;
  }

  updateRaids() {
    const { world } = this;
    for (const raid of this.raids) {
      const members = raid.members.map((id) => world.getPawn(id)).filter(Boolean);
      const active = members.filter((m) => !m.dead && !m.downed && !m.left);
      const colonistsUp = world.colonists(false).length;
      const leader = raid.leader ? world.getPawn(raid.leader) : null;
      const leaderFell = leader && (leader.dead || leader.downed || leader.faction !== 'raiders');
      if (!raid.retreating && (leaderFell || active.length <= raid.size * 0.5 || this.tick - raid.start > 1.3 * TICKS_PER_DAY || colonistsUp === 0)) {
        raid.retreating = true;
        if (leaderFell && active.length) this.log(`${leader.first} has fallen — ${raid.gang} lose heart.`, 'good', leader.id);
        for (const m of active) {
          m.retreating = true;
          if (m.job) this.endJob(m, 'retreat');
        }
        if (active.length) this.log(`${capitalize(raid.gang)} ${colonistsUp ? 'are retreating' : 'are sacking the colony'}.`, colonistsUp ? 'good' : 'bad');
      }
      if (!active.length && !raid.over) {
        raid.over = true;
        raidEnded(this, raid);
        const killed = members.filter((m) => m.dead).length;
        const f = factionById(this, raid.factionId);
        if (f && f.kind === 'settlement' && killed) changeAttitude(this, f, -3 * killed, `${killed} of their warriors died`);
        for (const a of world.pawns) {
          if (a.faction === 'allies' && !a.dead) {
            const af = factionById(this, a.allyOf);
            if (af && !raid.thanked?.includes(af.id)) {
              raid.thanked = [...(raid.thanked ?? []), af.id];
              changeAttitude(this, af, 6, 'fought side by side');
            }
          }
        }
        if (world.colonists().length) {
          this.log(killed ? `The raid is over. ${killed} of ${raid.gang} lie dead.` : `${capitalize(raid.gang)} have been driven off.`, 'good');
          for (const p of world.colonists()) addThought(this, p, 'victory');
        }
      }
    }
    this.raids = this.raids.filter((r) => !r.over || this.tick - r.start < TICKS_PER_DAY);
  }

  spawnWanderer() {
    const { world } = this;
    const edge = this.findEdgeTile();
    if (edge == null) return null;
    const p = makeHuman(this, world.tx(edge), world.ty(edge));
    world.addPawn(p);
    addThought(this, p, 'newHome');
    const best = Object.entries(p.skills).sort((a, b) => b[1] - a[1])[0][0];
    const trait = p.traits.length ? TRAITS[p.traits[0]].name.toLowerCase() + ' ' : '';
    this.log(`${p.name}, a ${trait}${SKILL_TITLES[best]} of ${p.age}, has wandered in and asks to join ${this.colonyName}.`, 'good', p.id);
    this.extinct = false;
    return p;
  }

  spawnCaravan(kin = null) {
    const { world, rng } = this;
    // with a dock, traders often come by water and tie up at the quay
    const landing = bargeLanding(this);
    const quay = landing != null && rng.chance(0.65) ? landing : null;
    const edge = quay ?? this.findEdgeTile();
    if (edge == null) return false;
    const from = kin ?? pickTrader(this);
    const caravan = { id: world.newId(), members: [], traded: false, arrived: this.tick, factionId: from?.id ?? null };
    const n = rng.int(2, 3);
    for (let k = 0; k < n; k++) {
      const t = this.findNear(world.tx(edge), world.ty(edge), 2);
      const p = makeHuman(this, world.tx(t), world.ty(t), { faction: 'traders' });
      p.leaveAt = this.tick + 14 * TICKS_PER_HOUR;
      p.gear.weapon = true;
      world.addPawn(p);
      caravan.members.push(p.id);
    }
    caravan.goods = {
      herbs: rng.int(4, 12), iron: rng.int(8, 25), meal: rng.int(10, 30), tools: rng.int(0, 3), weapons: rng.int(0, 2), bows: rng.int(0, 2), parkas: this.season >= 2 ? rng.int(1, 4) : rng.int(0, 1),
      grain: rng.int(0, 30), flax: rng.int(0, 10), cloth: rng.int(0, 4),
      chicken: rng.chance(0.6) ? rng.int(1, 4) : 0, goat: rng.chance(0.4) ? rng.int(1, 2) : 0,
    };
    if (quay != null) {
      caravan.barge = true;
      for (const k in caravan.goods) caravan.goods[k] = Math.round(caravan.goods[k] * 1.5);
      for (const id of caravan.members) {
        const m = world.getPawn(id);
        if (m) m.leaveAt = this.tick + 20 * TICKS_PER_HOUR;
      }
    }
    this.caravans.push(caravan);
    if (kin) this.log(`${n} of the folk of ${kin.name} are on the road, coming to visit their kin${quay != null ? ' by barge' : ''}.`, 'good');
    else this.log(quay != null ? `A trade barge${from ? ` from ${from.name}` : ''} ties up at the dock, heavy with goods.` : `A trade caravan of ${n} merchants${from ? ` from ${from.name}` : ''} approaches.`, 'good');
    return true;
  }

  updateCaravans() {
    const { world } = this;
    for (const cv of this.caravans) {
      if (cv.traded) continue;
      const members = cv.members.map((id) => world.getPawn(id)).filter((m) => m && !m.dead && !m.left);
      if (!members.length) {
        cv.traded = true;
        continue;
      }
      if (!members.some((m) => cheb(m.x, m.y, world.center.x, world.center.y) < 9)) continue;
      cv.traded = true;
      sellTrinkets(this, cv);
      this.trade(cv);
      if (cv.kin) kinArrive(this, cv);
    }
    this.caravans = this.caravans.filter((c) => !c.traded || this.tick - c.arrived < TICKS_PER_DAY);
  }

  trade(cv) {
    const { world } = this;
    const c = this.colony;
    const inv = world.inventory;
    // a market stall gets better prices from the merchants
    const market = hasMarket(this);
    const rate = (market ? 1.15 : 1) * (cv.barge ? 1.08 : 1);
    const reserve = reserveOf(this);
    let budget = (inv.silver ?? 0) * rate;
    const spare = {};
    for (const k in VALUE) {
      if (k === 'silver') continue;
      const s = Math.max(0, (inv[k] ?? 0) - (reserve[k] ?? 0));
      spare[k] = s;
      budget += s * VALUE[k] * rate;
    }
    const bought = [];
    let spent = 0;
    for (const k of wishesOf(this)) {
      while ((cv.goods[k] ?? 0) > 0 && spent + VALUE[k] <= budget * 0.9) {
        cv.goods[k]--;
        spent += VALUE[k];
        inv[k]++;
        bought.push(k);
      }
    }
    // farm animals, when there is room in the pens
    let room = penCapacity(world) - livestock(world).length;
    for (const sp of ['chicken', 'goat']) {
      while (room > 0 && (cv.goods[sp] ?? 0) > 0 && spent + ANIMAL_PRICE[sp] <= budget * 0.9) {
        cv.goods[sp]--;
        spent += ANIMAL_PRICE[sp];
        room--;
        addLivestock(this, sp, 1, world.center.x, world.center.y);
        bought.push(sp === 'chicken' ? 'chickens' : 'goats');
      }
    }
    // pay with silver first, then with spare goods
    let owed = spent / rate;
    const coins = Math.min(inv.silver ?? 0, Math.ceil(owed));
    inv.silver = (inv.silver ?? 0) - coins;
    owed -= coins;
    for (const k of Object.keys(spare).sort((a, b) => spare[b] * VALUE[b] - spare[a] * VALUE[a])) {
      while (owed > 0 && spare[k] > 0) {
        spare[k]--;
        inv[k]--;
        owed -= VALUE[k];
      }
    }
    if (!bought.length) {
      this.log('The caravan found nothing worth trading and moves on.', 'info');
      return;
    }
    const counts = {};
    for (const k of bought) counts[k] = (counts[k] ?? 0) + 1;
    const desc = Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(', ');
    this.log(`The settlers traded ${coins ? `${coins} silver and ` : ''}their surplus for ${desc}.`, 'good');
    const f = factionById(this, cv.factionId);
    if (f) changeAttitude(this, f, 3);
    for (const p of world.colonists()) addThought(this, p, 'traded');
  }

  spawnAnimals(species, n, x, y, manhunter = false, quiet = false) {
    const { world } = this;
    let ax = x, ay = y;
    if (ax == null) {
      const edge = quiet ? this.randomWildTile() : this.findEdgeTile();
      if (edge == null) return 0;
      ax = world.tx(edge);
      ay = world.ty(edge);
    }
    let count = 0;
    for (let k = 0; k < n; k++) {
      const t = this.findNear(ax, ay, 2);
      const a = makeAnimal(this, species, world.tx(t), world.ty(t));
      a.home = { x: ax, y: ay };
      if (manhunter) {
        a.manhunter = true;
        a.manhunterUntil = this.tick + this.rng.int(14, 22) * TICKS_PER_HOUR;
        a.needs.food = 0.2;
      }
      world.addPawn(a);
      count++;
    }
    return count;
  }

  randomWildTile() {
    const { world, rng } = this;
    for (let k = 0; k < 100; k++) {
      const x = rng.int(2, world.w - 3), y = rng.int(2, world.h - 3);
      if (cheb(x, y, world.center.x, world.center.y) < 18) continue;
      const i = world.idx(x, y);
      if (world.passable(i) && world.terrain[i] !== T.WATER) return i;
    }
    return null;
  }

  lightning(x, y, divine) {
    const { world } = this;
    this.effects.push({ type: 'bolt', x, y, t: 0, life: 22 });
    this.env.flash = 6;
    const i = world.idx(x, y);
    let hitName = null;
    for (const p of world.pawnsNear(x, y, 1.5)) {
      const direct = p.x === x && p.y === y;
      damage(this, p, direct ? 55 + this.rng.int(0, 30) : 12, 'a lightning strike', 'burn');
      if (direct && p.kind === 'human') {
        hitName = p.first;
        addThought(this, p, 'struck');
      }
    }
    const bid = world.buildingAt[i];
    if (bid >= 0) {
      const b = world.buildings.get(bid);
      b.hp -= 30;
      if (b.hp <= 0) this.destroyBuilding(b, 'shattered by lightning');
    }
    ignite(this, i, 0.9);
    if (divine) {
      witness(this, x, y, 14, 'wrath', 0.6);
      this.log(hitName ? `Lightning strikes ${hitName} from a clear sky!` : 'Lightning strikes at the Director\'s command.', 'divine');
    } else if (hitName) this.log(`${hitName} was struck by lightning!`, 'bad');
  }

  meteorImpact(tile) {
    const { world, rng } = this;
    const x0 = world.tx(tile), y0 = world.ty(tile);
    this.effects.push({ type: 'impact', x: x0, y: y0, t: 0, life: 60 });
    this.env.flash = 10;
    this.env.shake = 60;
    for (const p of world.pawnsNear(x0, y0, 3.5)) {
      const d = Math.hypot(p.x - x0, p.y - y0);
      damage(this, p, 90 * (1 - d / 4), 'a falling star', 'burn');
    }
    for (const b of [...world.buildings.values()]) {
      const d = Math.hypot(b.x + b.w / 2 - x0, b.y + b.h / 2 - y0);
      if (d < 3.5) {
        b.hp -= 80 * (1 - d / 4);
        if (b.hp <= 0) this.destroyBuilding(b, 'obliterated by a meteor');
      }
    }
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (!world.inBounds(x, y)) continue;
      const i = world.idx(x, y);
      const d2 = dx * dx + dy * dy;
      if (d2 <= 2) {
        if (world.terrain[i] > T.WATER) world.setTerrain(i, T.DIRT);
        world.setPlant(i, P.NONE);
      } else if (d2 <= 10 && rng.chance(0.5)) ignite(this, i, 1);
    }
    world.dropItem(tile, 'iron', rng.int(18, 32));
    world.dropItem(tile, 'stone', rng.int(8, 16));
    witness(this, x0, y0, 30, 'wrath', 1.4);
    this.log('A meteor slams into the earth! Iron glints in the smoking crater.', 'divine');
  }

  earthquake() {
    const { world, rng } = this;
    this.env.shake = 150;
    for (const b of [...world.buildings.values()]) {
      if (b.type === 'grave') continue;
      b.hp -= rng.int(15, 65);
      if (b.hp <= 0) this.destroyBuilding(b, 'brought down by the quake');
    }
    for (const p of world.pawns) {
      if (p.dead || p.kind !== 'human') continue;
      if (rng.chance(0.35)) damage(this, p, rng.int(4, 22), 'the earthquake', 'blunt');
    }
    let exposed = 0;
    for (let k = 0; k < 3000 && exposed < 18; k++) {
      const i = rng.int(0, world.w * world.h - 1);
      if (world.terrain[i] === T.ROCK && rng.chance(0.3)) {
        world.setTerrain(i, T.ORE);
        exposed++;
      }
    }
    witness(this, 0, 0, Infinity, 'wrath', 1.3);
    this.log('The ground heaves and splits. New iron veins glint in the broken rock.', 'divine');
  }

  resurrectAt(tile) {
    const { world } = this;
    const x = world.tx(tile), y = world.ty(tile);
    let pawnId = null, source = null;
    for (const c of world.corpses) {
      if (c.faction === 'colony' && !c.carriedBy && cheb(world.tx(c.tile), world.ty(c.tile), x, y) <= 1) {
        pawnId = c.id;
        source = c;
        break;
      }
    }
    if (pawnId == null) {
      const bid = world.buildingAt[tile];
      const g = bid >= 0 ? world.buildings.get(bid) : null;
      if (g && g.type === 'grave' && g.faction === 'colony') {
        const dead = world.pawns.find((p) => p.dead && p.name === g.epitaph);
        if (dead) {
          pawnId = dead.id;
          source = g;
        }
      }
    }
    const p = pawnId != null ? world.getPawn(pawnId) : null;
    if (!p || !p.dead) return 'Choose the body or grave of a fallen settler.';
    if (source.type === 'grave') world.removeBuilding(source);
    else world.corpses = world.corpses.filter((c) => c !== source);
    Object.assign(p, {
      dead: false, hp: 70, downed: false, bleeding: 0, injuries: [], disease: null, job: null, path: null, x, y, px: x, py: y,
      moveT: 1, carry: null, mental: null, inBed: null, carriedBy: null,
    });
    p.needs.food = Math.max(p.needs.food, 0.6);
    p.needs.warmth = 1;
    p.needs.rest = 0.8;
    p.faith = Math.min(100, p.faith + 50);
    addThought(this, p, 'blessed');
    const deathThoughts = new Set(['friendDied', 'colonistDied', 'partnerDied', 'childDied', 'parentDied']);
    for (const o of world.colonists()) if (o !== p) o.thoughts = o.thoughts.filter((t) => !deathThoughts.has(t.key));
    this.effects.push({ type: 'glow', x, y, t: 0, life: 150, color: '#fff6d0' });
    witness(this, x, y, Infinity, 'miracle', 2);
    this.stats.deaths = Math.max(0, this.stats.deaths - 1);
    this.extinct = false;
    this.log(`${p.name} rises from death, gasping, alive.`, 'divine', p.id);
    return null;
  }

  // ------------------------------------------------------------ queries for the UI
  describeTile(i) {
    const { world } = this;
    return { tile: i, x: world.tx(i), y: world.ty(i) };
  }
}

