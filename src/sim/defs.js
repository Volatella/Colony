// Static game definitions: time, terrain, items, buildings, traits.

export const TICKS_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const TICKS_PER_DAY = TICKS_PER_HOUR * HOURS_PER_DAY;
export const DAYS_PER_SEASON = 10;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const DAYS_PER_YEAR = DAYS_PER_SEASON * SEASONS.length;
export const TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_YEAR;
/** Base temperature (°C) for each season. */
export const SEASON_TEMP = [12, 24, 9, -7];

// ---------------------------------------------------------------- terrain
export const T = {
  DEEP: 0,
  WATER: 1,
  SAND: 2,
  GRASS: 3,
  SOIL: 4,
  DIRT: 5,
  ROCK: 6,
  ORE: 7,
  MARSH: 8,
};

export const TERRAIN = [
  { name: 'Deep water', color: [28, 58, 96], passable: false, buildable: false, fert: 0, cost: 99 },
  { name: 'Shallow water', color: [52, 96, 138], passable: true, buildable: false, fert: 0, cost: 3 },
  { name: 'Sand', color: [196, 180, 128], passable: true, buildable: true, fert: 0.2, cost: 1.3 },
  { name: 'Grass', color: [92, 134, 66], passable: true, buildable: true, fert: 0.75, cost: 1 },
  { name: 'Rich soil', color: [104, 82, 52], passable: true, buildable: true, fert: 1.25, cost: 1 },
  { name: 'Bare earth', color: [128, 108, 80], passable: true, buildable: true, fert: 0.5, cost: 1 },
  { name: 'Rock', color: [104, 104, 110], passable: false, buildable: false, fert: 0, cost: 99, mine: 'stone' },
  { name: 'Iron vein', color: [128, 96, 88], passable: false, buildable: false, fert: 0, cost: 99, mine: 'iron' },
  { name: 'Marsh', color: [74, 104, 78], passable: true, buildable: false, fert: 0.4, cost: 2.2 },
];

// ---------------------------------------------------------------- plants
export const P = { NONE: 0, TREE: 1, BUSH: 2, CROP: 3 };

export const CROPS = {
  grain: { name: 'Grain', days: 6, yield: 4, item: 'grain', color: [214, 186, 92] },
  herbs: { name: 'Healroot', days: 8, yield: 2, item: 'herbs', color: [110, 190, 120] },
  cabbage: { name: 'Cabbage', days: 5, yield: 3, item: 'cabbage', color: [150, 200, 120], hardy: true, tech: 'cabbage' },
  flax: { name: 'Flax', days: 7, yield: 3, item: 'flax', color: [120, 150, 210], tech: 'weaving' },
  millet: { name: 'Millet', days: 6, yield: 4, item: 'grain', color: [200, 160, 90], dry: true, tech: 'cabbage' },
};

// ---------------------------------------------------------------- items
export const ITEMS = {
  wood: { name: 'Wood', color: '#9a6b3a' },
  stone: { name: 'Stone', color: '#9b9ba3' },
  iron: { name: 'Iron', color: '#b0897a' },
  berries: { name: 'Berries', color: '#c0304a', food: 0.3, raw: true, perish: true },
  grain: { name: 'Grain', color: '#e0c060', food: 0.3, raw: true, perish: true },
  meat: { name: 'Raw meat', color: '#c06060', food: 0.35, raw: true, perish: true },
  meal: { name: 'Meal', color: '#f0a040', food: 0.9, perish: true },
  herbs: { name: 'Healroot', color: '#70c080', medicine: true },
  tools: { name: 'Tools', color: '#a0a8b8', gear: 'tool' },
  weapons: { name: 'Spears', color: '#d0d0e0', gear: 'weapon' },
  bows: { name: 'Bows', color: '#b08850', gear: 'bow' },
  hides: { name: 'Hides', color: '#a0785a' },
  parkas: { name: 'Parkas', color: '#c8a070', gear: 'coat' },
  fish: { name: 'Fish', color: '#90b8c8', food: 0.3, raw: true, perish: true },
  cabbage: { name: 'Cabbage', color: '#98c878', food: 0.28, raw: true, perish: true },
  bread: { name: 'Bread', color: '#d8a860', food: 0.8, perish: true, keeps: true },
  milk: { name: 'Milk', color: '#f0f0e8', food: 0.3, raw: true, perish: true },
  eggs: { name: 'Eggs', color: '#e8dcc0', food: 0.3, raw: true, perish: true },
  flax: { name: 'Flax', color: '#8aa0c8' },
  cloth: { name: 'Cloth', color: '#d8d0e0' },
  tunics: { name: 'Fine clothes', color: '#7a68b0', gear: 'clothes' },
  silver: { name: 'Silver', color: '#d8dce8', compact: true },
};
export const FOOD_ITEMS = ['meal', 'bread', 'meat', 'fish', 'grain', 'cabbage', 'milk', 'eggs', 'berries'];
export const RAW_FOOD = ['meat', 'fish', 'grain', 'cabbage', 'milk', 'eggs', 'berries'];

// ---------------------------------------------------------------- buildings
export const BUILDINGS = {
  stockpile: {
    name: 'Stockpile', w: 3, h: 3, cost: {}, work: 30, storage: 160, flammable: false,
    color: '#7a6a4a', desc: 'An open storage yard.',
  },
  campfire: {
    name: 'Campfire', w: 1, h: 1, cost: { wood: 8 }, work: 60, cook: 1, warmth: 10, light: 7,
    flammable: false, color: '#c4622d', desc: 'Warmth, light and a place to cook.',
  },
  hut: {
    name: 'Hut', w: 3, h: 3, cost: { wood: 45 }, work: 420, beds: 2, shelter: true, flammable: true,
    color: '#8c5e34', roof: '#6b4122', desc: 'Shelter with two sleeping spots.',
  },
  storehouse: {
    name: 'Storehouse', w: 3, h: 3, cost: { wood: 50, stone: 20 }, work: 600, storage: 600,
    preserve: true, flammable: true, color: '#7d6448', roof: '#56402a', desc: 'Large, dry storage that slows spoilage.',
  },
  kitchen: {
    name: 'Kitchen', w: 2, h: 2, cost: { wood: 30, stone: 15 }, work: 380, cook: 2, warmth: 4, light: 4,
    flammable: true, color: '#9b6a42', roof: '#7a3b26', desc: 'Cooks meals twice as fast.',
  },
  shrine: {
    name: 'Shrine', w: 2, h: 2, cost: { stone: 30 }, work: 450, worship: true, worshipMult: 1, flammable: false,
    color: '#b8b0d8', roof: '#d8d0ff', light: 3, desc: 'Where settlers pray to the Director.',
  },
  rivalshrine: {
    name: 'Dark Shrine', w: 2, h: 2, cost: { stone: 20 }, work: 420, flammable: false, rival: true, light: 2,
    color: '#4a3048', roof: '#6a2848', desc: 'Raised by the followers of a rival god. It feeds that god, and you can strike it down.',
  },
  infirmary: {
    name: 'Infirmary', w: 3, h: 3, cost: { wood: 40, stone: 10 }, work: 500, beds: 3, medical: true,
    shelter: true, flammable: true, color: '#c8c0b0', roof: '#a03838', desc: 'Sick and wounded heal faster here.',
  },
  workshop: {
    name: 'Workshop', w: 3, h: 2, cost: { wood: 40, stone: 20 }, work: 520, craft: true, flammable: true,
    color: '#806850', roof: '#4c5a66', desc: 'Crafts tools and spears from wood, stone and iron.',
  },
  barricade: {
    name: 'Barricade', w: 1, h: 1, cost: { wood: 6 }, work: 50, cover: true, flammable: true,
    color: '#7a5a30', desc: 'Sharpened stakes. Defenders beside it are much harder to hit.',
  },
  palisade: {
    name: 'Palisade', w: 1, h: 1, cost: { wood: 8 }, work: 90, wall: true, cover: true, flammable: true, defence: true,
    color: '#6a4a28', desc: 'A wall of sharpened logs. It stops raiders and wild beasts; defenders behind it are hard to hit.',
  },
  gate: {
    name: 'Gate', w: 1, h: 1, cost: { wood: 12 }, work: 140, gate: true, cover: true, flammable: true, defence: true,
    color: '#8a6038', desc: 'Opens for the colony and its friends, and shuts against raiders and wild animals.',
  },
  stonewall: {
    name: 'Stone Wall', w: 1, h: 1, cost: { stone: 10 }, work: 170, wall: true, cover: true, flammable: false, defence: true, tech: 'masonry',
    color: '#8a8a90', desc: 'Dressed stone. It will not burn, and it takes far longer to break.',
  },
  watchtower: {
    name: 'Watchtower', w: 2, h: 2, cost: { wood: 30, stone: 10 }, work: 420, tower: true, flammable: true, light: 3,
    color: '#7a6040', roof: '#5a4a3a', desc: 'Spots raiders early. While a settler is near, lookouts loose arrows at enemies in range.',
  },
  bench: {
    name: 'Study', w: 2, h: 2, cost: { wood: 30, stone: 10 }, work: 350, research: true, flammable: true,
    color: '#7a6a58', roof: '#3e5a70', desc: 'Where settlers puzzle over new ideas. Research happens here.',
  },
  bakery: {
    name: 'Bakery', w: 2, h: 2, cost: { wood: 30, stone: 25 }, work: 420, bake: true, warmth: 5, light: 3, flammable: true, tech: 'baking',
    color: '#a07850', roof: '#8a4a2a', desc: 'Mills grain and bakes it into bread: two loaves from every three measures of grain.',
  },
  well: {
    name: 'Well', w: 1, h: 1, cost: { stone: 20, wood: 5 }, work: 220, well: true, flammable: false, tech: 'wells',
    color: '#7a8a98', desc: 'Water for fields in drought, and for putting out fires.',
  },
  tavern: {
    name: 'Tavern', w: 3, h: 2, cost: { wood: 55, stone: 10 }, work: 520, joy: true, warmth: 6, light: 5, flammable: true, tech: 'tavern',
    color: '#8a5a32', roof: '#5a3a5a', desc: 'Ale, song and company. Recreation here is twice as good, and friendships grow.',
  },
  smithy: {
    name: 'Smithy', w: 2, h: 2, cost: { wood: 25, stone: 35 }, work: 480, craft: true, smith: true, warmth: 6, light: 4, flammable: false, tech: 'bronze',
    color: '#6a6060', roof: '#3a3a40', desc: 'A forge: tools, spears and bows are made twice as fast.',
  },
  house: {
    name: 'Stone House', w: 3, h: 3, cost: { stone: 45, wood: 15 }, work: 640, beds: 3, shelter: true, warmth: 3, flammable: false, tech: 'masonry',
    color: '#8a8890', roof: '#5a5060', desc: 'A warm stone house with three beds. It will not burn.',
  },
  temple: {
    name: 'Temple', w: 3, h: 3, cost: { stone: 70, wood: 30 }, work: 1300, worship: true, worshipMult: 1.6, flammable: false, light: 5, era: 1,
    color: '#c8c0a8', roof: '#e0d0a0', desc: 'A pillared temple of dressed stone. Worship here swells your Favor far more than at a shrine.',
  },
  greattemple: {
    name: 'Great Temple', w: 4, h: 4, cost: { stone: 160, wood: 60, iron: 20 }, work: 3600, worship: true, worshipMult: 2.5, flammable: false, light: 8, era: 2, wonder: true,
    color: '#e0d8c0', roof: '#f0d070', desc: 'A wonder of the age, raised to the Director. It takes many hands and many days, and its worship is mighty.',
  },
  pen: {
    name: 'Animal Pen', w: 4, h: 4, cost: { wood: 24 }, work: 180, pen: true, flammable: true,
    color: '#7a6040', desc: 'A fenced paddock where tamed goats and chickens graze, breed and give milk and eggs.',
  },
  loom: {
    name: 'Loom', w: 2, h: 2, cost: { wood: 30 }, work: 360, flammable: true, tech: 'weaving', light: 2,
    color: '#8a7058', roof: '#6a5a8a', desc: 'Weaves flax into cloth. Cloth is sewn into fine clothes at the workshop.',
  },
  market: {
    name: 'Market Stall', w: 3, h: 2, cost: { wood: 40, stone: 10 }, work: 420, flammable: true, tech: 'trade', light: 2,
    color: '#8a6a42', roof: '#b04a3a', desc: 'Every few days the colony sells its surplus to a neighbour for silver, and buys what it lacks. Caravans pay better here.',
  },
  dock: {
    name: 'Dock', w: 2, h: 2, cost: { wood: 30 }, work: 320, dock: true, flammable: true, tech: 'boats',
    color: '#7a5a38', desc: 'A timber pier on open water. Fishing boats are built and moored here, and trade barges tie up alongside.',
  },
  lighthouse: {
    name: 'Lighthouse', w: 2, h: 2, cost: { stone: 50, wood: 15 }, work: 700, flammable: false, tech: 'navigation', light: 9,
    color: '#d8d0c0', roof: '#b03a2a', desc: 'Its beacon warns the boats of squalls in time to run for harbour, and guides voyages home.',
  },
  // wonders of the late game (wonders.js): raised one at a time, each with a lasting effect
  library: {
    name: 'Great Library', w: 4, h: 3, cost: { stone: 120, wood: 80, iron: 10 }, work: 3000, research: true, wonder: true, era: 2, flammable: false, light: 4,
    color: '#b8a888', roof: '#5a6a8a', desc: 'A hall of scrolls and slates. All research is half again as fast, and the history book records more.',
  },
  granary: {
    name: 'Great Granary', w: 4, h: 3, cost: { stone: 140, wood: 60 }, work: 2600, storage: 800, preserve: true, wonder: true, era: 2, flammable: false,
    color: '#a89068', roof: '#7a5a3a', desc: 'Vaulted stone bins on raised floors. Food spoils half as fast, and in a famine its reserve is opened to all.',
  },
  grandhall: {
    name: 'Grand Hall', w: 4, h: 4, cost: { stone: 150, wood: 90, iron: 20 }, work: 3400, joy: true, warmth: 6, light: 6, wonder: true, era: 2, flammable: false,
    color: '#9a7a58', roof: '#7a2a2a', desc: 'A great timbered hall on stone footings. Every settler takes pride in it; the council of houses sits here, and festivals are held under its roof.',
  },
  beacon: {
    name: 'Great Beacon', w: 2, h: 2, cost: { stone: 140, iron: 15, wood: 40 }, work: 2400, wonder: true, era: 2, flammable: false, light: 12, coastal: true,
    color: '#d8d0b8', roof: '#e8b040', desc: 'A tower of fire on the shore, seen for leagues. Squalls and voyages take far fewer boats, and sea raiders are spotted long before they land.',
  },
  grave: {
    name: 'Grave', w: 1, h: 1, cost: {}, work: 50, flammable: false, color: '#5a5048', desc: 'Here lies a settler.',
  },
};

// ---------------------------------------------------------------- pawn traits
export const TRAITS = {
  industrious: { name: 'Industrious', desc: 'Works 25% faster.', work: 1.25 },
  lazy: { name: 'Lazy', desc: 'Works 25% slower and idles more.', work: 0.75 },
  brave: { name: 'Brave', desc: 'Fights rather than flees.', brave: true },
  coward: { name: 'Cowardly', desc: 'Flees from danger at once.', coward: true },
  kind: { name: 'Kind', desc: 'Never insults; makes friends easily.', social: 1.5 },
  abrasive: { name: 'Abrasive', desc: 'Prone to insulting others.', social: 0.5 },
  glutton: { name: 'Gluttonous', desc: 'Gets hungry faster.', hunger: 1.3 },
  devout: { name: 'Devout', desc: 'Faith in the Director comes easily.', faith: 1.6 },
  skeptic: { name: 'Skeptic', desc: 'Doubts the Director exists.', faith: 0.4 },
  optimist: { name: 'Optimist', desc: 'Permanent mood bonus.', mood: 8 },
  pessimist: { name: 'Pessimist', desc: 'Permanent mood penalty.', mood: -8 },
  tough: { name: 'Tough', desc: 'Takes half damage.', toughness: 0.5 },
  frail: { name: 'Frail', desc: 'Takes extra damage and sickens easily.', toughness: 1.4 },
  nightowl: { name: 'Night owl', desc: 'Sleeps by day, works by night.', nightowl: true },
  pyromaniac: { name: 'Pyromaniac', desc: 'Sometimes starts fires when upset.', pyro: true },
  greenthumb: { name: 'Green thumb', desc: 'Exceptional with plants.', farmBonus: 4 },
};
export const TRAIT_CONFLICTS = [
  ['industrious', 'lazy'], ['brave', 'coward'], ['kind', 'abrasive'], ['devout', 'skeptic'],
  ['optimist', 'pessimist'], ['tough', 'frail'],
];

export const SKILLS = ['farming', 'construction', 'mining', 'cooking', 'combat', 'medicine', 'social', 'crafting'];

export const MENTAL_BREAKS = {
  daze: { name: 'Wandering in a daze', severity: 1, hours: [4, 8] },
  binge: { name: 'Food binge', severity: 1, hours: [3, 6] },
  hide: { name: 'Hiding in despair', severity: 1, hours: [6, 12] },
  tantrum: { name: 'Tantrum', severity: 2, hours: [2, 5] },
  firestarting: { name: 'Fire-starting spree', severity: 2, hours: [2, 4] },
  berserk: { name: 'Berserk rage', severity: 3, hours: [1, 3] },
  desertion: { name: 'Deserting the colony', severity: 3, hours: [24, 24] },
};

export const SPECIES = {
  human: { name: 'Human', hp: 100, speed: 1, damage: 9 },
  deer: { name: 'Deer', hp: 50, speed: 1.4, damage: 3, meat: 10, color: '#a07850', timid: true },
  boar: { name: 'Boar', hp: 60, speed: 1.05, damage: 7, meat: 12, color: '#6a5040', retaliates: true },
  wolf: { name: 'Wolf', hp: 48, speed: 1.5, damage: 7, meat: 5, color: '#8a8a90', predator: true, hides: 1, tamable: true },
  goat: { name: 'Goat', hp: 40, speed: 1.2, damage: 4, meat: 8, hides: 1, color: '#c8c0b0', timid: true, tamable: true },
  chicken: { name: 'Chicken', hp: 10, speed: 0.9, damage: 1, meat: 2, color: '#f0e8d8', timid: true, small: true },
  rat: { name: 'Plague rat', hp: 9, speed: 1.25, damage: 2, meat: 0, color: '#5a4a44', pest: true, small: true },
  greatbear: {
    name: 'Great Bear', hp: 320, speed: 1.05, damage: 17, meat: 50, hides: 10, color: '#4a3424', mythic: true, retaliates: true,
    desc: 'A bear the size of a hut, old as the hills. The settlers whisper that it cannot be killed.',
  },
  wyrm: {
    name: 'Ash Wyrm', hp: 400, speed: 0.95, damage: 20, meat: 40, hides: 14, color: '#5a2a2a', mythic: true, retaliates: true, burns: true,
    desc: 'A serpent of cinders that crawled out of the mountain\'s heart. Grass smoulders where it passes.',
  },
  leviathan: {
    name: 'Leviathan', hp: 360, speed: 1.1, damage: 18, meat: 60, hides: 6, color: '#2a4a5a', mythic: true, retaliates: true, swims: true,
    desc: 'A grey-backed thing of the deep, longer than any boat. It rises beneath fishermen and drags them down.',
  },
};
SPECIES.deer.hides = 2;
SPECIES.boar.hides = 2;

// ---------------------------------------------------------------- biomes
/**
 * Each biome shifts the climate and the shape of the land. Temperate is the neutral baseline:
 * every modifier is zero or one, so its worlds are identical to the pre-biome generator.
 * temp: per-season offsets added to SEASON_TEMP. rain: multiplier on rainy weather.
 * elev/moist: shifts to world-generation noise. trees: multiplier on forest density.
 * animals: multipliers on how many of each species the land supports.
 */
export const BIOMES = {
  temperate: {
    name: 'Temperate forest', icon: '♣', temp: [0, 0, 0, 0], rain: 1, elev: 0, moist: 0, trees: 1, fish: 1, squall: 0.3,
    animals: { deer: 1, boar: 1, wolf: 1, goat: 0.7 }, drought: 1, flood: 1, tornado: 1, locusts: 1, disease: 1, start: {},
    desc: 'Mild summers, snowy winters, deep woods and good soil. The land is forgiving.',
  },
  tundra: {
    name: 'Boreal tundra', icon: '❄', temp: [-7, -5, -8, -10], rain: 0.8, elev: 0.02, moist: -0.02, trees: 0.5, fish: 1.7, squall: 0.4,
    animals: { deer: 1.3, boar: 0.3, wolf: 1.5, goat: 0.6 }, drought: 0.2, flood: 0.5, tornado: 0.2, locusts: 0, disease: 0.6,
    start: { meat: 30, hides: 8, parkas: 5 },
    desc: 'A short, cool summer and a long, killing winter. Rich in fish and game, poor in timber. Hearths and fur are life.',
  },
  arid: {
    name: 'Arid steppe', icon: '☼', temp: [5, 9, 6, 7], rain: 0.35, elev: 0, moist: -0.16, trees: 0.35, fish: 0.6, squall: 0.1,
    animals: { deer: 0.8, boar: 1.2, wolf: 0.7, goat: 1.5 }, drought: 2.2, flood: 0.6, tornado: 2, locusts: 2, disease: 0.8,
    start: { grain: 20 }, startTech: ['cabbage'],
    desc: 'Hot, dry and open. Winters are gentle, but droughts, dust devils and locusts haunt every harvest.',
  },
  marsh: {
    name: 'Fen and marsh', icon: '≋', temp: [1, -1, 1, 2], rain: 1.6, elev: -0.025, moist: 0.12, trees: 1.1, fish: 1.6, squall: 0.3,
    animals: { deer: 0.9, boar: 1.3, wolf: 0.8, goat: 0.3 }, drought: 0.3, flood: 1.8, tornado: 0.5, locusts: 0.5, disease: 1.4, start: { herbs: 6 },
    desc: 'Wet, green and teeming. Fish are plentiful and crops never thirst, but floods and fevers come often.',
  },
  coast: {
    name: 'Sea coast', icon: '⚓', temp: [1, -1, 2, 5], rain: 1.2, elev: 0, moist: 0.03, trees: 0.85, fish: 1.5, squall: 1.2, sea: true,
    animals: { deer: 0.9, boar: 0.9, wolf: 0.8, goat: 0.8 }, drought: 0.6, flood: 1, tornado: 0.6, locusts: 0.6, disease: 1,
    start: { fish: 15 }, startTech: ['fishing'],
    desc: 'Salt wind, a long beach and the open sea. Fish are plentiful and winters mild, but squalls blow in off the water and raiders come by boat.',
  },
};

/** What active mods added that the colony acts on by itself: planned buildings, sown crops, wild herds (see mods.js). */
export const MODDED = { buildings: [], crops: [], fauna: [], active: [] };

// ---------------------------------------------------------------- artifacts
/** Relics found in ruins. Each is kept in the colony's stores and grants a lasting effect. */
export const ARTIFACTS = {
  sunidol: { name: 'Sun Idol', icon: '☉', desc: 'A golden idol of a forgotten sun god. The settlers\' faith deepens each day.' },
  starchart: { name: 'Star Chart', icon: '✧', desc: 'Old maps of the heavens. Research is a quarter faster.' },
  emberstone: { name: 'Ember Stone', icon: '◆', desc: 'A stone that is always warm. Shelters are warmer through the cold.' },
  earthmother: { name: 'Earth Mother', icon: '♀', desc: 'A carved fertility figure. Crops grow faster.' },
  warhorn: { name: 'War Horn', icon: '♪', desc: 'Its call steels the heart. Settlers strike harder in battle.' },
  healerbowl: { name: 'Healer\'s Bowl', icon: '◡', desc: 'A bowl carved with healing runes. Wounds are tended more skilfully.' },
};
