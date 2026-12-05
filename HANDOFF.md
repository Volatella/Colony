# Providence — development handoff

This file is the single source of truth for continuing development across sessions.
**At the end of every phase, update the "Status" table and the "Next phase" section.**

## How work proceeds

1. Branch from the latest `main` on a fresh branch per phase, named
   `claude/phase<N>-<topic>-<timestamp>` (force-pushing a reused branch is refused).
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
| `src/sim/society.js` | Backstories, leader elections, Commandments, worship and feasts, the Adversary cult, mercy. |
| `src/sim/save.js` | JSON save/load (typed arrays as base64; jobs are dropped and re-chosen). |
| `src/sim/powers.js` | The Director's powers, `usePower`, faith/fear reactions (`witness`). |
| `src/sim/storyteller.js` | Autonomous event director (modes off / muse / fate / ruin). |
| `src/sim/simulation.js` | `Simulation`: tick loop, movement, needs, health, mood, raids, caravans, spawning, disasters. |
| `src/ui/renderer.js` | Canvas renderer (cached terrain layer, sprites, lighting, weather, effects). |
| `src/ui/ui.js` | DOM panels: powers, commandments, inspector, colony overview, chronicle, menu, event cards. |
| `src/ui/minimap.js`, `src/ui/storage.js` | Minimap; localStorage save slots and settings. |
| `tools/soak.mjs` | Balance soak: `node tools/soak.mjs [days] [storyteller] [seeds]`. |
| `src/main.js` | Game loop, camera, input. |

Time: 1 tick = 1 game minute; 24 h days; 10-day seasons; 40-day years. Speeds run 20/60/180/480 ticks per second.

Conventions: jobs reserve targets with `world.reserve(key, pawnId)`; reservations are released
in `sim.endJob`. A job that fails sets `p.waitUntil` so failing searches don't repeat every tick.
Visual-only events go in `sim.effects`; narrative goes through `sim.log(text, kind, pawnId)`.

## Status

| Phase | Theme | Status |
| --- | --- | --- |
| 1 | Foundation: world, settlers, jobs, colony planner, weather, fire, social, faith, 30 powers, storyteller, renderer, UI | ✅ Done |
| 2 | Persistence & presentation polish: saves, autosave, minimap, event cards, settler bar, balance | ✅ Done |
| 3 | Faith & society: worship, feasts, leaders, Commandments, cult, mercy, backstories | ✅ Done |
| 4 | Conflict & factions | ⏳ Next |
| 5 | Economy & technology | Planned |
| 6 | World, biomes & catastrophes | Planned |
| 7 | Director progression & goals | Planned |
| 8 | Sound, art & onboarding | Planned |

### Phase 3 summary (`src/sim/society.js`)

- **Backstories**: every adult has a childhood and adulthood story that adjusts skills and faith.
- **Leader**: elected at founding and each season from social skill, opinion and faith;
  challenged when average mood falls below 30. Leaders get a crown and mood bonus.
- **Gatherings**: worship at a shrine every ~3.5 days (2 under Devotion) adds a Favor surge of
  3 per worshipper; a seasonal feast at the campfire when meals allow. `sim.society.gathering`.
- **Commandments** (20 Favor, one at a time): Honour the Dead, Abstain from Flesh, Day of Rest
  (every 7th day), Show Mercy (downed raiders are rescued and may repent and join), Pray Each Day,
  Live in Peace. Kept days → faith + thought; broken → guilt (`breakCommandment`).
- **The Adversary cult**: forms when a settler's fear > 55 and faith < 30; recruits the
  frightened, drains 0.15 Favor/hour per cultist, desecrates shrines; members leave if faith > 50.
- Planner: wood/stone targets are capped at a share of storage so materials never crowd food out.

### Known issues / balance notes

- A large raid (7 raiders) around day 25–30 can down the whole colony; downed settlers with no
  one standing then starve. Phase 4 should give raiders reasons to withdraw and let downed
  settlers crawl to food or slowly recover.
- Winter hypothermia still claims settlers in poorer colonies (seeds 6 and 10 in a 40-day soak).

## Next phase: 4 — Conflict & factions

- **Neighbouring settlements** (2–4 per world, off-map) with names, attitude (−100..100),
  and memories of how the colony treated them. Relations drift with trade, gifts, raids.
- **Diplomacy events**: envoys, demands for tribute, alliance offers, requests for aid;
  allied war bands arrive to help in raids. Show factions in a new "World" panel.
- **Ranged combat**: bows crafted at the workshop, archers keep distance; raiders with bows.
- **Defences** chosen by the planner after the first raid: palisade walls, a gate, a watchtower.
- **Prisoners**: downed raiders can be captured (separate from Mercy), held, recruited or
  released (relations +). Raiders kidnap downed settlers instead of only killing.
- **Raid morale**: raiders withdraw when their leader falls or half are down; sieges that
  camp at the map edge for big raids.
- Director powers: *Sow War* (make two factions hostile), *Peace Treaty*, *Turn Coat*.
- Tests for faction relations, prisoner recruitment and raid morale; run the soak.

## Later phases (outline)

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
