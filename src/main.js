// Entry point: game loop, camera and input.
import { Simulation } from './sim/simulation.js';
import { Renderer, TILE } from './ui/renderer.js';
import { UI } from './ui/ui.js';
import { Minimap } from './ui/minimap.js';
import { saveToSlot } from './ui/storage.js';
import { SPECIES } from './sim/defs.js';
import { SoundEngine } from './ui/audio.js';
import { Tutorial } from './ui/tutorial.js';
import { startUpdateWatcher } from './ui/updater.js';

const SPEEDS = [0, 20, 60, 180, 480]; // ticks (game minutes) per real second
const canvas = document.getElementById('view');

const game = {
  sim: null,
  renderer: null,
  ui: null,
  speed: 1,
  lastSpeed: 1,
  follow: null,
  shiftHeld: false,
  setSpeed(s) {
    if (s > 0) this.lastSpeed = s;
    this.speed = s;
    this.ui?.updateTopbar();
  },
  newGame(opts) {
    this.sim = new Simulation(opts);
    this.started = true;
    this.renderer.setSim(this.sim);
    this.renderer.selected = null;
    this.renderer.targeting = null;
    this.follow = null;
    this.ui.attach(this.sim);
    this.lastAutosaveDay = this.sim.day;
    this.setSpeed(1);
    this.ui.update(true);
  },
  loadGame(json) {
    this.sim = Simulation.fromSave(json);
    this.started = true;
    this.renderer.setSim(this.sim);
    this.renderer.selected = null;
    this.renderer.targeting = null;
    this.follow = null;
    this.ui.attach(this.sim);
    this.lastAutosaveDay = this.sim.day;
    this.setSpeed(1);
    this.ui.update(true);
  },
  centerOn(pawnId) {
    const p = this.sim.world.getPawn(pawnId);
    if (!p) return;
    this.renderer.cam.x = p.x * TILE + TILE / 2;
    this.renderer.cam.y = p.y * TILE + TILE / 2;
  },
};

game.sim = new Simulation({ storyteller: 'fate' });
game.renderer = new Renderer(canvas, game.sim);
game.ui = new UI(game);
game.audio = new SoundEngine(game.ui.settings);
game.ui.tutorial = new Tutorial(game);
game.ui.attach(game.sim);
game.minimap = new Minimap(document.getElementById('minimap'), game);
game.renderer.resize();
window.addEventListener('resize', () => game.renderer.resize());
game.ui.showStart(true);

// ---------------------------------------------------------------- input
const keys = new Set();
let drag = null;

canvas.addEventListener('mousedown', (e) => {
  drag = { x: e.clientX, y: e.clientY, cx: game.renderer.cam.x, cy: game.renderer.cam.y, moved: false, button: e.button };
});
window.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  game.renderer.hover = game.renderer.screenToTile(e.clientX - r.left, e.clientY - r.top);
  updateHoverTip(e, r);
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  if (drag.moved) {
    game.renderer.cam.x = drag.cx - dx / game.renderer.cam.zoom;
    game.renderer.cam.y = drag.cy - dy / game.renderer.cam.zoom;
    game.renderer.clampCam();
    game.follow = null;
    canvas.style.cursor = 'grabbing';
  }
});
window.addEventListener('mouseup', (e) => {
  if (!drag) return;
  const wasDrag = drag.moved;
  const button = drag.button;
  drag = null;
  canvas.style.cursor = '';
  if (wasDrag || e.target !== canvas) return;
  const r = canvas.getBoundingClientRect();
  const pick = game.renderer.pick(e.clientX - r.left, e.clientY - r.top);
  if (button === 2) {
    if (game.renderer.targeting) game.ui.disarm();
    else game.ui.select(null);
    return;
  }
  if (game.renderer.targeting) game.ui.applyTargeted(pick);
  else game.ui.select(pick);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mouseleave', () => {
  document.getElementById('hover-tip').hidden = true;
});

const hoverTip = document.getElementById('hover-tip');
function updateHoverTip(e, r) {
  const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && e.target === canvas;
  if (!inside || drag?.moved) {
    hoverTip.hidden = true;
    return;
  }
  const pick = game.renderer.pick(e.clientX - r.left, e.clientY - r.top);
  let text = '';
  if (pick?.pawn) {
    const p = game.sim.world.getPawn(pick.pawn);
    if (p) text = p.kind === 'animal' ? `${p.tamed && p.species === 'wolf' ? 'Guard dog' : SPECIES[p.species].name}${p.tamed ? ' (tame)' : ''}${p.manhunter ? ' (manhunting)' : ''}` : `${p.name} — ${p.downed ? 'downed' : p.job?.label ?? 'idle'}`;
  } else if (pick?.building) {
    const b = game.sim.world.buildings.get(pick.building);
    if (b) text = b.type === 'grave' ? `Grave of ${b.epitaph}` : `${b.type[0].toUpperCase() + b.type.slice(1)}${b.built ? '' : ' (under construction)'}`;
  }
  if (!text) {
    hoverTip.hidden = true;
    return;
  }
  hoverTip.textContent = text;
  hoverTip.hidden = false;
  hoverTip.style.left = `${e.clientX - r.left + 14}px`;
  hoverTip.style.top = `${e.clientY - r.top + 14}px`;
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  const sx = e.clientX - r.left, sy = e.clientY - r.top;
  const before = game.renderer.screenToWorld(sx, sy);
  game.renderer.cam.zoom *= Math.exp(-e.deltaY * 0.0015);
  game.renderer.clampCam();
  const after = game.renderer.screenToWorld(sx, sy);
  game.renderer.cam.x += before.x - after.x;
  game.renderer.cam.y += before.y - after.y;
  game.renderer.clampCam();
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const help = document.getElementById('help');
  if (e.key === '?' || (e.key === 'Escape' && !help.hidden)) {
    game.ui.toggleHelp(e.key === '?' ? undefined : false);
    return;
  }
  const tabKeys = { i: 'inspect', c: 'colony', o: 'world', t: 'tech', g: 'goals', l: 'chronicle' };
  const k = e.key.toLowerCase();
  if (!e.ctrlKey && !e.metaKey && !e.altKey && document.getElementById('modal').hidden) {
    if (tabKeys[k]) {
      game.ui.setTab(tabKeys[k]);
      return;
    }
    if (k === 'm') {
      game.ui.toggleMute();
      return;
    }
  }
  if (e.key === 'Shift') game.shiftHeld = true;
  keys.add(e.key.toLowerCase());
  if (e.key === ' ') {
    e.preventDefault();
    game.setSpeed(game.speed ? 0 : game.lastSpeed);
  } else if (['1', '2', '3', '4'].includes(e.key)) game.setSpeed(+e.key);
  else if (e.key === 'Escape') {
    if (game.renderer.targeting) game.ui.disarm();
    else game.ui.select(null);
  } else if (e.key.toLowerCase() === 'f') {
    const sel = game.renderer.selected;
    game.follow = game.follow ? null : sel?.pawn ?? null;
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') game.shiftHeld = false;
  keys.delete(e.key.toLowerCase());
});
window.addEventListener('blur', () => keys.clear());

// ---------------------------------------------------------------- loop
let last = performance.now();
let acc = 0;
let uiTimer = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const modalOpen = !document.getElementById('modal').hidden;
  const speed = modalOpen ? 1 : game.speed;
  if (speed > 0) {
    acc += dt * SPEEDS[speed];
    let n = Math.floor(acc);
    acc -= n;
    const t0 = performance.now();
    while (n-- > 0) {
      game.sim.step();
      if (performance.now() - t0 > 16) {
        acc = 0;
        break;
      }
    }
  }
  // camera
  const cam = game.renderer.cam;
  const pan = (600 * dt) / cam.zoom;
  if (keys.has('w') || keys.has('arrowup')) cam.y -= pan;
  if (keys.has('s') || keys.has('arrowdown')) cam.y += pan;
  if (keys.has('a') || keys.has('arrowleft')) cam.x -= pan;
  if (keys.has('d') || keys.has('arrowright')) cam.x += pan;
  if (game.follow) {
    const p = game.sim.world.getPawn(game.follow);
    if (p && !p.dead) {
      const pos = game.renderer.pawnPos(p);
      cam.x += (pos.x - cam.x) * Math.min(1, dt * 6);
      cam.y += (pos.y - cam.y) * Math.min(1, dt * 6);
    } else game.follow = null;
  }
  game.renderer.clampCam();
  game.renderer.render(dt);
  game.minimap.update(dt);
  game.audio.update(game.sim, modalOpen ? 0 : game.speed, dt);
  // autosave once per in-game day
  if (!modalOpen && game.ui.settings.autosave && game.sim.day !== game.lastAutosaveDay) {
    if (game.lastAutosaveDay !== undefined) {
      try {
        saveToSlot('auto', game.sim);
      } catch (err) {
        console.warn('Autosave failed', err);
      }
    }
    game.lastAutosaveDay = game.sim.day;
  }
  uiTimer += dt;
  if (uiTimer > 0.25) {
    uiTimer = 0;
    game.ui.update();
    game.ui.tutorial.update();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.game = game;

// On the hosted build, offer to autosave and reload when a new version is deployed.
startUpdateWatcher(() => {
  if (game.started) saveToSlot('auto', game.sim);
});
