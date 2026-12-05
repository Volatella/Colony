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
| `src/sim/catastrophes.js` | Floods, tornadoes, ash winter (eruption), plague rats, locust swarms; `sim.disasters` state and ticking; `biomeOf`. |
| `src/sim/wilds.js` | Ruins and their exploration, artifacts (relics), legendary beasts, ecology (breeding, migration, wolves following deer). |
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
| 6 | World, biomes & catastrophes: four biomes, floods, tornadoes, ash winter, rats, locusts, ruins, relics, legendary beasts, ecology | ✅ Done |
| 7 | Director progression & goals | ⏳ Next |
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

### Phase 6 summary (`src/sim/catastrophes.js`, `src/sim/wilds.js`)

- **Biomes** (`BIOMES` in `defs.js`, `sim.options.biome`, chosen on the New world screen):
  Temperate (the neutral baseline), Boreal tundra, Arid steppe and Fen & marsh. Each sets
  per-season temperature offsets, rain frequency, world-generation shifts (elevation, moisture,
  tree density), fish yield, animal capacity, starting supplies, and how likely each catastrophe
  is. The renderer tints grass and soil per biome.
- **Catastrophes** (storyteller incidents and Director powers):
  - *Flood*: spreads by BFS from the shoreline 2–4 tiles inland (capped at about 650 tiles).
    It drowns crops, washes away ground items and soaks stores. `world.flooded` (tile → recede
    tick) slows walkers and blocks sowing. Receding water leaves silt (grass → rich soil).
  - *Tornado*: a wandering funnel (`sim.disasters.tornadoes`) that batters buildings, uproots
    trees into scattered wood, flings items and hurts pawns. Settlers flee it.
  - *Ash winter*: an eruption adds the `ashfall` condition (−9 °C, crops at 40% growth, a grey
    sky and a mood penalty) for 2.5–4.5 days.
  - *Plague rats*: a swarm of `rat` animals (`pest`) heads for the stores and eats food. They
    sometimes spread fever. Settlers treat them as hostile and fight them. They leave after about two days.
  - *Locusts*: a swarm cloud drifts to the nearest field and eats crops. Heavy rain scatters it.
- **Ruins and relics**: 2–4 ruins per world (2×2, from a separate RNG stream so terrain is
  unchanged), plus any the Director raises with *Unearth Ruin*. When the colony is fed and safe,
  a settler explores one (`jobExplore`, WORK priority 9). The outcome is a relic (50%), treasure
  (iron, tools, stone or research), or an awakened guardian beast. Relics (`ARTIFACTS`,
  `sim.artifacts`):
  - Sun Idol: faith, plus 3 Favor a day.
  - Star Chart: research ×1.25.
  - Ember Stone: shelters +6 warmth.
  - Earth Mother: crops ×1.2.
  - War Horn: colony damage ×1.3.
  - Healer's Bowl: tending quality +0.15.
- **Legendary beasts**: the Great Bear and the Ash Wyrm (`mythic` species, 400–560 hp; the
  wyrm sets fires). They arrive enraged, sometimes prowl again on later days, and leave after
  5–8 days. Killing one gives every settler a large "We slew a legend" mood bonus and drops a
  pile of hides. Normal hunting ignores them.
- **Ecology** (`dailyEcology`): deer and boar breed in spring and summer up to a
  biome-dependent capacity. Herds that have been hunted out recover only through slow
  migration. Wolves breed only while deer are plentiful, and drift after the herds. Some deer
  migrate away before winter (except in the tundra), and a herd returns each spring.
- **Powers** (47 now): Flood and Unearth Ruin (Nature); Tornado, Eruption, Plague Rats, Locust
  Swarm and Summon Beast (Wrath).
- **UI**: a land picker on the New world screen. The World tab has a "The land" section
  (biome, wildlife, legends, ruins, active catastrophes) and the Colony tab has a Relics list.
  The tile inspector shows flood water and ruins. Catastrophes get event cards. The renderer
  draws flood water, ruins, tornado funnels, locust clouds, falling ash, rats and large beasts.
- `tools/soak.mjs` takes a fifth argument: the biome.
- **Performance fixes**:
  - Wolves no longer retry unreachable meat every tick; they back off for 3000 ticks.
  - Animal attack paths are capped at 2000 nodes.
  - Unreachable ruins are skipped for two days.
  - Distant animal homes are approached in hops of about 10 tiles.
- **Balance** (seeds 11–30, 40 days, Balanced Fate): average population is 8.05 for temperate
  (main was 7.95), 8.35 for arid, 8.6 for marsh and 6.5–7.25 for tundra. Seed noise is about
  ±1 between runs. Exploring ruins was the biggest risk, through guardian beasts. Guardians now
  wake only from day 15 with 6+ settlers. Settlers only face a legend with 3 allies or a bow.

### Known issues / balance notes

- Cold snaps are mostly solved by hearths and parkas. A colony that loses its hunters before
  Tailoring can still freeze.
- Raids still cause most deaths through blood loss: there are no bandages before Medicine.
- Tundra colonies mostly starve rather than freeze. Fishing and hunting carry them, so an early
  Fishing focus helps.
- Results swing a lot from seed to seed: a single raid can decide a colony. Compare balance
  changes with 20 seeds and treat differences under 1.0 as noise.
- A wolf pack in the first ten days can still wipe out a young colony (seed 10).
- Early famine in some seeds (seed 2), before the first harvest.

## Next phase: 7 — Director progression & goals

- **Divine domains**: the Director starts with a core set of powers. Domains (Grace, Nature,
  Wrath, Fate) level up through use and through colony milestones. Each level unlocks stronger
  powers (e.g. Resurrection, Warband, Eruption and Summon Beast start locked). Store the levels
  in `sim.director.domains`. Show locked powers greyed out with their unlock condition in the
  powers panel.
- **Faith milestones**: when average faith passes 40/60/80, raise max Favor and passive
  income, give a one-off "revelation" event, and let the colony build higher temple tiers.
- **Temple tiers**: Shrine → Temple (bronze era, more worshippers, more Favor per gathering) →
  Great Temple (iron era, a wonder that takes a long time to build). The planner should build
  them as faith grows.
- **Scenarios and goals**, chosen on the New world screen, with a goal tracker on a new Goals
  tab and victory or defeat cards:
  - *Shepherd*: reach 20 settlers and the Iron Age.
  - *Ascension*: complete the Great Temple with average faith ≥ 80.
  - *Ruin*: bring the colony to extinction within 2 years using indirect powers only.
  - *Exodus*: survive 3 tundra winters.
  - *Sandbox*: no goal (the default).
- **Achievements**: saved in localStorage by the UI (the sim only emits `sim.log` kinds or
  stats). Examples: slay a legend, find all six relics, survive an ash winter, a wedding in a
  tornado year, 100 settlers born.
- **Balance**: early raids and blood loss are still the biggest killer. Consider bandages
  (herbs stop bleeding faster) or first aid as a stone-age tech.
- **Tests**: domain unlocks, faith milestones, temple tiers, each scenario's win/lose
  detection, and save round-trip of director progression.

## Later phases (outline)

5. **Economy & technology** — done (taming/herding, flax and a market stall are still open).
6. **World & catastrophes** — done.
7. **Director progression** — divine domains unlocked by faith milestones, temples tiers,
   scenarios and goals (Ascension, Ruin), achievements.
8. **Sound, art & onboarding** — procedural WebAudio ambience and stingers, richer sprites,
   tutorial.
