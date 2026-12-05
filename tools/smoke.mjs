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
