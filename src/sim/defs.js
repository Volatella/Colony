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
};
export const FOOD_ITEMS = ['meal', 'bread', 'meat', 'fish', 'grain', 'cabbage', 'berries'];
export const RAW_FOOD = ['meat', 'fish', 'grain', 'cabbage', 'berries'];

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
    name: 'Shrine', w: 2, h: 2, cost: { stone: 30 }, work: 450, worship: true, flammable: false,
    color: '#b8b0d8', roof: '#d8d0ff', light: 3, desc: 'Where settlers pray to the Director.',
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
  wolf: { name: 'Wolf', hp: 48, speed: 1.5, damage: 7, meat: 5, color: '#8a8a90', predator: true },
};
