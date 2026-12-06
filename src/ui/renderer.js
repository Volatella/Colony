// Canvas renderer: terrain, plants, buildings, creatures, weather, light and divine effects.
import { TERRAIN, P, T, BUILDINGS, ITEMS, SPECIES, TICKS_PER_DAY, TICKS_PER_HOUR, CROPS, DAYS_PER_SEASON } from '../sim/defs.js';
import { frontsActive } from '../sim/fronts.js';
import { WEATHER } from '../sim/environment.js';
import { CROP_IDS } from '../sim/world.js';
import { makeNoise } from '../sim/rng.js';
import { berthOf } from '../sim/seas.js';

export const TILE = 16;

/** Biomes recolour the living ground: pale tundra moss, dry steppe grass, dark fen sedge. */
const BIOME_TINT = {
  tundra: { [T.GRASS]: [128, 142, 112], [T.SOIL]: [96, 88, 72], [T.MARSH]: [92, 112, 104] },
  arid: { [T.GRASS]: [150, 146, 78], [T.SOIL]: [128, 96, 60], [T.SAND]: [214, 190, 132] },
  marsh: { [T.GRASS]: [70, 118, 64], [T.SOIL]: [82, 70, 48], [T.MARSH]: [62, 98, 76] },
  coast: { [T.SAND]: [212, 198, 150], [T.DEEP]: [24, 62, 92], [T.GRASS]: [96, 138, 80] },
};

const SKIN = ['#f1c9a5', '#e0ac85', '#c68863', '#9c6644', '#7a4e33', '#f5d6bf'];
const SHIRT = ['#4f7cac', '#a8554a', '#5c8a4f', '#b08a3e', '#7a5c9e', '#3f8f8a', '#c06a8c', '#8a8f9a', '#6e5a3c', '#d08a50'];
const HAIR = ['#2b1d14', '#4a3020', '#7a5230', '#c09050', '#d8c080', '#8a8a8a', '#a03020', '#1a1a1a'];

function hash(n) {
  n = ((n >>> 16) ^ n) * 0x45d9f3b;
  n = ((n >>> 16) ^ n) * 0x45d9f3b;
  return ((n >>> 16) ^ n) >>> 0;
}

export class Renderer {
  constructor(canvas, sim) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, zoom: 2 };
    this.shake = 0;
    this.light = document.createElement('canvas');
    this.lctx = this.light.getContext('2d');
    this.time = 0;
    this.hover = null;
    this.selected = null;
    this.targeting = null;
    this.setSim(sim);
    this.sprites = this.makeSprites();
  }

  setSim(sim) {
    this.sim = sim;
    const { world } = sim;
    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = world.w * TILE;
    this.terrainCanvas.height = world.h * TILE;
    this.tctx = this.terrainCanvas.getContext('2d');
    this.detail = makeNoise(sim.seed + 7);
    world.allDirty = true;
    this.cam.x = world.center.x * TILE;
    this.cam.y = world.center.y * TILE;
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.floor(r.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(r.height * dpr));
    this.dpr = dpr;
    this.light.width = this.canvas.width;
    this.light.height = this.canvas.height;
  }

  // ------------------------------------------------------------ coordinates
  screenToWorld(sx, sy) {
    const z = this.cam.zoom * this.dpr;
    return {
      x: (sx * this.dpr - this.canvas.width / 2) / z + this.cam.x,
      y: (sy * this.dpr - this.canvas.height / 2) / z + this.cam.y,
    };
  }
  screenToTile(sx, sy) {
    const w = this.screenToWorld(sx, sy);
    return { x: Math.floor(w.x / TILE), y: Math.floor(w.y / TILE) };
  }
  clampCam() {
    const { world } = this.sim;
    this.cam.x = Math.max(0, Math.min(world.w * TILE, this.cam.x));
    this.cam.y = Math.max(0, Math.min(world.h * TILE, this.cam.y));
    this.cam.zoom = Math.max(0.5, Math.min(5, this.cam.zoom));
  }

  // ------------------------------------------------------------ sprites
  makeSprites() {
    const mk = (w, h, fn) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      fn(c.getContext('2d'));
      return c;
    };
    // leaf: { hue, sat, light } — or null for a bare winter tree; blossom adds spring flowers
    const tree = (scale, hue, leaf = { sat: 45, light: 24 }, blossom = false) => mk(TILE * 2, TILE * 2, (g) => {
      const cx = TILE, cy = TILE;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(cx + 2, cy + 6 * scale, 8 * scale, 4 * scale, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#5a3d22';
      g.fillRect(cx - 1.5, cy, 3, 7 * scale);
      if (!leaf) {
        // bare branches
        g.strokeStyle = '#4a3420';
        g.lineCap = 'round';
        const branch = (x0, y0, a, len, w) => {
          if (len < 1.5) return;
          const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.stroke();
          branch(x1, y1, a - 0.5, len * 0.66, w * 0.65);
          branch(x1, y1, a + 0.45, len * 0.62, w * 0.65);
        };
        branch(cx, cy + 1, -Math.PI / 2, 6 * scale, 2.2 * scale);
        return;
      }
      const blobs = [[0, -2, 7], [-4, 1, 5], [4, 1, 5], [0, -6, 5]];
      for (const [dx, dy, r] of blobs) {
        g.fillStyle = `hsl(${hue}, ${leaf.sat}%, ${leaf.light}%)`;
        g.beginPath();
        g.arc(cx + dx * scale, cy + dy * scale, r * scale, 0, Math.PI * 2);
        g.fill();
      }
      for (const [dx, dy, r] of blobs) {
        g.fillStyle = `hsl(${hue}, ${leaf.sat}%, ${leaf.light + 10}%)`;
        g.beginPath();
        g.arc(cx + dx * scale - 1, cy + dy * scale - 1.5, r * scale * 0.6, 0, Math.PI * 2);
        g.fill();
      }
      if (blossom) {
        g.fillStyle = '#f4c8dc';
        for (const [dx, dy] of [[-4, -3], [3, -5], [5, 1], [-2, 2], [1, -8], [-6, 0]]) g.fillRect(cx + dx * scale, cy + dy * scale, 1.5, 1.5);
      }
    });
    const bush = (ripe) => mk(TILE, TILE, (g) => {
      g.fillStyle = '#2f5a2a';
      for (const [dx, dy, r] of [[8, 9, 5], [5, 10, 4], [11, 10, 4]]) {
        g.beginPath();
        g.arc(dx, dy, r, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#41763a';
      g.beginPath();
      g.arc(7, 8, 3, 0, Math.PI * 2);
      g.fill();
      if (ripe) {
        g.fillStyle = '#d0304a';
        for (const [dx, dy] of [[5, 9], [9, 7], [11, 11], [7, 12], [10, 9]]) g.fillRect(dx, dy, 2, 2);
      }
    });
    const sizes = [0.55, 0.8, 1];
    const autumn = [[32, 70, 34], [14, 62, 32], [45, 70, 36]];
    return {
      // deciduous trees by season: spring (with blossom), summer, three autumn tints, winter (bare)
      seasonal: [
        sizes.map((sc, k) => tree(sc, 100, { sat: 50, light: 30 }, k > 0)),
        sizes.map((sc, k) => tree(sc, 110 + k * 5)),
        autumn.map(([h, sat, light]) => sizes.map((sc) => tree(sc, h, { sat, light }))),
        sizes.map((sc) => tree(sc, 0, null)),
      ],
      pines: [tree(0.55, 150), tree(0.8, 150), tree(1, 155)],
      snowyPines: [tree(0.55, 160, { sat: 25, light: 30 }), tree(0.8, 160, { sat: 25, light: 30 }), tree(1, 160, { sat: 25, light: 32 })],
      bush: bush(false),
      bushRipe: bush(true),
    };
  }

  // ------------------------------------------------------------ terrain cache
  drawTerrainTile(i) {
    const { world } = this.sim;
    const g = this.tctx;
    const x = world.tx(i), y = world.ty(i);
    const t = world.terrain[i];
    const base = BIOME_TINT[this.sim.options.biome]?.[t] ?? TERRAIN[t].color;
    const n = this.detail(x * 0.35, y * 0.35, 3) - 0.5;
    const v = 1 + n * 0.22 + ((hash(i) % 100) / 100 - 0.5) * 0.06;
    g.fillStyle = `rgb(${base[0] * v | 0},${base[1] * v | 0},${base[2] * v | 0})`;
    g.fillRect(x * TILE, y * TILE, TILE, TILE);
    const h = hash(i * 7 + 3);
    if (t === T.GRASS || t === T.MARSH) {
      g.fillStyle = `rgba(${t === T.MARSH ? '40,80,70' : '60,100,40'},0.5)`;
      for (let k = 0; k < 3; k++) g.fillRect(x * TILE + ((h >> (k * 4)) % 14), y * TILE + ((h >> (k * 4 + 2)) % 14), 1, 2);
    } else if (t === T.ROCK || t === T.ORE) {
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x * TILE, y * TILE, TILE, 2);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(x * TILE, y * TILE + TILE - 3, TILE, 3);
      if (t === T.ORE) {
        g.fillStyle = '#d49a6a';
        for (let k = 0; k < 4; k++) g.fillRect(x * TILE + 2 + ((h >> (k * 3)) % 11), y * TILE + 3 + ((h >> (k * 3 + 1)) % 9), 2, 2);
      }
    } else if (t === T.WATER || t === T.DEEP) {
      g.fillStyle = 'rgba(255,255,255,0.06)';
      if (h % 3 === 0) g.fillRect(x * TILE + (h % 10), y * TILE + ((h >> 4) % 12), 4, 1);
      // foam where the water meets the land
      if (t === T.WATER) {
        const land = (dx, dy) => {
          const nx = x + dx, ny = y + dy;
          return nx >= 0 && ny >= 0 && nx < world.w && ny < world.h && world.terrain[world.idx(nx, ny)] > T.WATER;
        };
        g.fillStyle = 'rgba(235,245,250,0.32)';
        if (land(0, -1)) for (let k = 0; k < TILE; k += 3) g.fillRect(x * TILE + k, y * TILE + ((h >> k) & 1), 2, 1);
        if (land(0, 1)) for (let k = 0; k < TILE; k += 3) g.fillRect(x * TILE + k, y * TILE + TILE - 1 - ((h >> k) & 1), 2, 1);
        if (land(-1, 0)) for (let k = 0; k < TILE; k += 3) g.fillRect(x * TILE + ((h >> k) & 1), y * TILE + k, 1, 2);
        if (land(1, 0)) for (let k = 0; k < TILE; k += 3) g.fillRect(x * TILE + TILE - 1 - ((h >> k) & 1), y * TILE + k, 1, 2);
        g.fillStyle = 'rgba(235,245,250,0.12)';
        if (land(0, -1)) g.fillRect(x * TILE, y * TILE + 2, TILE, 1);
        if (land(0, 1)) g.fillRect(x * TILE, y * TILE + TILE - 3, TILE, 1);
      }
    } else if (t === T.SAND) {
      g.fillStyle = 'rgba(120,100,60,0.25)';
      g.fillRect(x * TILE + (h % 14), y * TILE + ((h >> 4) % 14), 1, 1);
    } else if (t === T.SOIL) {
      g.fillStyle = 'rgba(60,40,20,0.35)';
      g.fillRect(x * TILE + (h % 13), y * TILE + ((h >> 4) % 13), 2, 1);
    }
    if (world.path?.[i] === 1) {
      // trodden earth: the grass worn away, edges ragged
      g.fillStyle = 'rgba(140,112,72,0.55)';
      g.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
      g.fillStyle = 'rgba(110,86,52,0.45)';
      g.fillRect(x * TILE + 3 + (h % 6), y * TILE + 4 + ((h >> 3) % 6), 4, 3);
    } else if (world.path?.[i] === 2) {
      // flat stones laid edge to edge
      g.fillStyle = 'rgba(120,112,100,0.9)';
      g.fillRect(x * TILE, y * TILE, TILE, TILE);
      g.fillStyle = 'rgba(168,160,146,0.95)';
      for (const [sx, sy, sw, sh] of [[1, 1, 7, 6], [9, 1, 6, 7], [1, 8, 6, 7], [8, 9, 7, 6]]) g.fillRect(x * TILE + sx, y * TILE + sy, sw, sh);
    }
    if (world.farm[i]) {
      g.fillStyle = 'rgba(80,55,30,0.85)';
      g.fillRect(x * TILE, y * TILE, TILE, TILE);
      g.fillStyle = 'rgba(40,25,10,0.5)';
      for (let k = 2; k < TILE; k += 4) g.fillRect(x * TILE, y * TILE + k, TILE, 1);
    }
    if (world.irrigated?.[i]) {
      // a water channel along the edge of the field row
      g.fillStyle = 'rgba(30,20,10,0.6)';
      g.fillRect(x * TILE, y * TILE + TILE - 4, TILE, 4);
      g.fillStyle = 'rgba(80,140,190,0.9)';
      g.fillRect(x * TILE, y * TILE + TILE - 3, TILE, 2);
      g.fillStyle = 'rgba(200,230,250,0.5)';
      g.fillRect(x * TILE + ((h >> 3) % 10), y * TILE + TILE - 3, 3, 1);
    }
  }

  refreshTerrain() {
    const { world } = this.sim;
    if (world.allDirty) {
      for (let i = 0; i < world.w * world.h; i++) this.drawTerrainTile(i);
      world.allDirty = false;
      world.dirty.clear();
      return;
    }
    if (world.dirty.size) {
      for (const i of world.dirty) this.drawTerrainTile(i);
      world.dirty.clear();
    }
  }

  // ------------------------------------------------------------ frame
  render(dt) {
    const { sim } = this;
    const { world } = sim;
    this.time += dt;
    this.refreshTerrain();
    const g = this.ctx;
    const W = this.canvas.width, H = this.canvas.height;
    const z = this.cam.zoom * this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#0b0d12';
    g.fillRect(0, 0, W, H);
    if (sim.env.shake > 0) {
      sim.env.shake--;
      this.shake = Math.min(6, sim.env.shake / 10);
    } else this.shake *= 0.9;
    const sx = (Math.random() - 0.5) * this.shake * 2, sy = (Math.random() - 0.5) * this.shake * 2;
    g.setTransform(z, 0, 0, z, W / 2 - this.cam.x * z + sx, H / 2 - this.cam.y * z + sy);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.terrainCanvas, 0, 0);
    // visible tile bounds
    const tl = this.screenToWorld(0, 0), br = this.screenToWorld(W / this.dpr, H / this.dpr);
    const x0 = Math.max(0, Math.floor(tl.x / TILE) - 1), y0 = Math.max(0, Math.floor(tl.y / TILE) - 1);
    const x1 = Math.min(world.w - 1, Math.ceil(br.x / TILE) + 1), y1 = Math.min(world.h - 1, Math.ceil(br.y / TILE) + 1);
    this.view = { x0, y0, x1, y1 };

    this.drawSnow(g);
    this.drawFlood(g);
    this.drawSea(g);
    this.drawBlessed(g);
    this.drawRuins(g);
    this.drawGround(g);
    this.drawBuildings(g);
    this.drawMooredBoats(g);
    this.drawPlants(g);
    this.drawCamps(g);
    this.drawSmoke(g);
    this.drawCorpses(g);
    this.drawPawns(g);
    this.drawFire(g);
    this.drawEffects(g);
    this.drawDisasters(g);
    this.drawFronts(g);
    this.drawTargeting(g);
    // screen space overlays
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.drawWeather(g, W, H);
    this.drawLight(g, W, H, z, sx, sy);
    if (sim.env.flash > 0) {
      g.fillStyle = `rgba(230,240,255,${0.08 * sim.env.flash})`;
      g.fillRect(0, 0, W, H);
    }
  }

  drawSnow(g) {
    const { world } = this.sim;
    if (world.snowLevel <= 0.02) return;
    const { x0, y0, x1, y1 } = this.view;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.idx(x, y);
        if (world.terrain[i] <= T.WATER) continue;
        const n = this.detail(x * 0.4 + 50, y * 0.4, 2);
        const a = Math.min(0.85, world.snowLevel * (0.55 + n * 0.6));
        g.fillStyle = `rgba(236,242,250,${a})`;
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
  }

  drawFlood(g) {
    const { world } = this.sim;
    if (!world.flooded.size) return;
    const { x0, y0, x1, y1 } = this.view;
    const t = this.time;
    for (const i of world.flooded.keys()) {
      const x = world.tx(i), y = world.ty(i);
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      g.fillStyle = `rgba(56,104,150,${0.62 + Math.sin(t * 1.5 + x * 0.7 + y * 0.4) * 0.06})`;
      g.fillRect(x * TILE, y * TILE, TILE, TILE);
      if ((hash(i) + Math.floor(t * 2)) % 7 === 0) {
        g.fillStyle = 'rgba(220,235,255,0.35)';
        g.fillRect(x * TILE + (hash(i) % 10), y * TILE + 6 + ((hash(i) >> 3) % 6), 5, 1);
      }
    }
  }

  /** Nomad tents around a smouldering fire. */
  drawCamps(g) {
    for (const band of this.sim.nomads?.bands ?? []) {
      if (band.state !== 'camped') continue;
      const cx = band.camp.x * TILE + TILE / 2, cy = band.camp.y * TILE + TILE / 2;
      const tents = [[-2, -1, '#b89a6a'], [1, -2, '#a07850'], [2, 1, '#c8b080'], [-1, 2, '#9a8a6a']];
      for (const [dx, dy, col] of tents.slice(0, Math.max(2, Math.min(4, band.members.length)))) {
        const x = cx + dx * TILE, y = cy + dy * TILE;
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(x - 7, y + 5, 15, 3);
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x - 7, y + 6);
        g.lineTo(x, y - 7);
        g.lineTo(x + 7, y + 6);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(40,28,18,0.8)';
        g.beginPath();
        g.moveTo(x - 2, y + 6);
        g.lineTo(x, y);
        g.lineTo(x + 2, y + 6);
        g.closePath();
        g.fill();
      }
      const t = (this.sim.tick % 20) / 20;
      g.fillStyle = '#5a4030';
      g.fillRect(cx - 4, cy + 1, 8, 2);
      g.fillStyle = t < 0.5 ? '#ffb040' : '#ff8030';
      g.beginPath();
      g.arc(cx, cy, 2.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  drawRuins(g) {
    const { world } = this.sim;
    for (const r of world.ruins) {
      const X = r.x * TILE, Y = r.y * TILE;
      const w = TILE * 2;
      g.fillStyle = 'rgba(70,64,60,0.55)';
      g.fillRect(X, Y, w, w);
      // broken walls
      const h = hash(r.id * 977 + r.style);
      g.fillStyle = r.explored ? '#6c665e' : '#8a847a';
      g.fillRect(X + 1, Y + 2, 3, w - 6);
      g.fillRect(X + 1, Y + 2, w - 8 - (h % 6), 3);
      g.fillRect(X + w - 5, Y + 6 + (h % 5), 3, w - 10 - (h % 5));
      g.fillRect(X + 8, Y + w - 5, w - 12, 3);
      // a fallen pillar
      g.fillStyle = r.explored ? '#5a554e' : '#a29a8c';
      g.fillRect(X + 10 + (h % 6), Y + 9, 7, 3);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(X + 10 + (h % 6), Y + 12, 7, 1);
      if (!r.explored) {
        const a = 0.25 + Math.sin(this.time * 2 + r.id) * 0.15;
        g.fillStyle = `rgba(190,160,255,${a})`;
        g.beginPath();
        g.arc(X + w / 2, Y + w / 2, 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  drawDisasters(g) {
    const { sim } = this;
    const t = this.time;
    for (const tw of sim.disasters.tornadoes) {
      const X = tw.x * TILE + TILE / 2, Y = tw.y * TILE + TILE / 2;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(X, Y + 4, 22, 8, 0, 0, Math.PI * 2);
      g.fill();
      for (let k = 0; k < 9; k++) {
        const hgt = k * 9;
        const r = 5 + k * 3.2;
        const wob = Math.sin(t * 6 + k * 0.8) * (2 + k * 0.6);
        g.fillStyle = `rgba(${150 - k * 6},${148 - k * 6},${140 - k * 5},${0.55 - k * 0.03})`;
        g.beginPath();
        g.ellipse(X + wob, Y - hgt, r, r * 0.38, 0, 0, Math.PI * 2);
        g.fill();
      }
      // debris
      g.fillStyle = '#5a4a32';
      for (let k = 0; k < 8; k++) {
        const a = t * 5 + k * 0.8;
        const rr = 10 + (k % 4) * 6;
        g.fillRect(X + Math.cos(a) * rr, Y - 10 - (k * 7) % 50 + Math.sin(a) * rr * 0.3, 2, 2);
      }
    }
    for (const s of sim.disasters.swarms) {
      const X = s.x * TILE + TILE / 2, Y = s.y * TILE + TILE / 2;
      g.fillStyle = 'rgba(40,40,20,0.12)';
      g.beginPath();
      g.arc(X, Y, 38, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(52,48,22,0.85)';
      for (let k = 0; k < 90; k++) {
        const h = hash(k * 2654435761);
        const a = t * (1 + (h % 5) * 0.3) + (h % 628) / 100;
        const rr = ((h >> 8) % 36) + 2;
        g.fillRect(X + Math.cos(a) * rr, Y + Math.sin(a * 1.3) * rr * 0.8, 1.5, 1.5);
      }
    }
  }

  /** Glints that roll across deep water, shoals rippling on the fishing grounds, whitecaps in a squall. */
  drawSea(g) {
    const { world } = this.sim;
    const { x0, y0, x1, y1 } = this.view;
    const t = this.time;
    const squall = !!this.sim.seas?.squall;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.idx(x, y);
        if (world.terrain[i] !== T.DEEP) continue;
        const h = hash(i * 13 + 5);
        const X = x * TILE, Y = y * TILE;
        // a swell that travels across the water
        const ph = Math.sin(t * 1.3 + x * 0.55 + y * 0.35 + (h % 7));
        if (ph > 0.75 && h % 3 === 0) {
          g.fillStyle = `rgba(210,230,245,${(ph - 0.75) * 0.9})`;
          g.fillRect(X + (h % 9), Y + ((h >> 4) % 12), 5, 1);
        }
        if (squall && h % 4 === 0) {
          const k = (t * 2 + (h % 10) / 10) % 1;
          g.fillStyle = `rgba(240,248,255,${0.5 * (1 - k)})`;
          g.fillRect(X + (h % 10) + k * 4, Y + ((h >> 3) % 14), 4, 1.2);
        }
        // fish rising on a rich ground
        const fish = world.fish?.[i] ?? 0;
        if (fish > 70 && h % 6 === 0) {
          const k = (t * 0.6 + (h % 13) / 13) % 1;
          g.strokeStyle = `rgba(200,235,255,${0.45 * (1 - k)})`;
          g.lineWidth = 0.6;
          g.beginPath();
          g.ellipse(X + 8, Y + 8, 1 + k * 5, 0.6 + k * 2.4, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
    }
  }

  drawBoat(g, x, y, dir, name = null, rowing = false) {
    const t = this.time;
    const bob = Math.sin(t * 2.2 + x * 0.1) * 0.6;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.ellipse(x, y + 5 + bob, 8, 2.2, 0, 0, Math.PI * 2);
    g.fill();
    // hull
    g.fillStyle = '#6a4424';
    g.beginPath();
    g.moveTo(x - 8 * dir, y + 1 + bob);
    g.lineTo(x + 8 * dir, y + 1 + bob);
    g.lineTo(x + 5 * dir, y + 5 + bob);
    g.lineTo(x - 6 * dir, y + 5 + bob);
    g.closePath();
    g.fill();
    g.fillStyle = '#8a5e34';
    g.fillRect(x - 7, y + 1 + bob, 14, 1);
    // mast and sail
    g.fillStyle = '#4a3420';
    g.fillRect(x - 0.5, y - 9 + bob, 1, 10);
    g.fillStyle = '#e8dcc0';
    g.beginPath();
    g.moveTo(x + 0.5 * dir, y - 8 + bob);
    g.lineTo(x + 6 * dir, y - 0.5 + bob);
    g.lineTo(x + 0.5 * dir, y - 0.5 + bob);
    g.closePath();
    g.fill();
    if (rowing) {
      g.strokeStyle = 'rgba(230,240,250,0.5)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x - 8 * dir, y + 4 + bob);
      g.lineTo(x - 13 * dir, y + 4 + bob + Math.sin(t * 6) * 0.5);
      g.stroke();
    }
    if (name && this.cam.zoom >= 2.2) {
      g.font = '4px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(240,235,220,0.8)';
      g.fillText(name, x, y + 11);
    }
  }

  /** Boats at the dock ride at their berth. */
  drawMooredBoats(g) {
    const { sim } = this;
    const boats = sim.seas?.boats ?? [];
    if (!boats.length) return;
    const { world } = sim;
    const byDock = new Map();
    for (const b of boats) if (b.state === 'docked') byDock.set(b.dock, [...(byDock.get(b.dock) ?? []), b]);
    for (const [id, list] of byDock) {
      const dock = world.buildings.get(id);
      if (!dock) continue;
      const berth = berthOf(world, dock);
      if (berth < 0) continue;
      const bx = world.tx(berth) * TILE + TILE / 2, by = world.ty(berth) * TILE + TILE / 2;
      list.forEach((b, k) => this.drawBoat(g, bx + (k % 2) * 16 - (list.length > 1 ? 8 : 0), by + Math.floor(k / 2) * 11, 1, b.name));
    }
  }

  drawBlessed(g) {
    const { world } = this.sim;
    if (!world.blessed.size) return;
    g.fillStyle = `rgba(255,230,120,${0.1 + Math.sin(this.time * 2) * 0.04})`;
    for (const i of world.blessed) g.fillRect(world.tx(i) * TILE, world.ty(i) * TILE, TILE, TILE);
  }

  drawGround(g) {
    const { world } = this.sim;
    const { x0, y0, x1, y1 } = this.view;
    for (const [i, st] of world.items) {
      const x = world.tx(i), y = world.ty(i);
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(x * TILE + 3, y * TILE + 5, 11, 9);
      g.fillStyle = ITEMS[st.type].color;
      const n = Math.min(4, 1 + Math.floor(st.qty / 8));
      for (let k = 0; k < n; k++) g.fillRect(x * TILE + 3 + (k % 2) * 5, y * TILE + 4 + Math.floor(k / 2) * 4, 5, 4);
    }
  }

  drawPlants(g) {
    const { world } = this.sim;
    const { x0, y0, x1, y1 } = this.view;
    const S = this.sprites;
    // autumn colour arrives over the first days of the season; leaves fall in the last
    const sim = this.sim;
    const dayIn = sim.day % DAYS_PER_SEASON;
    let season = sim.season;
    if (season === 2 && dayIn < 2) season = 1;
    if (this.sim.options.biome === 'arid' && season === 3) season = 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = world.idx(x, y);
        const p = world.plant[i];
        if (!p) continue;
        if (p === P.TREE) {
          const gr = world.growth[i];
          const stage = gr < 0.35 ? 0 : gr < 0.7 ? 1 : 2;
          const pine = world.terrain[i] === T.MARSH || (hash(i) & 3) === 0 || this.sim.options.biome === 'tundra';
          let set;
          if (pine) set = season === 3 ? S.snowyPines : S.pines;
          else if (season === 2) set = S.seasonal[2][hash(i * 13) % 3];
          else set = S.seasonal[season];
          g.drawImage(set[stage], x * TILE - TILE / 2, y * TILE - TILE / 2 - 4);
          if (world.marks.has(i)) {
            g.strokeStyle = 'rgba(255,220,120,0.8)';
            g.lineWidth = 1;
            g.strokeRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
          }
        } else if (p === P.BUSH) {
          g.drawImage(world.growth[i] >= 1 ? S.bushRipe : S.bush, x * TILE, y * TILE);
        } else if (p === P.CROP) {
          const crop = CROPS[CROP_IDS[world.farm[i]]] ?? CROPS.grain;
          const gr = world.growth[i];
          const c = crop.color;
          const green = [90, 150, 60];
          const mix = (a, b) => Math.round(a + (b - a) * Math.max(0, gr - 0.5) * 2);
          g.fillStyle = gr >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgb(${mix(green[0], c[0])},${mix(green[1], c[1])},${mix(green[2], c[2])})`;
          const h = 2 + gr * 9;
          for (let k = 0; k < 4; k++) g.fillRect(x * TILE + 1 + k * 4, y * TILE + TILE - 2 - h, 2, h);
          if (gr >= 1) {
            g.fillStyle = 'rgba(255,255,200,0.5)';
            for (let k = 0; k < 4; k++) g.fillRect(x * TILE + 1 + k * 4, y * TILE + TILE - 2 - h, 2, 2);
          }
        }
      }
    }
  }

  /** A building under construction: blueprint, then foundation and timber frame, then rising walls. */
  drawConstruction(g, b, d, X, Y, Wd, Ht) {
    const pr = Math.min(1, b.progress / d.work);
    if (pr < 0.05) {
      g.fillStyle = 'rgba(120,160,220,0.16)';
      g.fillRect(X, Y, Wd, Ht);
      g.setLineDash([3, 2]);
      g.strokeStyle = 'rgba(160,200,255,0.8)';
      g.lineWidth = 1;
      g.strokeRect(X + 0.5, Y + 0.5, Wd - 1, Ht - 1);
      g.setLineDash([]);
      // surveyor's stakes
      g.fillStyle = '#c8a878';
      for (const [sx, sy] of [[X, Y], [X + Wd - 2, Y], [X, Y + Ht - 2], [X + Wd - 2, Y + Ht - 2]]) g.fillRect(sx, sy, 2, 2);
    } else {
      // foundation
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(X + 1, Y + 2, Wd, Ht);
      g.fillStyle = d.cost?.stone ? '#7c7a80' : '#6e5a40';
      g.fillRect(X, Y, Wd, Ht);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      for (let k = 3; k < Ht; k += 5) g.fillRect(X, Y + k, Wd, 1);
      // walls rise from the foot of the plot in the second half of the work
      const wall = Math.max(0, (pr - 0.45) / 0.55);
      if (wall > 0) {
        const h = Ht * wall;
        g.fillStyle = d.color;
        g.fillRect(X, Y + Ht - h, Wd, h);
        g.fillStyle = 'rgba(0,0,0,0.2)';
        g.fillRect(X, Y + Ht - h, Wd, 2);
      }
      // timber frame: posts at the corners and along the walls, appearing as work goes on
      g.fillStyle = '#8a6238';
      const posts = [];
      for (let px = 0; px <= Wd - 2; px += 8) posts.push([X + px, Y], [X + px, Y + Ht - 2]);
      for (let py = 8; py < Ht - 2; py += 8) posts.push([X, Y + py], [X + Wd - 2, Y + py]);
      const shown = Math.ceil(posts.length * Math.min(1, pr / 0.4));
      for (let k = 0; k < shown; k++) g.fillRect(posts[k][0], posts[k][1], 2, 2);
      if (pr > 0.3) {
        g.strokeStyle = 'rgba(138,98,56,0.9)';
        g.lineWidth = 1;
        g.strokeRect(X + 0.5, Y + 0.5, Wd - 1, Ht - 1);
        // scaffolding cross-braces
        g.strokeStyle = 'rgba(170,130,80,0.55)';
        g.beginPath();
        g.moveTo(X + 1, Y + 1);
        g.lineTo(X + Wd - 1, Y + Ht - 1);
        g.moveTo(X + Wd - 1, Y + 1);
        g.lineTo(X + 1, Y + Ht - 1);
        g.stroke();
      }
    }
    g.fillStyle = '#222';
    g.fillRect(X, Y - 4, Wd, 3);
    g.fillStyle = '#7fd0ff';
    g.fillRect(X, Y - 4, Wd * pr, 3);
  }

  /** Smoke from chimneys: kitchens, bakeries, smithies and taverns always, homes when it is cold or evening. */
  drawSmoke(g) {
    const sim = this.sim;
    const t = this.time;
    const cold = sim.env.temperature < 12;
    const evening = sim.hour >= 17 || sim.hour < 7;
    const wind = Math.sin(t * 0.2) * 0.6 + (WEATHER[sim.env.weather]?.lightning ? 1.5 : 0.6);
    for (const b of sim.world.buildings.values()) {
      if (!b.built || b.burning) continue;
      if (b.x > this.view.x1 || b.y > this.view.y1 || b.x + b.w < this.view.x0 || b.y + b.h < this.view.y0) continue;
      const d = BUILDINGS[b.type];
      const homely = d.beds || d.shelter;
      if (!(d.warmth && b.type !== 'campfire') && !(homely && (cold || evening))) continue;
      const cx = b.x * TILE + b.w * TILE - 5, cy = b.y * TILE + 3;
      for (let k = 0; k < 5; k++) {
        const ph = ((t * 0.35 + k / 5 + (b.id % 7) * 0.13) % 1);
        const r = 1.5 + ph * 4.5;
        g.fillStyle = `rgba(200,200,205,${0.32 * (1 - ph)})`;
        g.beginPath();
        g.arc(cx + ph * 14 * wind + Math.sin(t * 2 + k) * 1.2, cy - ph * 18, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  drawBuildings(g) {
    const { world } = this.sim;
    const t = this.time;
    for (const b of world.buildings.values()) {
      const d = BUILDINGS[b.type];
      const X = b.x * TILE, Y = b.y * TILE, Wd = b.w * TILE, Ht = b.h * TILE;
      if (b.x > this.view.x1 || b.y > this.view.y1 || b.x + b.w < this.view.x0 || b.y + b.h < this.view.y0) continue;
      if (!b.built) {
        this.drawConstruction(g, b, d, X, Y, Wd, Ht);
        continue;
      }
      const dmg = b.hp < 60;
      switch (b.type) {
        case 'stockpile': {
          g.fillStyle = 'rgba(110,90,60,0.55)';
          g.fillRect(X, Y, Wd, Ht);
          g.strokeStyle = 'rgba(200,170,110,0.7)';
          g.setLineDash([2, 2]);
          g.strokeRect(X + 0.5, Y + 0.5, Wd - 1, Ht - 1);
          g.setLineDash([]);
          const inv = world.inventory;
          const kinds = Object.keys(inv).filter((k) => inv[k] > 0).slice(0, 9);
          kinds.forEach((k, n) => {
            g.fillStyle = ITEMS[k].color;
            const fill = Math.min(1, inv[k] / 60);
            g.fillRect(X + 3 + (n % 3) * 15, Y + 3 + Math.floor(n / 3) * 15 + 10 * (1 - fill), 10, 2 + 8 * fill);
          });
          break;
        }
        case 'campfire': {
          g.fillStyle = '#5c5550';
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            g.beginPath();
            g.arc(X + 8 + Math.cos(a) * 5, Y + 8 + Math.sin(a) * 5, 2, 0, Math.PI * 2);
            g.fill();
          }
          const f = Math.sin(t * 12 + b.id) * 1.5;
          g.fillStyle = '#ff9a2a';
          g.beginPath();
          g.moveTo(X + 4, Y + 11);
          g.quadraticCurveTo(X + 8, Y - 2 + f, X + 12, Y + 11);
          g.fill();
          g.fillStyle = '#ffe070';
          g.beginPath();
          g.moveTo(X + 6, Y + 11);
          g.quadraticCurveTo(X + 8, Y + 3 - f, X + 10, Y + 11);
          g.fill();
          break;
        }
        case 'grave': {
          g.fillStyle = 'rgba(70,55,40,0.6)';
          g.fillRect(X + 3, Y + 6, 10, 9);
          g.fillStyle = b.faction === 'colony' ? '#a8a49c' : '#6a6660';
          g.fillRect(X + 5, Y + 1, 6, 8);
          g.beginPath();
          g.arc(X + 8, Y + 2, 3, Math.PI, 0);
          g.fill();
          break;
        }
        case 'shrine': {
          g.fillStyle = '#6c6880';
          g.fillRect(X + 1, Y + 4, Wd - 2, Ht - 5);
          g.fillStyle = '#9894b0';
          g.fillRect(X + 3, Y + 6, Wd - 6, Ht - 9);
          const glow = 0.5 + Math.sin(t * 2 + b.id) * 0.3;
          g.fillStyle = `rgba(210,200,255,${glow})`;
          g.fillRect(X + Wd / 2 - 3, Y - 6, 6, 16);
          g.fillStyle = '#e8e4ff';
          g.fillRect(X + Wd / 2 - 1.5, Y - 4, 3, 12);
          break;
        }
        case 'temple':
        case 'greattemple': {
          const great = b.type === 'greattemple';
          // stepped stone platform
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 2, Y + 4, Wd, Ht);
          g.fillStyle = great ? '#b8b098' : '#a8a090';
          g.fillRect(X, Y + 2, Wd, Ht - 2);
          g.fillStyle = great ? '#d8d0b8' : '#c8c0aa';
          g.fillRect(X + 3, Y + 5, Wd - 6, Ht - 8);
          // pillars
          const n = great ? 6 : 4;
          for (let k = 0; k < n; k++) {
            const px = X + 4 + (k * (Wd - 10)) / (n - 1);
            g.fillStyle = '#f0ead8';
            g.fillRect(px, Y + 6, 3, Ht - 12);
            g.fillStyle = 'rgba(0,0,0,0.15)';
            g.fillRect(px + 2, Y + 6, 1, Ht - 12);
          }
          // pediment / golden dome
          if (great) {
            g.fillStyle = '#f0d070';
            g.beginPath();
            g.arc(X + Wd / 2, Y + Ht / 2, 11, Math.PI, 0);
            g.fill();
            g.fillStyle = '#c8a040';
            g.fillRect(X + Wd / 2 - 11, Y + Ht / 2, 22, 3);
          } else {
            g.fillStyle = '#e0d0a0';
            g.beginPath();
            g.moveTo(X + 2, Y + 7);
            g.lineTo(X + Wd / 2, Y - 2);
            g.lineTo(X + Wd - 2, Y + 7);
            g.fill();
          }
          const glow = 0.45 + Math.sin(t * 1.6 + b.id) * 0.25;
          g.fillStyle = `rgba(255,236,170,${glow})`;
          g.beginPath();
          g.arc(X + Wd / 2, Y + Ht / 2 + (great ? -6 : 4), great ? 5 : 3.5, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case 'library': {
          // a long colonnaded hall with a slate roof and lit windows
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 2, Y + 4, Wd, Ht);
          g.fillStyle = '#9a9280';
          g.fillRect(X, Y + 3, Wd, Ht - 3);
          g.fillStyle = d.roof;
          g.fillRect(X - 1, Y, Wd + 2, Ht / 2);
          g.fillStyle = shade(d.roof, 25);
          g.fillRect(X - 1, Y + Ht / 2 - 2, Wd + 2, 2);
          for (let k = 0; k < 7; k++) {
            const px = X + 3 + (k * (Wd - 8)) / 6;
            g.fillStyle = '#ece4d0';
            g.fillRect(px, Y + Ht / 2, 2.5, Ht / 2 - 3);
          }
          const lamp = this.darkness() > 0.2 ? 0.8 : 0.35;
          g.fillStyle = `rgba(255,220,140,${lamp})`;
          for (let k = 0; k < 6; k++) g.fillRect(X + 6 + (k * (Wd - 12)) / 5, Y + Ht / 2 + 4, 2, 3);
          g.fillStyle = '#d8d0b8';
          g.fillRect(X + Wd / 2 - 4, Y + Ht - 4, 8, 4);
          break;
        }
        case 'granary': {
          // three domed stone bins on a raised floor
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 2, Y + 5, Wd, Ht - 2);
          g.fillStyle = '#7a6a50';
          g.fillRect(X, Y + Ht - 8, Wd, 7);
          for (let k = 0; k < 3; k++) {
            const cx = X + Wd / 6 + (k * Wd) / 3;
            g.fillStyle = d.color;
            g.fillRect(cx - 7, Y + 8, 14, Ht - 15);
            g.fillStyle = d.roof;
            g.beginPath();
            g.arc(cx, Y + 9, 7, Math.PI, 0);
            g.fill();
            g.fillStyle = shade(d.color, -25);
            g.fillRect(cx - 2, Y + Ht - 14, 4, 6);
          }
          break;
        }
        case 'grandhall': {
          // a great timbered hall with a high roof and banners
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 3, Y + 4, Wd, Ht);
          g.fillStyle = '#8a8478';
          g.fillRect(X, Y + Ht - 10, Wd, 10);
          g.fillStyle = d.color;
          g.fillRect(X + 2, Y + 6, Wd - 4, Ht - 14);
          g.fillStyle = d.roof;
          g.beginPath();
          g.moveTo(X - 2, Y + Ht / 2);
          g.lineTo(X + Wd / 2, Y - 6);
          g.lineTo(X + Wd + 2, Y + Ht / 2);
          g.closePath();
          g.fill();
          g.fillStyle = shade(d.roof, 30);
          g.fillRect(X + Wd / 2 - 1, Y - 6, 2, Ht / 2 + 6);
          for (const bx of [X + 6, X + Wd - 10]) {
            g.fillStyle = '#5a3a20';
            g.fillRect(bx + 1, Y - 10, 1.5, 14);
            g.fillStyle = '#c8a040';
            const wave = Math.sin(t * 3 + bx) * 1.5;
            g.fillRect(bx + 2.5, Y - 10, 5 + wave, 4);
          }
          const warm = this.darkness() > 0.2 ? 0.85 : 0.4;
          g.fillStyle = `rgba(255,200,120,${warm})`;
          g.fillRect(X + Wd / 2 - 3, Y + Ht - 9, 6, 7);
          break;
        }
        case 'beacon': {
          const cx = X + Wd / 2;
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.beginPath();
          g.ellipse(cx + 3, Y + Ht - 2, Wd / 2 + 2, 5, 0, 0, Math.PI * 2);
          g.fill();
          // a tall stone tower crowned with fire
          g.fillStyle = d.color;
          g.beginPath();
          g.moveTo(cx - 10, Y + Ht - 1);
          g.lineTo(cx + 10, Y + Ht - 1);
          g.lineTo(cx + 6, Y - 22);
          g.lineTo(cx - 6, Y - 22);
          g.closePath();
          g.fill();
          g.fillStyle = shade(d.color, -30);
          for (let k = 0; k < 4; k++) g.fillRect(cx - 8 + k, Y + Ht - 8 - k * 9, 16 - k * 2, 2);
          g.fillStyle = '#5a5048';
          g.fillRect(cx - 8, Y - 26, 16, 5);
          const flick = Math.sin(t * 9 + b.id) * 2;
          g.fillStyle = 'rgba(255,170,60,0.95)';
          g.beginPath();
          g.moveTo(cx - 6, Y - 26);
          g.quadraticCurveTo(cx + flick, Y - 42, cx + 6, Y - 26);
          g.fill();
          g.fillStyle = 'rgba(255,240,170,0.9)';
          g.beginPath();
          g.moveTo(cx - 3, Y - 26);
          g.quadraticCurveTo(cx - flick, Y - 35, cx + 3, Y - 26);
          g.fill();
          g.fillStyle = `rgba(255,190,90,${0.12 + 0.05 * Math.sin(t * 5)})`;
          g.beginPath();
          g.arc(cx, Y - 28, 26, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case 'well': {
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.beginPath();
          g.arc(X + 9, Y + 10, 6.5, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#8a8a92';
          g.beginPath();
          g.arc(X + 8, Y + 8, 6.5, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#2a4a6a';
          g.beginPath();
          g.arc(X + 8, Y + 8, 4, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#5a4022';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(X + 2, Y + 1);
          g.lineTo(X + 14, Y + 1);
          g.stroke();
          g.lineWidth = 1;
          break;
        }
        case 'barricade': {
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 2, Y + 9, 13, 5);
          g.strokeStyle = '#8a6838';
          g.lineWidth = 2;
          for (let k = 0; k < 3; k++) {
            g.beginPath();
            g.moveTo(X + 3 + k * 5, Y + 13);
            g.lineTo(X + 1 + k * 5, Y + 2);
            g.stroke();
          }
          g.fillStyle = '#5a4022';
          g.fillRect(X + 1, Y + 9, 14, 2);
          g.lineWidth = 1;
          break;
        }
        case 'palisade':
        case 'gate':
        case 'stonewall': {
          drawWall(g, this.sim.world, b, X, Y, t);
          break;
        }
        case 'watchtower': {
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.fillRect(X + 4, Y + 6, Wd - 2, Ht - 2);
          g.fillStyle = '#5a4428';
          for (const [px, py] of [[2, 4], [Wd - 5, 4], [2, Ht - 4], [Wd - 5, Ht - 4]]) g.fillRect(X + px, Y + py, 3, 4);
          g.fillStyle = d.color;
          g.fillRect(X + 1, Y - 6, Wd - 2, Ht - 4);
          g.fillStyle = d.roof;
          g.beginPath();
          g.moveTo(X - 1, Y - 4);
          g.lineTo(X + Wd / 2, Y - 13);
          g.lineTo(X + Wd + 1, Y - 4);
          g.fill();
          g.fillStyle = '#2a2018';
          g.fillRect(X + 5, Y + 1, Wd - 10, 3);
          break;
        }
        case 'pen': {
          // trodden earth inside a split-rail fence
          g.fillStyle = 'rgba(120,96,60,0.28)';
          g.fillRect(X, Y, Wd, Ht);
          g.strokeStyle = '#8a6a40';
          g.lineWidth = 1.2;
          g.strokeRect(X + 1, Y + 1, Wd - 2, Ht - 2);
          g.strokeStyle = 'rgba(110,84,50,0.8)';
          g.lineWidth = 0.7;
          g.strokeRect(X + 2.5, Y + 2.5, Wd - 5, Ht - 5);
          g.fillStyle = '#5a4428';
          for (let k = 0; k <= Wd; k += 8) {
            g.fillRect(X + Math.min(k, Wd - 2), Y, 2, 2);
            g.fillRect(X + Math.min(k, Wd - 2), Y + Ht - 2, 2, 2);
          }
          for (let k = 8; k < Ht; k += 8) {
            g.fillRect(X, Y + k, 2, 2);
            g.fillRect(X + Wd - 2, Y + k, 2, 2);
          }
          // a gate, a trough and any eggs waiting to be gathered
          g.fillStyle = 'rgba(120,96,60,0.9)';
          g.fillRect(X + Wd / 2 - 3, Y + Ht - 2, 6, 2);
          g.fillStyle = '#6a5034';
          g.fillRect(X + 4, Y + 4, 8, 3);
          g.fillStyle = '#6aa0c8';
          g.fillRect(X + 5, Y + 4.5, 6, 1.5);
          g.fillStyle = '#f4ecd8';
          for (let k = 0; k < Math.min(6, b.eggs ?? 0); k++) g.fillRect(X + Wd - 6 - (k % 3) * 2.5, Y + 4 + Math.floor(k / 3) * 2.5, 1.6, 2);
          break;
        }
        case 'dock': {
          // planks on piles, and a short pier out to the berth
          const berth = berthOf(world, b);
          g.fillStyle = 'rgba(0,0,0,0.28)';
          g.fillRect(X + 2, Y + 3, Wd, Ht);
          if (berth >= 0) {
            const bx = world.tx(berth) * TILE, by = world.ty(berth) * TILE;
            const px = Math.min(X + Wd / 2 - 3, bx + TILE / 2 - 3), py = Math.min(Y + Ht / 2 - 3, by + TILE / 2 - 3);
            const pw = Math.abs(bx + TILE / 2 - (X + Wd / 2)) + 6, ph = Math.abs(by + TILE / 2 - (Y + Ht / 2)) + 6;
            g.fillStyle = '#5a3e22';
            g.fillRect(px, py, pw, ph);
          }
          g.fillStyle = d.color;
          g.fillRect(X, Y, Wd, Ht);
          g.fillStyle = 'rgba(40,25,10,0.45)';
          for (let k = 3; k < Ht; k += 3) g.fillRect(X, Y + k, Wd, 0.6);
          g.fillStyle = '#3a2816';
          for (const [cx, cy] of [[X + 1, Y + 1], [X + Wd - 3, Y + 1], [X + 1, Y + Ht - 3], [X + Wd - 3, Y + Ht - 3]]) g.fillRect(cx, cy, 2, 2);
          // a coil of rope and a crate of fish
          g.strokeStyle = '#c8b080';
          g.lineWidth = 0.7;
          g.beginPath();
          g.arc(X + 6, Y + Ht - 7, 2, 0, Math.PI * 2);
          g.stroke();
          g.fillStyle = '#8a6a42';
          g.fillRect(X + Wd - 10, Y + 5, 6, 4);
          g.fillStyle = '#90b8c8';
          g.fillRect(X + Wd - 9, Y + 5, 4, 1.5);
          break;
        }
        case 'lighthouse': {
          const cx = X + Wd / 2;
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.beginPath();
          g.ellipse(cx + 3, Y + Ht - 2, Wd / 2, 4, 0, 0, Math.PI * 2);
          g.fill();
          // a tapering white tower with red bands
          g.fillStyle = d.color;
          g.beginPath();
          g.moveTo(cx - 8, Y + Ht - 1);
          g.lineTo(cx + 8, Y + Ht - 1);
          g.lineTo(cx + 5, Y - 10);
          g.lineTo(cx - 5, Y - 10);
          g.closePath();
          g.fill();
          g.fillStyle = d.roof;
          g.fillRect(cx - 7, Y + Ht - 10, 14, 3);
          g.fillRect(cx - 6, Y + 6, 12, 3);
          g.fillStyle = '#3a3a40';
          g.fillRect(cx - 6, Y - 13, 12, 4);
          // the lamp
          const night = this.darkness() > 0.2 || !!this.sim.seas?.squall;
          g.fillStyle = night ? `rgba(255,230,140,${0.75 + Math.sin(t * 4) * 0.25})` : '#c8c0a0';
          g.fillRect(cx - 3, Y - 12, 6, 3);
          g.fillStyle = d.roof;
          g.beginPath();
          g.moveTo(cx - 6, Y - 13);
          g.lineTo(cx, Y - 18);
          g.lineTo(cx + 6, Y - 13);
          g.closePath();
          g.fill();
          if (night) {
            // a sweeping beam
            const a = t * 0.9;
            g.fillStyle = 'rgba(255,240,170,0.13)';
            g.beginPath();
            g.moveTo(cx, Y - 11);
            g.arc(cx, Y - 11, 70, a - 0.12, a + 0.12);
            g.closePath();
            g.fill();
          }
          break;
        }
        case 'market': {
          // striped awnings over trestle stalls
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 2, Y + 3, Wd, Ht);
          g.fillStyle = '#6a5034';
          g.fillRect(X, Y + Ht / 2, Wd, Ht / 2);
          const stalls = Math.max(2, Math.round(Wd / 16));
          const sw = Wd / stalls;
          for (let k = 0; k < stalls; k++) {
            const ax = X + k * sw;
            for (let st = 0; st < 4; st++) {
              g.fillStyle = st % 2 ? '#f0e4c8' : k % 2 ? '#3a6aa8' : '#b04a3a';
              g.fillRect(ax + 1 + (st * (sw - 2)) / 4, Y + 1, (sw - 2) / 4 + 0.5, Ht / 2);
            }
            const goods = ['#e0c060', '#c06060', '#98c878', '#d8d0e0'];
            for (let gk = 0; gk < 3; gk++) {
              g.fillStyle = goods[(k + gk) % 4];
              g.fillRect(ax + 3 + gk * 4, Y + Ht / 2 + 3, 3, 2);
            }
          }
          g.fillStyle = '#d8dce8';
          g.beginPath();
          g.arc(X + Wd - 5, Y + Ht - 4, 1.6, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case 'loom': {
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 2, Y + 3, Wd, Ht);
          g.fillStyle = d.color;
          g.fillRect(X, Y, Wd, Ht);
          g.fillStyle = d.roof;
          g.fillRect(X + 1, Y + 1, Wd - 2, Ht / 2 - 1);
          g.fillStyle = shade(d.roof, -25);
          g.fillRect(X + 1, Y + Ht / 2, Wd - 2, Ht / 2 - 4);
          // the loom frame and a bolt of cloth by the door
          g.strokeStyle = '#e0d4b8';
          g.lineWidth = 0.6;
          for (let k = 4; k < Wd - 3; k += 2) {
            g.beginPath();
            g.moveTo(X + k, Y + 3);
            g.lineTo(X + k, Y + Ht / 2 - 1);
            g.stroke();
          }
          g.fillStyle = '#d8d0e0';
          g.fillRect(X + 3, Y + Ht - 6, 6, 3);
          g.fillStyle = '#3a2614';
          g.fillRect(X + Wd / 2 + 2, Y + Ht - 4, 4, 4);
          break;
        }
        default: {
          // generic house: walls with a pitched roof seen from above
          g.fillStyle = 'rgba(0,0,0,0.3)';
          g.fillRect(X + 2, Y + 3, Wd, Ht);
          g.fillStyle = d.color;
          g.fillRect(X, Y, Wd, Ht);
          const roof = d.roof ?? '#6b4122';
          g.fillStyle = roof;
          g.fillRect(X + 1, Y + 1, Wd - 2, Ht / 2 - 1);
          g.fillStyle = shade(roof, -25);
          g.fillRect(X + 1, Y + Ht / 2, Wd - 2, Ht / 2 - 4);
          g.fillStyle = shade(roof, 25);
          g.fillRect(X + 1, Y + Ht / 2 - 1, Wd - 2, 2);
          // door
          g.fillStyle = '#3a2614';
          g.fillRect(X + Wd / 2 - 2, Y + Ht - 4, 4, 4);
          if (b.type === 'infirmary') {
            g.fillStyle = '#f0f0f0';
            g.fillRect(X + Wd / 2 - 4, Y + 6, 8, 3);
            g.fillRect(X + Wd / 2 - 1.5, Y + 3, 3, 9);
          } else if (b.type === 'kitchen') {
            g.fillStyle = '#5a5050';
            g.fillRect(X + Wd - 7, Y + 2, 4, 6);
          } else if (b.type === 'workshop') {
            g.fillStyle = '#c0c8d0';
            g.fillRect(X + 4, Y + Ht - 8, 6, 3);
          } else if (b.type === 'storehouse') {
            g.strokeStyle = shade(roof, -40);
            for (let k = 4; k < Wd; k += 6) {
              g.beginPath();
              g.moveTo(X + k, Y + 1);
              g.lineTo(X + k, Y + Ht - 4);
              g.stroke();
            }
          }
        }
      }
      if (dmg) {
        g.fillStyle = 'rgba(20,10,5,0.35)';
        g.fillRect(X, Y, Wd, Ht);
        g.fillStyle = '#300';
        g.fillRect(X, Y - 4, Wd, 2);
        g.fillStyle = '#e04030';
        g.fillRect(X, Y - 4, (Wd * Math.max(0, b.hp)) / 100, 2);
      }
      if (this.selected?.building === b.id) {
        g.strokeStyle = '#ffe680';
        g.lineWidth = 1.5;
        g.strokeRect(X - 1, Y - 1, Wd + 2, Ht + 2);
      }
    }
  }

  drawCorpses(g) {
    const { world } = this.sim;
    for (const c of world.corpses) {
      if (c.carriedBy) continue;
      const x = world.tx(c.tile) * TILE, y = world.ty(c.tile) * TILE;
      g.fillStyle = c.faction === 'colony' ? '#8a8070' : '#6a4a40';
      g.fillRect(x + 2, y + 6, 12, 5);
      g.fillStyle = '#c0b0a0';
      g.fillRect(x + 12, y + 6, 3, 4);
    }
  }

  pawnPos(p) {
    const k = Math.min(1, p.moveT);
    return { x: (p.px + (p.x - p.px) * k) * TILE + TILE / 2, y: (p.py + (p.y - p.py) * k) * TILE + TILE / 2 };
  }

  drawPawns(g) {
    const { world } = this.sim;
    const { x0, y0, x1, y1 } = this.view;
    const zoom = this.cam.zoom;
    const labels = [];
    for (const p of world.pawns) {
      if (p.dead || p.left) continue;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const { x, y } = this.pawnPos(p);
      const sel = this.selected?.pawn === p.id;
      if (sel) {
        g.strokeStyle = '#ffe680';
        g.lineWidth = 1.5;
        g.beginPath();
        g.ellipse(x, y + 5, 8, 4, 0, 0, Math.PI * 2);
        g.stroke();
      }
      if (p.kind === 'animal') this.drawAnimal(g, p, x, y);
      else if (p.boat != null) {
        const boat = this.sim.seas?.boats.find((b) => b.id === p.boat);
        const dir = p.x - p.px >= 0 ? 1 : -1;
        this.drawBoat(g, x, y + 2, dir, null, p.moveT < 1);
        this.drawHuman(g, p, x - 3 * dir, y - 3);
        void boat;
      } else this.drawHuman(g, p, x, y);
      // health bar
      if (p.hp < p.maxHp * 0.98 && !p.dead) {
        g.fillStyle = '#300';
        g.fillRect(x - 6, y - 12, 12, 2);
        g.fillStyle = p.hp > p.maxHp * 0.5 ? '#6c4' : '#e43';
        g.fillRect(x - 6, y - 12, (12 * p.hp) / p.maxHp, 2);
      }
      if (p.kind === 'human' && (zoom >= 1.6 || sel)) labels.push({ p, x, y });
    }
    // name labels drawn on top
    g.textAlign = 'center';
    g.font = '5px sans-serif';
    for (const { p, x, y } of labels) {
      const name = p.first;
      const col = p.faction === 'raiders' ? '#ff8a80' : p.faction === 'traders' ? '#9fd8ff' : p.faction === 'nomads' ? '#e0d090' : p.faction === 'allies' ? '#a0c8ff' : p.faction === 'prisoner' ? '#ffc890' : p.faction === 'released' ? '#c0b8a8' : p.mental ? '#ffb060' : '#f4ecd8';
      g.fillStyle = 'rgba(0,0,0,0.55)';
      const w = g.measureText(name).width + 3;
      g.fillRect(x - w / 2, y + 8, w, 6);
      g.fillStyle = col;
      g.fillText(name, x, y + 12.6);
    }
  }

  drawHuman(g, p, x, y) {
    const h = hash(p.id);
    const skin = SKIN[h % SKIN.length];
    let shirt = SHIRT[(h >> 3) % SHIRT.length];
    if (p.faction === 'raiders') shirt = '#7a2020';
    if (p.faction === 'traders') shirt = '#2f6a8a';
    if (p.faction === 'nomads') shirt = '#8a6a3a';
    if (p.faction === 'allies') shirt = this.sim.factions?.list.find((f) => f.id === p.allyOf)?.color ?? '#3a5a9a';
    if (p.faction === 'prisoner' || p.faction === 'released') shirt = '#c08040';
    const hair = HAIR[(h >> 6) % HAIR.length];
    const s = p.child ? 0.7 : 1;
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.ellipse(x, y + 5, 5 * s, 2.5 * s, 0, 0, Math.PI * 2);
    g.fill();
    if (p.downed || p.asleep) {
      // lying down
      g.fillStyle = shirt;
      g.fillRect(x - 6 * s, y - 1, 9 * s, 5 * s);
      g.fillStyle = skin;
      g.beginPath();
      g.arc(x + 5 * s, y + 1.5, 2.6 * s, 0, Math.PI * 2);
      g.fill();
      if (p.asleep && !p.downed) {
        g.fillStyle = 'rgba(200,220,255,0.9)';
        g.font = '5px sans-serif';
        g.fillText('z', x + 6 + Math.sin(this.time * 2) * 1, y - 5 - (this.time * 3) % 4);
      }
      return;
    }
    const bob = p.moveT < 1 ? Math.sin(this.time * 18 + p.id) * 0.6 : 0;
    g.fillStyle = shirt;
    g.beginPath();
    g.ellipse(x, y + 1 + bob, 4.2 * s, 4.6 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = skin;
    g.beginPath();
    g.arc(x, y - 4 * s + bob, 3 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = hair;
    g.beginPath();
    g.arc(x, y - 5 * s + bob, 3 * s, Math.PI * 1.05, Math.PI * 1.95);
    g.fill();
    if (p.gear?.weapon && !p.child) {
      g.strokeStyle = '#c8c8d0';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x + 4, y + 4);
      g.lineTo(x + 6, y - 6);
      g.stroke();
    }
    if (p.gear?.coat) {
      g.fillStyle = '#c8a070';
      g.beginPath();
      g.ellipse(x, y - 1 + bob, 4.4 * s, 1.6 * s, 0, 0, Math.PI * 2);
      g.fill();
    }
    if (p.gear?.bow && !p.child) {
      g.strokeStyle = '#b08850';
      g.lineWidth = 0.9;
      g.beginPath();
      g.arc(x - 4, y, 4, -Math.PI / 2.2, Math.PI / 2.2);
      g.stroke();
    }
    if (p.faction === 'prisoner') {
      g.fillStyle = '#d0d0d8';
      g.fillRect(x - 2, y + 2 + bob, 4, 1.2);
    }
    if (p.carry) {
      g.fillStyle = ITEMS[p.carry.type]?.color ?? '#aaa';
      g.fillRect(x - 3, y - 1 + bob, 6, 4);
    }
    if (p.mental) {
      g.fillStyle = '#ffb040';
      g.font = 'bold 6px sans-serif';
      g.fillText('!', x + 5, y - 6);
    } else if (p.prophet) {
      g.strokeStyle = 'rgba(255,240,170,0.8)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.ellipse(x, y - 8.5 * s, 3, 1, 0, 0, Math.PI * 2);
      g.stroke();
    }
    if (p.disease) {
      g.fillStyle = '#9fe070';
      g.fillRect(x - 6, y - 7, 2, 2);
    }
    if (p.cultist) {
      g.fillStyle = '#b02828';
      g.fillRect(x + 4, y - 7, 2, 2);
    }
    if (this.sim?.society?.leader === p.id && !p.dead) {
      g.fillStyle = '#f1d28a';
      g.fillRect(x - 2, y - 10 * (s ?? 1), 4, 1);
      g.fillRect(x - 2, y - 11 * (s ?? 1), 1, 1);
      g.fillRect(x, y - 11 * (s ?? 1), 1, 1);
      g.fillRect(x + 1, y - 11 * (s ?? 1), 1, 1);
    }
  }

  drawAnimal(g, p, x, y) {
    const sp = SPECIES[p.species];
    const col = sp.color;
    const dir = p.x - p.px >= 0 ? 1 : -1;
    if (p.species === 'rat') {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(x, y + 3, 3, 1.8, 0, 0, Math.PI * 2);
      g.fill();
      g.fillRect(x + 2 * dir, y + 1, 2, 2);
      g.strokeStyle = '#8a6a6a';
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(x - 3 * dir, y + 3);
      g.quadraticCurveTo(x - 6 * dir, y + 1, x - 7 * dir, y + 4);
      g.stroke();
      return;
    }
    if (p.species === 'leviathan') {
      // only its back breaks the water: grey humps, a fin and a wake
      const t = this.time;
      g.save();
      g.translate(x, y);
      g.scale(1.8, 1.8);
      g.translate(-x, -y);
      g.strokeStyle = 'rgba(220,240,250,0.45)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x - 16 * dir, y + 3);
      g.quadraticCurveTo(x - 6 * dir, y + 6, x + 6 * dir, y + 3);
      g.stroke();
      for (let k = 0; k < 4; k++) {
        const hx = x - dir * k * 5, hy = y + 1 + Math.sin(t * 3 + k * 1.3) * 1.2;
        g.fillStyle = k === 0 ? '#3a5a6a' : shade(col, k * 6);
        g.beginPath();
        g.ellipse(hx, hy, 4.2 - k * 0.5, 2.6 - k * 0.3, 0, Math.PI, 0);
        g.fill();
      }
      g.fillStyle = '#1a3040';
      g.beginPath();
      g.moveTo(x - 6 * dir, y - 1);
      g.lineTo(x - 8 * dir, y - 6);
      g.lineTo(x - 10 * dir, y - 1);
      g.closePath();
      g.fill();
      g.fillStyle = p.manhunter ? '#ff7050' : '#e0f0a0';
      g.fillRect(x + 2.5 * dir, y - 0.5, 1.2, 1.2);
      g.restore();
      return;
    }
    if (p.species === 'wyrm') {
      const t = this.time;
      g.save();
      g.translate(x, y);
      g.scale(1.8, 1.8);
      g.translate(-x, -y);
      for (let k = 5; k >= 0; k--) {
        const sx = x - dir * k * 4, sy = y + Math.sin(t * 5 + k) * 2;
        g.fillStyle = k === 0 ? '#7a3428' : shade(col, k * 4);
        g.beginPath();
        g.ellipse(sx, sy, 5 - k * 0.4, 4 - k * 0.3, 0, 0, Math.PI * 2);
        g.fill();
        if (k % 2 === 1) {
          g.fillStyle = `rgba(255,${120 + k * 15},40,${0.5 + Math.sin(t * 8 + k) * 0.3})`;
          g.fillRect(sx - 1, sy - 2, 2, 2);
        }
      }
      g.fillStyle = '#ffcc40';
      g.fillRect(x + 2 * dir, y - 2, 1.5, 1.5);
      if (p.manhunter) {
        g.fillStyle = 'rgba(255,80,30,0.25)';
        g.beginPath();
        g.arc(x, y, 14, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
      return;
    }
    if (p.species === 'chicken') {
      const peck = Math.sin(this.time * 6 + p.id) > 0.7 ? 1.5 : 0;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(x, y + 4, 3, 1.2, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(x, y + 1, 3, 2.4, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(x + 2.5 * dir, y - 1 + peck, 1.6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#d83a2a';
      g.fillRect(x + 2.2 * dir, y - 3 + peck, 1.2, 1);
      g.fillStyle = '#e8a030';
      g.fillRect(x + 3.8 * dir, y - 1 + peck, 1.2, 0.8);
      g.fillRect(x - 1, y + 3, 0.7, 1.5);
      g.fillRect(x + 0.5, y + 3, 0.7, 1.5);
      return;
    }
    if (sp.mythic) {
      g.save();
      g.translate(x, y);
      g.scale(2.2, 2.2);
      g.translate(-x, -y + 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.ellipse(x, y + 5, 5, 2, 0, 0, Math.PI * 2);
    g.fill();
    if (p.downed) {
      g.fillStyle = col;
      g.fillRect(x - 5, y, 10, 4);
      return;
    }
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(x, y + 1, 5.5, 3.5, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(x + 5 * dir, y - 2, 2.6, 2.2, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = shade(col, -35);
    g.fillRect(x - 4, y + 3, 1.5, 3);
    g.fillRect(x + 3, y + 3, 1.5, 3);
    if (p.species === 'deer') {
      g.strokeStyle = '#d8c8a8';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x + 5 * dir, y - 4);
      g.lineTo(x + 4 * dir, y - 7);
      g.moveTo(x + 6 * dir, y - 4);
      g.lineTo(x + 7 * dir, y - 7);
      g.stroke();
    } else if (p.species === 'boar') {
      g.fillStyle = '#eee';
      g.fillRect(x + 7 * dir - 0.5, y - 1.5, 1.5, 1);
    } else if (p.species === 'goat') {
      g.strokeStyle = '#6a6058';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x + 5 * dir, y - 4);
      g.quadraticCurveTo(x + 3 * dir, y - 7, x + 2 * dir, y - 5);
      g.stroke();
      g.fillStyle = '#e8e0d0';
      g.fillRect(x + 6 * dir - 0.5, y, 1, 1.5);
    }
    // a collar marks the colony's own animals
    if (p.tamed) {
      g.fillStyle = p.species === 'wolf' ? '#c03838' : '#3a78c0';
      g.fillRect(x + 3 * dir - 1, y - 2, 2, 2);
    }
    if (p.manhunter) {
      g.fillStyle = '#ff3030';
      g.fillRect(x + 4 * dir, y - 3, 1, 1);
    }
    if (sp.mythic) {
      g.fillStyle = '#e8dcc0';
      g.fillRect(x + 6 * dir, y - 4, 1, 1);
      g.restore();
    }
  }

  drawFire(g) {
    const { world } = this.sim;
    const t = this.time;
    for (const i of this.sim.env.fires) {
      const f = world.fire[i];
      if (f <= 0) continue;
      const x = world.tx(i) * TILE, y = world.ty(i) * TILE;
      g.fillStyle = `rgba(255,80,20,${Math.min(0.5, f * 0.4)})`;
      g.fillRect(x, y, TILE, TILE);
      for (let k = 0; k < 3; k++) {
        const ph = t * 9 + i * 1.7 + k * 2.1;
        const fx = x + 3 + k * 5 + Math.sin(ph) * 1.5;
        const fh = (5 + Math.sin(ph * 1.3) * 2) * Math.min(1.3, f + 0.3);
        g.fillStyle = k === 1 ? '#ffd040' : '#ff7020';
        g.beginPath();
        g.moveTo(fx - 2.5, y + TILE - 2);
        g.quadraticCurveTo(fx, y + TILE - 2 - fh * 2, fx + 2.5, y + TILE - 2);
        g.fill();
      }
    }
  }

  drawEffects(g) {
    const { sim } = this;
    for (const e of sim.effects) {
      const k = Math.min(1, e.t / e.life);
      const X = e.x * TILE + TILE / 2, Y = e.y * TILE + TILE / 2;
      switch (e.type) {
        case 'dust': {
          g.fillStyle = `rgba(150,140,120,${0.35 * (1 - k)})`;
          g.beginPath();
          g.arc(X, Y, 10 + k * 26, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case 'bolt': {
          g.strokeStyle = `rgba(230,240,255,${1 - k})`;
          g.lineWidth = 2;
          g.beginPath();
          let px = X, py = Y - 260;
          g.moveTo(px, py);
          const rng = hash(e.x * 131 + e.y);
          for (let s = 1; s <= 10; s++) {
            const nx = X + (((rng >> s) % 21) - 10) * (1 - s / 10);
            const ny = Y - 260 + 26 * s;
            g.lineTo(nx, ny);
          }
          g.stroke();
          g.fillStyle = `rgba(200,220,255,${0.5 * (1 - k)})`;
          g.beginPath();
          g.arc(X, Y, 14 * (1 - k) + 4, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case 'glow': {
          g.fillStyle = hexA(e.color, 0.5 * (1 - k));
          g.beginPath();
          g.arc(X, Y, 6 + 20 * k, 0, Math.PI * 2);
          g.fill();
          for (let s = 0; s < 6; s++) {
            const a = s + this.time * 2;
            g.fillStyle = hexA(e.color, 1 - k);
            g.fillRect(X + Math.cos(a) * 10 * k * 1.5, Y - 30 * k + Math.sin(a) * 6, 1.5, 1.5);
          }
          break;
        }
        case 'ring': {
          g.strokeStyle = hexA(e.color, 1 - k);
          g.lineWidth = 2;
          g.beginPath();
          g.arc(X, Y, e.r * TILE * (0.3 + k), 0, Math.PI * 2);
          g.stroke();
          break;
        }
        case 'meteor': {
          const sx = X + 300 * (1 - k), sy = Y - 400 * (1 - k);
          g.strokeStyle = 'rgba(255,180,80,0.8)';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(sx, sy);
          g.lineTo(sx + 40, sy - 55);
          g.stroke();
          g.fillStyle = '#fff2c0';
          g.beginPath();
          g.arc(sx, sy, 4, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = `rgba(255,80,40,${0.3 + k * 0.5})`;
          g.beginPath();
          g.arc(X, Y, 3 * TILE * (1.2 - k), 0, Math.PI * 2);
          g.stroke();
          break;
        }
        case 'impact': {
          g.fillStyle = `rgba(255,200,120,${0.6 * (1 - k)})`;
          g.beginPath();
          g.arc(X, Y, 60 * k + 8, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = `rgba(255,255,255,${1 - k})`;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(X, Y, 100 * k, 0, Math.PI * 2);
          g.stroke();
          break;
        }
        case 'hit': {
          g.fillStyle = `rgba(255,60,40,${1 - k})`;
          g.beginPath();
          g.arc(X, Y - 2, 3 + 3 * k, 0, Math.PI * 2);
          g.fill();
          break;
        }
        case 'arrow': {
          const tx = e.tx * TILE + TILE / 2, ty = e.ty * TILE + TILE / 2;
          const ax = X + (tx - X) * Math.min(1, k * 1.6), ay = Y + (ty - Y) * Math.min(1, k * 1.6) - Math.sin(Math.min(1, k * 1.6) * Math.PI) * 6;
          const ang = Math.atan2(ty - Y, tx - X);
          g.strokeStyle = `rgba(240,225,190,${1 - k * 0.6})`;
          g.lineWidth = 0.9;
          g.beginPath();
          g.moveTo(ax - Math.cos(ang) * 4, ay - Math.sin(ang) * 4);
          g.lineTo(ax, ay);
          g.stroke();
          break;
        }
        case 'shot':
        case 'swing': {
          g.strokeStyle = `rgba(255,255,220,${(1 - k) * 0.8})`;
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(X, Y);
          g.lineTo(e.tx * TILE + TILE / 2, e.ty * TILE + TILE / 2);
          g.stroke();
          break;
        }
        case 'bubble': {
          g.globalAlpha = Math.min(1, (1 - k) * 2);
          g.fillStyle = 'rgba(20,20,30,0.7)';
          g.beginPath();
          g.arc(X + 6, Y - 14 - k * 6, 4.5, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = e.color;
          g.font = 'bold 6px sans-serif';
          g.textAlign = 'center';
          g.fillText(e.icon, X + 6, Y - 12 - k * 6);
          g.globalAlpha = 1;
          break;
        }
        case 'alert': {
          g.strokeStyle = `rgba(255,60,60,${(1 - k) * (0.5 + 0.5 * Math.sin(this.time * 10))})`;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(X, Y, 20 + 10 * Math.sin(this.time * 6), 0, Math.PI * 2);
          g.stroke();
          break;
        }
      }
    }
  }

  drawTargeting(g) {
    if (!this.targeting || !this.hover) return;
    const { power } = this.targeting;
    const { x, y } = this.hover;
    const color = power.cat === 'wrath' ? '255,90,70' : power.cat === 'grace' ? '255,225,140' : '150,220,255';
    g.strokeStyle = `rgba(${color},0.9)`;
    g.fillStyle = `rgba(${color},0.15)`;
    g.lineWidth = 1;
    if (power.target === 'area') {
      g.beginPath();
      g.arc(x * TILE + TILE / 2, y * TILE + TILE / 2, (power.radius + 0.5) * TILE, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    } else {
      g.fillRect(x * TILE, y * TILE, TILE, TILE);
      g.strokeRect(x * TILE + 0.5, y * TILE + 0.5, TILE - 1, TILE - 1);
    }
  }

  /** Weather fronts drifting over the land: a cloud shadow and rain or snow beneath it. */
  drawFronts(g) {
    const sim = this.sim;
    if (!frontsActive(sim) || !sim.fronts.list.length) return;
    const t = this.time;
    const cold = sim.env.temperature < 0;
    const hourFrac = sim.minute / 60;
    for (const f of sim.fronts.list) {
      const cx = (f.x + f.vx * hourFrac) * TILE, cy = (f.y + f.vy * hourFrac) * TILE, R = f.r * TILE;
      const v = this.view;
      if (cx + R < v.x0 * TILE || cx - R > (v.x1 + 1) * TILE || cy + R < v.y0 * TILE || cy - R > (v.y1 + 1) * TILE) continue;
      const storm = f.type === 'storm';
      const grad = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
      grad.addColorStop(0, `rgba(${storm ? '30,34,48' : '60,70,90'},${(storm ? 0.32 : 0.2) * f.strength})`);
      grad.addColorStop(1, 'rgba(60,70,90,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
      // rain or snow falling inside it
      g.save();
      g.beginPath();
      g.arc(cx, cy, R * 0.92, 0, Math.PI * 2);
      g.clip();
      const n = Math.floor((storm ? 220 : 130) * f.strength * (f.r / 15) ** 2 * 0.5);
      if (cold) {
        g.fillStyle = 'rgba(255,255,255,0.8)';
        for (let k = 0; k < n; k++) {
          const hx = hash(k * 2246822519 + f.id * 97);
          const x = cx - R + (((hx % 10000) / 10000) * 2 * R + Math.sin(t + k) * 6 + t * 8) % (2 * R);
          const y = cy - R + ((((hx >> 7) % 10000) / 10000) * 2 * R + t * 18 * (1 + (k % 3) * 0.3)) % (2 * R);
          g.fillRect(x, y, 1.2, 1.2);
        }
      } else {
        g.strokeStyle = 'rgba(170,190,230,0.45)';
        g.lineWidth = 0.6;
        g.beginPath();
        for (let k = 0; k < n; k++) {
          const hx = hash(k * 2654435761 + f.id * 131);
          const x = cx - R + (((hx % 10000) / 10000) * 2 * R + t * 20) % (2 * R);
          const y = cy - R + ((((hx >> 7) % 10000) / 10000) * 2 * R + t * 260) % (2 * R);
          g.moveTo(x, y);
          g.lineTo(x - 1, y + 4);
        }
        g.stroke();
      }
      g.restore();
    }
  }

  drawWeather(g, W, H) {
    const { env } = this.sim;
    const w = WEATHER[env.weather];
    const t = this.time;
    // once fronts carry the rain, it is drawn where it falls (drawFronts), not over the whole screen
    const local = frontsActive(this.sim) && !env.forced;
    if (w.rain > 0 && !w.snow && !local) {
      g.strokeStyle = 'rgba(170,190,230,0.35)';
      g.lineWidth = 1 * this.dpr;
      g.beginPath();
      const n = Math.floor(260 * w.rain);
      for (let k = 0; k < n; k++) {
        const hx = hash(k * 2654435761);
        const x = ((hx % 10000) / 10000) * W + ((t * 120) % 40) * this.dpr;
        const y = ((((hx >> 7) % 10000) / 10000) * H + t * 900 * this.dpr) % H;
        g.moveTo(x, y);
        g.lineTo(x - 3 * this.dpr, y + 12 * this.dpr);
      }
      g.stroke();
    }
    if (w.snow && !local) {
      g.fillStyle = 'rgba(255,255,255,0.8)';
      const n = Math.floor(300 * w.rain);
      for (let k = 0; k < n; k++) {
        const hx = hash(k * 2246822519);
        const x = (((hx % 10000) / 10000) * W + Math.sin(t + k) * 20 * this.dpr + t * 30 * this.dpr) % W;
        const y = ((((hx >> 7) % 10000) / 10000) * H + t * 60 * this.dpr * (1 + (k % 3) * 0.3)) % H;
        g.fillRect(x, y, 2 * this.dpr, 2 * this.dpr);
      }
    }
    if (w.fog) {
      g.fillStyle = 'rgba(200,205,215,0.22)';
      g.fillRect(0, 0, W, H);
    }
    if (env.conditions.some((c) => c.type === 'ashfall')) {
      g.fillStyle = 'rgba(90,84,80,0.22)';
      g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(70,66,64,0.7)';
      for (let k = 0; k < 160; k++) {
        const hx = hash(k * 3266489917);
        const x = (((hx % 10000) / 10000) * W + Math.sin(t * 0.7 + k) * 30 * this.dpr) % W;
        const y = ((((hx >> 7) % 10000) / 10000) * H + t * 25 * this.dpr * (1 + (k % 4) * 0.2)) % H;
        g.fillRect(x, y, 2 * this.dpr, 2 * this.dpr);
      }
    }
  }

  darkness() {
    const { sim } = this;
    const h = (sim.tick % TICKS_PER_DAY) / TICKS_PER_HOUR;
    let d;
    if (h < 5) d = 1;
    else if (h < 7) d = 1 - (h - 5) / 2;
    else if (h < 19) d = 0;
    else if (h < 21) d = (h - 19) / 2;
    else d = 1;
    let a = d * 0.62;
    if (sim.env.conditions.some((c) => c.type === 'eclipse')) a = Math.max(a, 0.6);
    if (sim.env.conditions.some((c) => c.type === 'ashfall')) a += 0.18;
    const wx = WEATHER[sim.env.weather];
    if (wx.rain >= 0.8 || sim.env.weather === 'cloudy') a += 0.06;
    return a;
  }

  drawLight(g, W, H, z, sx, sy) {
    const { sim } = this;
    const { world } = sim;
    const a = this.darkness();
    const aurora = sim.env.conditions.some((c) => c.type === 'aurora');
    if (a <= 0.01 && !aurora) return;
    const l = this.lctx;
    l.globalCompositeOperation = 'source-over';
    l.clearRect(0, 0, W, H);
    l.fillStyle = `rgba(8,12,34,${a})`;
    l.fillRect(0, 0, W, H);
    l.globalCompositeOperation = 'destination-out';
    const toScreen = (tx, ty) => [W / 2 + (tx * TILE + TILE / 2 - this.cam.x) * z + sx, H / 2 + (ty * TILE + TILE / 2 - this.cam.y) * z + sy];
    const light = (tx, ty, r, strength) => {
      const [x, y] = toScreen(tx, ty);
      const R = r * TILE * z;
      if (x < -R || y < -R || x > W + R || y > H + R) return;
      const grad = l.createRadialGradient(x, y, 0, x, y, R);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      l.fillStyle = grad;
      l.beginPath();
      l.arc(x, y, R, 0, Math.PI * 2);
      l.fill();
    };
    for (const b of world.buildings.values()) {
      if (!b.built) continue;
      const d = BUILDINGS[b.type];
      const flick = 0.95 + Math.sin(this.time * 7 + b.id) * 0.05;
      if (d.light) light(b.x + (b.w - 1) / 2, b.y + (b.h - 1) / 2, d.light * flick, 0.9);
      else if (d.beds) light(b.x + (b.w - 1) / 2, b.y + (b.h - 1) / 2, 2.5, 0.5);
    }
    let n = 0;
    for (const i of sim.env.fires) {
      if (n++ > 120) break;
      light(world.tx(i), world.ty(i), 3.5, 0.8);
    }
    for (const e of sim.effects) {
      if (e.type === 'glow' || e.type === 'impact' || e.type === 'bolt') light(e.x, e.y, 6, 1 - e.t / e.life);
    }
    for (const p of world.pawns) if (p.prophet && !p.dead) light(p.x, p.y, 2, 0.5);
    g.drawImage(this.light, 0, 0);
    // warm tint near fires
    if (aurora && a > 0.2) {
      const grad = g.createLinearGradient(0, 0, W, H * 0.6);
      const ph = Math.sin(this.time * 0.5);
      grad.addColorStop(0, `rgba(80,255,160,${0.08 + ph * 0.03})`);
      grad.addColorStop(0.5, `rgba(150,90,255,${0.07 - ph * 0.02})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }
  }

  // ------------------------------------------------------------ picking
  pick(sx, sy) {
    const { world } = this.sim;
    const wpos = this.screenToWorld(sx, sy);
    let best = null, bd = 10;
    for (const p of world.pawns) {
      if (p.dead || p.left) continue;
      const pos = this.pawnPos(p);
      const d = Math.hypot(pos.x - wpos.x, pos.y - wpos.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    if (best) return { pawn: best.id };
    const tx = Math.floor(wpos.x / TILE), ty = Math.floor(wpos.y / TILE);
    if (!world.inBounds(tx, ty)) return null;
    const i = world.idx(tx, ty);
    const bid = world.buildingAt[i];
    if (bid >= 0) return { building: bid, tile: i };
    return { tile: i };
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${Math.max(0, a)})`;
}

// A wall segment joins up with its neighbours on the ring: sharpened stakes, a plank gate, or
// coursed stone. Battered segments show splits and cracks.
function drawWall(g, world, b, X, Y) {
  const at = (dx, dy) => {
    const x = b.x + dx, y = b.y + dy;
    if (!world.inBounds(x, y)) return false;
    const id = world.buildingAt[world.idx(x, y)];
    const o = id >= 0 && world.buildings.get(id);
    return !!(o && BUILDINGS[o.type].defence);
  };
  const cx = X + 8, cy = Y + 8;
  const hurt = b.built ? 1 - b.hp / 100 : 0;
  const ghost = !b.built;
  g.globalAlpha = ghost ? 0.45 : 1;
  // the run of the wall toward each neighbour
  const links = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].filter(([dx, dy]) => at(dx, dy));
  if (b.type === 'stonewall') {
    g.strokeStyle = '#4a4a52';
    g.lineWidth = 7;
    g.lineCap = 'round';
    for (const [dx, dy] of links) {
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + dx * 8, cy + dy * 8);
      g.stroke();
    }
    g.fillStyle = '#8c8c96';
    g.fillRect(X + 3, Y + 3, 10, 10);
    g.strokeStyle = '#6a6a74';
    g.lineWidth = 1;
    g.strokeRect(X + 3.5, Y + 3.5, 9, 9);
    g.beginPath();
    g.moveTo(X + 3, Y + 8);
    g.lineTo(X + 13, Y + 8);
    g.moveTo(X + 8, Y + 3);
    g.lineTo(X + 8, Y + 8);
    g.stroke();
  } else {
    g.strokeStyle = b.type === 'gate' ? '#6a4a26' : '#7a5a30';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (const [dx, dy] of links) {
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + dx * 8, cy + dy * 8);
      g.stroke();
    }
    if (b.type === 'gate') {
      g.fillStyle = '#5a3c1c';
      g.fillRect(X + 2, Y + 2, 12, 12);
      g.fillStyle = '#8a6838';
      for (let k = 0; k < 3; k++) g.fillRect(X + 3 + k * 4, Y + 3, 3, 10);
      g.fillStyle = '#3a2a16';
      g.fillRect(X + 2, Y + 7, 12, 2);
    } else {
      // three sharpened stakes
      g.fillStyle = '#8a6838';
      for (let k = 0; k < 3; k++) {
        const sx = X + 3 + k * 4;
        g.beginPath();
        g.moveTo(sx, Y + 14);
        g.lineTo(sx, Y + 4);
        g.lineTo(sx + 1.5, Y + 1);
        g.lineTo(sx + 3, Y + 4);
        g.lineTo(sx + 3, Y + 14);
        g.fill();
      }
    }
  }
  if (hurt > 0.25) {
    g.strokeStyle = 'rgba(20,12,6,0.85)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(X + 5, Y + 3);
    g.lineTo(X + 8, Y + 8);
    g.lineTo(X + 6, Y + 13);
    if (hurt > 0.6) {
      g.moveTo(X + 11, Y + 2);
      g.lineTo(X + 9, Y + 9);
      g.lineTo(X + 12, Y + 14);
    }
    g.stroke();
  }
  g.lineCap = 'butt';
  g.lineWidth = 1;
  g.globalAlpha = 1;
}
