// Browser smoke test: serves the game, starts a world, exercises the UI and fails on any console error.
// Usage: node tools/smoke.mjs [seconds=20] [screenshot.png]
// Needs Playwright with Chromium (require('playwright') must resolve).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const seconds = +(process.argv[2] ?? 20);
const shot = process.argv[3];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  if (path.endsWith('/')) path += 'index.html';
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    // version.json exists only in the hosted build; the updater expects a quiet miss locally.
    res.writeHead(path.endsWith('version.json') ? 204 : 404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/`;

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  console.error('Playwright is not installed; skipping the browser smoke test.');
  server.close();
  process.exit(0);
}
const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e.stack ?? e).split('\n').slice(0, 3).join(' / ')));

const step = async (label, fn) => {
  try {
    await fn();
  } catch (e) {
    errors.push(`${label}: ${e.message}`);
  }
};

await page.goto(url);
await step('mods', async () => {
  await page.click('[data-action="menu-tab"][data-tab="mods"]');
  await page.waitForSelector('[data-example]');
  for (const b of await page.locator('[data-example]').all()) {
    await b.click();
    await page.waitForSelector('[data-example]');
  }
  if ((await page.locator('[data-mod-toggle]').count()) < 2) throw new Error('example mods did not install');
  await page.fill('#mod-paste', '{"id": "Broken!"}');
  await page.click('#mod-install');
  if (await page.locator('#mod-errors').isHidden()) throw new Error('a bad mod was not reported');
});
await step('scenario editor', async () => {
  await page.click('[data-action="menu-tab"][data-tab="scenarios"]');
  await page.click('#sc-new');
  await page.fill('#sc-name', 'Smoke Town');
  await page.fill('#sc-goods', 'wood 50, apples 10');
  await page.selectOption('#g-kind-1', 'building');
  await page.fill('#g-target-1', '1');
  await page.selectOption('#g-what-1', 'b:cidery');
  await page.click('#sc-save');
  if ((await page.locator('[data-sc-play]').count()) !== 1) throw new Error('the scenario was not saved');
  await page.click('[data-sc-play]');
  const picked = await page.inputValue('#opt-scenario');
  if (!picked.startsWith('custom:')) throw new Error('Play did not choose the scenario');
});
await step('begin', async () => {
  await page.fill('#opt-seed', '4242');
  await page.click('#opt-go');
});
await step('fast', () => page.keyboard.press('4'));
for (const key of ['c', 'o', 't', 'g', 'l', 'i']) {
  await step('tab ' + key, async () => {
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
  });
}
await step('help', async () => {
  await page.keyboard.press('?');
  if (await page.locator('#help').isHidden()) throw new Error('help overlay did not open');
  await page.keyboard.press('Escape');
});
await step('mute', async () => {
  await page.keyboard.press('m');
  await page.keyboard.press('m');
});
await step('cast', async () => {
  await page.click('.power[data-id="rain"]');
});
await page.waitForTimeout(seconds * 1000);
await step('pause', async () => {
  await page.keyboard.press(' ');
  if (await page.evaluate(() => window.game.speed !== 0)) await page.keyboard.press(' ');
  if (await page.locator('#paused').isHidden()) throw new Error('pause indicator not shown');
});
await step('late game', async () => {
  // leap to the second year in the Iron Age, with a myth to tell and wonders on offer
  await page.evaluate(async () => {
    const sim = window.game.sim;
    const { TECHS } = await import('./src/sim/tech.js');
    for (const t of TECHS) if (!sim.tech.known.includes(t.id)) sim.tech.known.push(t.id);
    sim.director.unlimited = true;
    const { usePower } = await import('./src/sim/powers.js');
    usePower(sim, 'manna', { tile: sim.world.idx(sim.world.center.x, sim.world.center.y) });
    sim.tick += 41 * 1440;
  });
  await page.keyboard.press('c');
  await page.waitForTimeout(400);
  const txt = await page.locator('#tab-colony').innerText();
  if (!/wonders/i.test(txt)) throw new Error('no Wonders section in the late game');
  await page.click('[data-action="inspire"]');
  await page.keyboard.press('g');
  await page.waitForTimeout(300);
  await page.click('[data-action="epilogue"]');
  if (await page.locator('.dialog.epilogue').isHidden()) throw new Error('the epilogue did not open');
  await page.click('[data-action="epilogue-close"]');
  await page.keyboard.press('4');
});
await step('rival god', async () => {
  // a rival comes and acts; the card offers an answer, and the Goals panel shows it
  await page.evaluate(async () => {
    const sim = window.game.sim;
    const { arrive, rivalAct } = await import('./src/sim/rival.js');
    window.game.ui.settings.eventCards = true;
    arrive(sim, 'wrathful');
    sim.rival.favor = 100;
    rivalAct(sim, 'storm');
  });
  await page.waitForTimeout(400);
  if (await page.locator('#event-card.rival [data-action="answer-rival"]').count() !== 1) throw new Error('no answer card for the rival');
  await page.click('#event-card [data-action="answer-rival"]');
  const answered = await page.evaluate(() => window.game.sim.rival.answered);
  if (answered !== 1) throw new Error('the answer was not given');
  await page.keyboard.press('g');
  await page.waitForTimeout(300);
  const txt = await page.locator('#tab-goals').innerText().catch(() => '');
  if (!/acts answered/i.test(txt)) throw new Error('no rival panel in Goals');
  await page.keyboard.press('4');
});
await step('world code', async () => {
  const code = await page.evaluate(() => import('./src/sim/share.js').then((m) => m.worldCodeOf(window.game.sim)));
  const before = await page.evaluate(() => [window.game.sim.colonyName, window.game.sim.options.scenarioDef?.name, window.game.sim.options.mods.length]);
  await page.goto('about:blank');
  await page.goto(url + '#w=' + code);
  await page.click('#opt-from-code');
  const after = await page.evaluate(() => [window.game.sim.colonyName, window.game.sim.options.scenarioDef?.name, window.game.sim.options.mods.length]);
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`the code began a different world: ${before} vs ${after}`);
  if (before[2] !== 2 || before[1] !== 'Smoke Town') throw new Error('the smoke world was not modded as expected');
  await page.keyboard.press('4');
  await page.waitForTimeout(1500);
});
await step('walls', async () => {
  // the settlers resolve to wall the village; the ring is drawn and shown in the World tab
  await page.evaluate(async () => {
    const sim = window.game.sim;
    const { wantWalls } = await import('./src/sim/walls.js');
    wantWalls(sim, 'the smoke test');
    const { world } = sim;
    sim.defence.ring.forEach((i, k) => {
      if (k % 3 || world.buildingAt[i] >= 0) return;
      world.placeBuilding(sim.defence.gates.includes(i) ? 'gate' : k % 2 ? 'stonewall' : 'palisade', world.tx(i), world.ty(i), true).hp = 30 + (k % 70);
    });
    world.syncWalls();
    Object.assign(window.game.renderer.cam, { x: world.center.x * 16, y: world.center.y * 16, zoom: 2 });
  });
  await page.keyboard.press('o');
  await page.waitForTimeout(400);
  const txt = await page.locator('#tab-world').innerText();
  if (!/ring wall/i.test(txt)) throw new Error('no ring wall in the World tab');
  await page.waitForTimeout(600);
});
await step('roads', async () => {
  // feet wear paths, some paved; the World tab counts them
  await page.evaluate(async () => {
    const sim = window.game.sim;
    const { dailyRoads } = await import('./src/sim/roads.js');
    const { world } = sim;
    sim.tick = Math.max(sim.tick, 14 * 1440);
    for (let dx = -12; dx <= 12; dx++) world.foot[world.idx(world.center.x + dx, world.center.y + 2)] = 50;
    dailyRoads(sim);
    for (let dx = -3; dx <= 3; dx++) {
      const i = world.idx(world.center.x + dx, world.center.y + 2);
      if (world.path[i]) world.path[i] = 2, world.dirty.add(i);
    }
  });
  await page.keyboard.press('o');
  await page.waitForTimeout(400);
  const txt = await page.locator('#tab-world').innerText();
  if (!/worn paths/i.test(txt)) throw new Error('no Roads lines in the World tab');
  await page.waitForTimeout(600);
});
await step('crafts', async () => {
  // a settler stumbles on a craft; the Colony tab names who found it
  await page.evaluate(async () => {
    const sim = window.game.sim;
    const { discover } = await import('./src/sim/crafts.js');
    const p = sim.world.colonists()[0];
    p.handled = { stone: 80, berries: 40 };
    discover(sim, 'pottery', p);
  });
  await page.keyboard.press('c');
  await page.waitForTimeout(400);
  const txt = await page.locator('#tab-colony').innerText();
  if (!/crafts found/i.test(txt) || !/pottery/i.test(txt)) throw new Error('no Crafts section in the Colony tab');
});
await step('weather fronts', async () => {
  // a storm drifts over the colony and a rain front lies to the west
  await page.evaluate(() => {
    const sim = window.game.sim;
    const c = sim.world.center;
    sim.tick = Math.max(sim.tick, 14 * 1440);
    sim.env.forced = false;
    sim.fronts.list = [
      { id: 901, type: 'storm', x: c.x + 4, y: c.y, r: 14, vx: 1.5, vy: 0, strength: 1, born: sim.tick },
      { id: 902, type: 'rain', x: c.x - 34, y: c.y + 6, r: 12, vx: 2, vy: 0, strength: 0.9, born: sim.tick },
    ];
  });
  await page.waitForTimeout(1200);
  const w = await page.locator('#weather').innerText();
  if (!w) throw new Error('no weather readout');
});
await step('travellers and the map editor', async () => {
  // a band of travellers camps nearby, and the Colony tab offers them a dream
  await page.evaluate(async () => {
    const sim = window.game.sim;
    const { spawnBand } = await import('./src/sim/nomads.js');
    sim.tick = Math.max(sim.tick, 41 * 1440);
    window.smokeBand = !!spawnBand(sim);
  });
  await page.keyboard.press('c');
  await page.waitForTimeout(400);
  if (await page.evaluate(() => window.smokeBand)) {
    const txt = await page.locator('#tab-colony').innerText();
    if (!/travellers/i.test(txt)) throw new Error('no Travellers section for a camped band');
    await page.click('[data-action="invite-band"]');
  }
  // draw a map: begin from a seed, paint, set the landing site, save it
  await page.click('#menu-btn');
  await page.click('[data-action="menu-tab"][data-tab="maps"]');
  await page.click('#map-new');
  await page.click('[data-map-brush="b"]');
  const box = await page.locator('#map-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.32, { steps: 5 });
  await page.mouse.up();
  await page.click('#map-save');
  await page.waitForTimeout(200);
  const errs = await page.locator('#map-errors').count() ? await page.locator('#map-errors').innerText() : '';
  if (errs.trim()) throw new Error(`the map would not save: ${errs}`);
  if (!(await page.locator('[data-map-play]').count())) throw new Error('the saved map is not listed');
  await page.click('[data-map-play]');
  const picked = await page.locator('#opt-map').inputValue();
  if (!picked) throw new Error('the map was not chosen for the new world');
  await page.click('#opt-go');
  await page.waitForTimeout(500);
  const hasMap = await page.evaluate(() => !!window.game.sim.options.map);
  if (!hasMap) throw new Error('the new world was not drawn from the map');
  await page.keyboard.press('4');
});
const state = await page.evaluate(() => ({
  day: window.game.sim.day,
  pop: window.game.sim.world.colonists().filter((p) => !p.dead).length,
  tutorial: document.querySelector('.tutorial-card .t-title')?.textContent ?? null,
}));
if (shot) await page.screenshot({ path: shot });
await browser.close();
server.close();
console.log(JSON.stringify({ ...state, errors }, null, 1));
process.exit(errors.length ? 1 : 0);
