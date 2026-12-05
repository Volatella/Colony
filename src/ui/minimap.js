// A small overview map: terrain, buildings, settlers, threats and the camera's view.
import { TERRAIN, P } from '../sim/defs.js';
import { TILE } from './renderer.js';

export class Minimap {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.ctx = canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.baseFor = null;
    this.timer = 0;
    canvas.addEventListener('mousedown', (e) => this.jump(e));
    canvas.addEventListener('mousemove', (e) => {
      if (e.buttons & 1) this.jump(e);
    });
  }

  jump(e) {
    const { world } = this.game.sim;
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * world.w;
    const y = ((e.clientY - r.top) / r.height) * world.h;
    this.game.renderer.cam.x = x * TILE;
    this.game.renderer.cam.y = y * TILE;
    this.game.follow = null;
    e.preventDefault();
  }

  rebuildBase() {
    const { world } = this.game.sim;
    this.base.width = world.w;
    this.base.height = world.h;
    const g = this.base.getContext('2d');
    const img = g.createImageData(world.w, world.h);
    for (let i = 0; i < world.w * world.h; i++) {
      let c = TERRAIN[world.terrain[i]].color;
      if (world.plant[i] === P.TREE) c = [44, 84, 44];
      if (world.farm[i]) c = [120, 96, 56];
      img.data[i * 4] = c[0];
      img.data[i * 4 + 1] = c[1];
      img.data[i * 4 + 2] = c[2];
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.baseFor = this.game.sim;
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.5;
    const sim = this.game.sim;
    const { world } = sim;
    if (this.baseFor !== sim || sim.tick % 120 < 10 || world.dirty.size) this.rebuildBase();
    const W = this.canvas.width, H = this.canvas.height;
    const g = this.ctx;
    const sx = W / world.w, sy = H / world.h;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.base, 0, 0, W, H);
    if (world.snowLevel > 0.05) {
      g.fillStyle = `rgba(240,245,255,${world.snowLevel * 0.5})`;
      g.fillRect(0, 0, W, H);
    }
    g.fillStyle = '#d8b880';
    for (const b of world.buildings.values()) g.fillRect(b.x * sx, b.y * sy, Math.max(2, b.w * sx), Math.max(2, b.h * sy));
    g.fillStyle = '#ff6a2a';
    for (const i of sim.env.fires) g.fillRect(world.tx(i) * sx, world.ty(i) * sy, Math.max(1.5, sx), Math.max(1.5, sy));
    for (const p of world.pawns) {
      if (p.dead || p.left) continue;
      if (p.kind === 'animal') g.fillStyle = p.manhunter ? '#ff4040' : 'rgba(220,200,160,0.7)';
      else g.fillStyle = p.faction === 'colony' ? '#ffffff' : p.faction === 'raiders' ? '#ff3030' : '#70c8ff';
      const r = p.kind === 'human' ? 2.5 : 1.5;
      g.fillRect(p.x * sx - r / 2, p.y * sy - r / 2, r, r);
    }
    // camera rectangle
    const rd = this.game.renderer;
    const tl = rd.screenToWorld(0, 0);
    const br = rd.screenToWorld(rd.canvas.width / rd.dpr, rd.canvas.height / rd.dpr);
    g.strokeStyle = 'rgba(255,240,180,0.9)';
    g.lineWidth = 1;
    g.strokeRect((tl.x / TILE) * sx, (tl.y / TILE) * sy, ((br.x - tl.x) / TILE) * sx, ((br.y - tl.y) / TILE) * sy);
  }
}
