# Providence — development handoff

This file is the single source of truth for continuing development across sessions.
**At the end of every phase, update the "Status" table and the "Next phase" section.**

## How work proceeds

1. Branch from the latest `main` (the development branch is `claude/stoic-goodall-vawmmb`;
   restart it from `main` after each merge).
2. Build the next phase below. Keep the simulation headless (no DOM in `src/sim/`).
3. `npm test` must pass. Add tests for new systems. Check the game in a browser
   (Playwright + `python3 -m http.server`) for console errors.
4. Open a PR, then merge it (the owner asked for every PR to be merged automatically):
   `gh api -X PUT repos/Volatella/Colony/pulls/<n>/merge -f merge_method=squash`.
5. Update this file.

## Architecture

| Path | Role |
| --- | --- |
| `src/sim/defs.js` | Static data: time constants, terrain, items, buildings, traits, species. |
| `src/sim/rng.js` | Seeded RNG and value noise. All randomness goes through `sim.rng` (determinism is tested). |
| `src/sim/world.js` | Tile grid (typed arrays), buildings, ground items, inventory, reservations, world generation. |
| `src/sim/path.js` | A* to a tile, Dijkstra to the nearest tile matching a predicate. |
| `src/sim/pawn.js` | Creature creation, thoughts table, damage/death, skills. |
| `src/sim/jobs.js` | Job = list of toils (`goto`, `gotoPawn`, `work`, `act`, `attack`, `deliver`). All job builders. |
| `src/sim/ai.js` | Job choice for colonists (needs → threats → weighted work givers), animals, raiders, visitors; mental breaks. |
| `src/sim/planner.js` | The colony's own mind: demand flags (`sim.colony`) and what to build/farm next. |
| `src/sim/environment.js` | Weather, conditions, temperature, crop/plant growth, fire, spoilage. |
| `src/sim/social.js` | Conversations, romance, marriage, pregnancy, children, ageing. |
| `src/sim/powers.js` | The Director's powers, `usePower`, faith/fear reactions (`witness`). |
| `src/sim/storyteller.js` | Autonomous event director (modes off / muse / fate / ruin). |
| `src/sim/simulation.js` | `Simulation`: tick loop, movement, needs, health, mood, raids, caravans, spawning, disasters. |
| `src/ui/renderer.js` | Canvas renderer (cached terrain layer, sprites, lighting, weather, effects). |
| `src/ui/ui.js` | DOM panels: powers, inspector, colony overview, chronicle, start dialog. |
| `src/main.js` | Game loop, camera, input. |

Time: 1 tick = 1 game minute; 24 h days; 10-day seasons; 40-day years. Speeds run 20/60/180/480 ticks per second.

Conventions: jobs reserve targets with `world.reserve(key, pawnId)`; reservations are released
in `sim.endJob`. A job that fails sets `p.waitUntil` so failing searches don't repeat every tick.
Visual-only events go in `sim.effects`; narrative goes through `sim.log(text, kind, pawnId)`.

## Status

| Phase | Theme | Status |
| --- | --- | --- |
| 1 | Foundation: world, settlers, jobs, colony planner, weather, fire, social, faith, 30 powers, storyteller, renderer, UI | ✅ Done |
| 2 | Persistence & presentation polish | ⏳ Next |
| 3 | Faith & society depth | Planned |
| 4 | Conflict & factions | Planned |
| 5 | Economy & technology | Planned |
| 6 | World, biomes & catastrophes | Planned |
| 7 | Director progression & goals | Planned |
| 8 | Sound, art & onboarding | Planned |

## Next phase: 2 — Persistence & presentation polish

- Save / load to `localStorage` (several slots + autosave every in-game day). Jobs contain
  closures, so serialise pawns without `job`/`path` and let them re-choose on load; convert
  typed arrays, `Map`s and `Set`s explicitly. Round-trip test in `tests/`.
- Minimap (click to jump), overlay toggles (temperature, fertility, faith of settlers as halos).
- Clickable chronicle/toast entries that jump to the pawn involved (`entry.ref`).
- Settler portrait bar along the top of the map with mood dots and alerts (downed, breaking, sick).
- Grammar helper for "a/an" in log lines (e.g. "a infirmary").
- Event pop-ups for major moments (first death, raid, wedding, birth) that pause on request.
- Balance pass from long soak runs (`node` script that runs 3 seeds × 2 years and prints
  population, food and causes of death) — tune food yields, raid scaling and wolves.

## Later phases (outline)

3. **Faith & society** — weekly worship gatherings at shrines, feasts and festivals, colony
   leader elections, heretics and a fear-cult of "the Adversary" that sabotages, Director
   *Commandments* the settlers try to keep (obeyed → faith, broken → guilt), backstories.
4. **Conflict & factions** — neighbouring settlements with relations, diplomacy, ranged
   combat (bows), autonomous palisades/gates/watchtowers, prisoners and recruitment, kidnapping, sieges.
5. **Economy & technology** — research eras (stone → bronze → iron), wells, mills, bakeries,
   smithies, taverns, clothing for winter, taming and herding, fishing, more crops.
6. **World & catastrophes** — biome choice, floods, tornadoes, volcano, plague rats, ruins and
   artifacts, mythic beasts, a fuller ecology.
7. **Director progression** — divine domains unlocked by faith milestones, temples tiers,
   scenarios and goals (Ascension, Ruin), achievements.
8. **Sound, art & onboarding** — procedural WebAudio ambience and stingers, richer sprites,
   tutorial.
