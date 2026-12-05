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
| `src/sim/factions.js` | Neighbouring settlements and gangs: attitude, diplomacy (gifts, tribute, alliances, ransom), allies, prisoners, kidnapping. |
| `src/sim/tech.js` | Research eras (stone → bronze → iron), 12 technologies, colony choice of study, Director focus. |
| `src/sim/combat.js` | Melee and ranged attacks (bows, thrown spears), barricade cover, watchtower volleys. |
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
| 4 | Conflict & factions: neighbours, diplomacy, bows, defences, prisoners, kidnapping, raid morale | ✅ Done |
| 5 | Economy & technology: research eras, tech tree, bakery, well, smithy, tavern, fishing, parkas, hearths | ✅ Done |
| 6 | World, biomes & catastrophes | ⏳ Next |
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

### Phase 4 summary (`src/sim/factions.js`, `src/sim/combat.js`)

- **Neighbours**: two settlements and one raider gang per world (separate RNG stream, so world
  generation is unchanged). Attitude −100..100 drifts back toward each faction's nature;
  stances are hostile (≤ −40), neutral, friendly (≥ 30) and allied. Gangs never rise above −10.
- **Diplomacy** (`dailyFactions`): friendly envoys bring gifts; allies ask for aid; alliances
  form at attitude ≥ 70; hostile factions demand tribute. Whether the colony pays depends on its
  leader and `colonyStrength`. A refusal schedules a raid. Demands share the storyteller's
  major-threat cooldown. Captives can be ransomed.
- **Raids** belong to a faction (`raid.factionId`). Raids of three or more have a warlord; if
  the warlord falls, the rest retreat. Allies may answer a raid (`onRaidStart` → `pendingAllies`).
  Killing a settlement's raiders sours relations; trading improves them.
- **Combat**: bows (crafted for 8 wood after the first raid; settlers with combat ≥ 3 equip them)
  shoot at range 6. Raiders carry bows from day 10. Barricades give cover. A manned watchtower
  shoots at raiders, and its lookouts give a 90-minute warning.
- **Defences**: after the first raid the planner builds a watchtower and lines of barricades
  facing the direction of the last attack.
- **Prisoners**: once every raid is retreating or over, downed raiders are carried to bed and
  held (`faction: 'prisoner'`). Wardens (social work) wear down resistance until the prisoner
  joins. The leader releases prisoners if food runs short or they hold out more than 8 days
  (attitude +12). Unguarded prisoners may escape. Under Mercy, healed prisoners may repent at once.
- **Kidnapping**: retreating raiders may drag a downed settler off the map. The settler is kept
  in `faction.captives` and may be ransomed. Settlers chase kidnappers as threats.
- **Powers**: Peace Treaty and Call to Arms (Grace), Sow Enmity (Wrath), Turn Coat (Fate).
- **UI**: a World tab (neighbours, attitude bars, prisoners, allies, dealings, defences),
  inspector entries for prisoners and allies, renderer sprites for bows, arrows, towers and
  barricades.
- **Bug fixes**:
  - A* now keeps a closed set and scales its heuristic in snow. Long paths used to fail in deep
    snow, stranding settlers away from food and fire, and this caused most winter deaths.
  - Rescue and kidnapping now stop next to their target (`range: 1`). Before, rescue used
    `range: 0`, which never resolved, so downed settlers were almost never carried to bed.

### Phase 5 summary (`src/sim/tech.js`)

- **Research**: a Study (`bench`) is built once the colony has 4+ settlers and a kitchen.
  Settlers research there (`jobResearch`, rate from social + crafting, ×1.5 when inspired).
  `sim.tech = {known, current, progress, focus, era, points}`. Three eras, four techs each;
  entering the next era needs 3 techs of the previous one (`ERA_GATE`).
  The colony picks its own study by need (`colonyChoice`: cold → hearth/tailoring, hunger →
  food techs, wounds → medicine, raids → metal). The Director can focus a tech from the Tech
  tab (`setFocus`), which halves progress on any abandoned project.
- **Technologies**: Hearths (+12 warmth in shelters, 2 wood per shelter per cold day),
  Tailoring (hides → parkas, +14 warmth), Fishing (`jobFish` from shore), Hardy Crops (cabbage
  grows from −4 °C, survives frost to −12), Milling & Baking (bakery: 3 grain → 2 bread, which
  keeps), Wells (drought growth 0.75 instead of 0.3; firefighting ×2 nearby), Brewing (tavern
  recreation that builds opinion), Bronze (smithy crafts twice as fast), Iron (tools ×1.45,
  spears ×1.9), Herbal Medicine (+0.2 tend quality), Masonry (stone houses: 3 beds, fireproof),
  Crop Rotation (harvests ×1.33).
- **Items**: hides (from hunted deer, boar, wolves), parkas (`gear.coat`), fish, cabbage, bread.
  Caravans bring parkas, and wish for them in autumn and winter.
- **Planner**: builds the Study, bakery, wells, smithy, tavern and stone houses as techs arrive.
  Adds free stockpiles when storage runs low (up to 4). This fixes a deadlock where full storage
  blocked stone mining (seed 17). Parkas are crafted first in autumn and winter, and cold
  settlers equip them.
- **Powers** (40 now): Revelation (Fate, 30 — a burst of research) and Dark Age (Wrath, 50 —
  the colony forgets its latest discovery).
- **UI**: a Tech tab (eras, known and studying, click to guide). The renderer draws wells and
  parka collars, and the inspector shows a Parka badge.
- **Balance**: the 20-seed 40-day average population rose from 7.65 to 7.95 (seeds 1–10: about
  6.4 → 8.2), and hypothermia deaths are almost gone. Strong colonies reach the Iron Age in
  about 80 days.

### Known issues / balance notes

- Cold snaps are mostly solved by hearths and parkas. A colony that loses its hunters before
  Tailoring can still freeze.
- Raids still cause most deaths through blood loss: there are no bandages before Medicine.
- A wolf pack in the first ten days can still wipe out a young colony (seed 10).
- Early famine in some seeds (seed 2), before the first harvest.

## Next phase: 6 — World, biomes & catastrophes

- **Biome choice** at new game: Temperate (current), Tundra (long winters, few trees, more
  fish), Arid (drought-prone, hot summers, cacti and oases), Marsh (lots of water, disease,
  peat). Put biome parameters in `defs.js` (`BIOMES`) and feed them to `world.generate` and
  `environment.js` (temperature curve, rainfall, plant density, animal mix). Default Temperate
  so existing tests and seeds keep their output. Save the biome.
- **Catastrophes** (storyteller events and Director powers):
  - Flood: rivers overflow onto low tiles and wash away items and crops for a day or two.
  - Tornado: a moving cell that damages buildings and throws items.
  - Volcano: a distant eruption brings ash winter (a cold, dim sky for days); rare lava near
    mountains.
  - Plague rats: a swarm that eats stored food and spreads disease. Settlers hunt them.
  - Locusts: they strip fields.
- **Ruins and artifacts**: ruins spawn at world generation. Exploring them yields an artifact
  (e.g. Sun Idol +faith, Iron Cache +iron, Old Scroll +research) or sometimes a mythic beast.
  Artifacts are kept in stores and shown in the Colony tab.
- **Mythic beasts**: a rare roaming giant (bear or wyrm) that the storyteller can send. Killing
  one gives a trophy (a mood bonus) and huge hides. Director power: Summon Beast (Wrath).
- **Ecology**: animal populations breed and migrate by season. Overhunting depletes them, and
  wolves follow deer.
- **Tests**: biome generation and determinism, each catastrophe's effect, ruins and artifacts,
  and save round-trip. Run the soak per biome (`tools/soak.mjs` should take a biome argument).

## Later phases (outline)

5. **Economy & technology** — done (taming/herding, flax and a market stall are still open).
6. **World & catastrophes** — biome choice, floods, tornadoes, volcano, plague rats, ruins and
   artifacts, mythic beasts, a fuller ecology.
7. **Director progression** — divine domains unlocked by faith milestones, temples tiers,
   scenarios and goals (Ascension, Ruin), achievements.
8. **Sound, art & onboarding** — procedural WebAudio ambience and stingers, richer sprites,
   tutorial.
