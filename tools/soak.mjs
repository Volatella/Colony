// Balance soak test: runs several seeds unattended and reports how each colony fared.
// Usage: node tools/soak.mjs [days=40] [storyteller=fate] [seeds=1,2,3,4] [biome=temperate]
import { Simulation } from '../src/sim/simulation.js';

const days = +(process.argv[2] ?? 40);
const storyteller = process.argv[3] ?? 'fate';
const seeds = (process.argv[4] ?? '1,2,3,4').split(',').map(Number);
const biome = process.argv[5] ?? 'temperate';

for (const seed of seeds) {
  const t0 = Date.now();
  const sim = new Simulation({ seed, storyteller, biome });
  for (let k = 0; k < 1440 * days; k++) sim.step();
  const causes = {};
  for (const e of sim.chronicle) {
    const m = e.text.match(/has died \((.*)\)/);
    if (m) causes[m[1]] = (causes[m[1]] ?? 0) + 1;
  }
  const alive = sim.world.colonists().filter((p) => !p.dead);
  const mood = alive.length ? Math.round(alive.reduce((s, p) => s + p.mood, 0) / alive.length) : 0;
  const built = [...sim.world.buildings.values()].filter((b) => b.built && b.type !== 'grave').length;
  console.log(
    `${biome} seed ${seed}: pop ${alive.length} (peak ${sim.stats.peakPop}), births ${sim.stats.births}, mood ${mood}, ` +
      `food ${Math.round(sim.world.foodStock())}, buildings ${built}, deaths ${JSON.stringify(causes)} [${Date.now() - t0} ms]`,
  );
}
