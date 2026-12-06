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

## Design principle: organic, emergent development

The owner's standing priority: **the world should develop naturally and surprise the player.**
New features should grow out of the systems that already exist, not out of scripts or
timers. A good feature is one the player didn't see coming, but can explain afterwards from what
happened before.

- Prefer **conditions** over **schedules**. A feature should start because of what the colony
  lived through (raids, hunger, faith, a feud, a feast), not because day N arrived. Date gates
  are only for keeping the early game stable (and determinism with main).
- Let **settlers decide**. The planner, the council, the leader and individual traits should
  choose, so two colonies end up different. The Director nudges; it does not order.
- **Feed systems into each other.** Each new system should read the state of at least one
  existing system and leave state another one can read (myths, opinions, attitudes, terrain,
  deeds).
- **Leave traces** that show history: ashes that enrich soil, scars, deeds, tales, ruins,
  feuds.
- Keep surprises **legible**. When something unexpected happens, the chronicle line should say
  why, so the player can trace the cause.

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
| `src/sim/husbandry.js` | Livestock and guard dogs (`tame`, `addLivestock`, `LIVESTOCK`, pens), jobs `jobTame`/`jobProduce`/`jobWeave`/`jobIrrigate`, tame-animal AI (`tameAnimalJob`), `dailyHusbandry` (milk, eggs, breeding, fodder, famine slaughter), `husbandryNeeds` colony flags. |
| `src/sim/market.js` | Prices (`VALUE`, `ANIMAL_PRICE`), what the colony keeps and wants (`reserveOf`, `wishesOf`), `sellSurplus`, `marketDay` every 4 days at a Market Stall. `Simulation.trade` (caravans) uses the same tables. |
| `src/sim/legacy.js` | Everyone who ever lived (`sim.legacy.people`, `register`, `personOf`, `childrenOf`), deeds and renown (`addDeed`, chronicle matching in `onChronicle`), houses (`houses`, `greatHouse`, `inheritName`, `generations`), heirlooms (`onDeath`, `heirloomBonus`), the yearly history book (`summarizeYear`, `historyText`), the exodus to a daughter village (`startExodus`, `maybeExodus`), `dailyLegacy`. |
| `src/sim/seas.js` | Docks and boats (`sim.seas.boats`, `jobBuildBoat`, `jobSeaFish`, `jobRowHome`, `berthOf`, `quayOf`, `findDockSite`, `hasCoast`), fish stocks (`world.fish`, `initFish`, daily regrowth), squalls (`startSquall`, `capsize`), voyages (`voyageBoat`, `sendVoyage`), barges (`bargeLanding`), beach landings (`findBeach`), the Leviathan (`spawnLeviathan`, `seaBeastJob`), `tickSeas`/`dailySeas`. |
| `src/sim/wonders.js` | Late-game wonders (`WONDERS`: library, granary, grandhall, beacon): `lateGame` (day ≥ 40), `wondersUnlocked`, `nextWonder` (the colony's choice or the Director's), `canBegin`, `inspireWonder`, `onWonderBuilt`, `wonderEffects` (research, spoilage, sea risk), `dailyWonders` (the granary's famine reserve). |
| `src/sim/council.js` | The council of houses (`sim.council`): seating elders of houses with 2+ living members, a proposal each season (`draft`, `describe`), votes by `leaning`, `swayCouncil`, `enact`, feuds (`feudBetween`, `feudMood`, ended by marriage), `dailyCouncil`. |
| `src/sim/lore.js` | `sim.lore`: the festival calendar (`FESTIVALS`, `festivalToday`, `upcoming`), holy days on miracle anniversaries (`holyDayToday`), myths (`recordPower`, `recordSlaying`, tale-telling, `directorView`), temple dedication (`dedicateTemple`), `loreMood`, the epilogue (`epilogue`, `writeEpilogue`), `hourlyLore`/`dailyLore`. |
| `src/sim/mods.js` | Mods: `validateMod` (schema with readable, path-prefixed errors), `applyMods` (reset to pristine tables, then lay each mod over them), `resetDefs`, `validateScenario`/`registerScenario`/`normalizeScenario` for custom scenarios, `GOAL_KINDS`, `hashOf`/`modSignature`/`sameMods`. What mods add that the colony acts on by itself is listed in `MODDED` (in `defs.js`). |
| `src/sim/rival.js` | The rival god (`sim.rival`): `arrive`, tempers and acts (`rivalAct`, `sim.rivalActing` redirects `witness`), `answerRival`/`answerCost`, `strikeShrine`, `banShrine`, followers and the Dark Shrine, departure, faction faith, `hourlyRival`/`dailyRival`, `rivalMood`. |
| `src/sim/nomads.js` | Nomad bands (`sim.nomads`): `spawnBand`, camp-finding, `chooseNomadJob`, trade, `welcome` and joining (`dailyNomads`, `hourlyNomads`), `inviteBand`, `nomadWitness`, `councilOnBand`, ash-enriched ground. |
| `src/sim/maps.js` | Hand-drawn maps: run-length cell format (`packCells`/`unpackCells`), `BRUSHES`, `mapFromWorld`, `validateMap`, `applyMap` (used by `generateWorld`). |
| `src/sim/walls.js` | Walls (`sim.defence`): `wallReason`/`wantWalls` (need felt), `planRing` (ring around the buildings, gates on the most-walked tiles), `planWalls` (planner hook: gates first, a few stakes at a time, stone upgrades), `batter` (breaches), `siegeJob` (raiders with no way in), `raidEnded` (a wall that held), `wallMood`. `world.wall`/`world.blocks(i, mover)` stop raiders and wild animals; `findPath` takes `mover`. |
| `src/sim/roads.js` | Worn paths and roads (`sim.roads`, `world.wear`/`world.path`): `dailyRoads` (wear, paths forming and growing back, paving candidates, kin caravans), `jobPave`, `kinArrive`. |
| `src/sim/crafts.js` | Crafts found by practised hands (`sim.crafts`): `tally` (from deliveries and tending), `CRAFTS`, `dailyCrafts`, `discover`, effects (`spoilFactor`, `clothesBonus`, `tendBonus`, `sellTrinkets`). |
| `src/sim/fronts.js` | Weather fronts (`sim.fronts`, own RNG stream `sky`): `hourlyFronts` (spawn, drift, fade, colony weather, storm warning), `rainAt`, `frontLightning`, `frontNews`, `stormHaste`. |
| `src/sim/share.js` | World codes: `encodeWorld`/`decodeWorld` (`PRV1.` + base64url JSON of seed, land, settlers, scenario — a custom one whole — a drawn map, storyteller and mod fingerprints), `worldCodeOf(sim)`. |
| `src/sim/director.js` | Director progression: domain XP and power tiers (`POWER_TIER`, `lockReason`), faith milestones, temples (`bestTemple`, `favorCap`), scenarios and goals (`SCENARIOS`, `checkGoal`, `goalProgress`), achievements (`ACHIEVEMENTS`). |
| `src/sim/combat.js` | Melee and ranged attacks (bows, thrown spears), barricade cover, watchtower volleys. |
| `src/sim/save.js` | JSON save/load (typed arrays as base64; jobs are dropped and re-chosen). |
| `src/sim/powers.js` | The Director's powers, `usePower`, faith/fear reactions (`witness`). |
| `src/sim/storyteller.js` | Autonomous event director (modes off / muse / fate / ruin). |
| `src/sim/simulation.js` | `Simulation`: tick loop, movement, needs, health, mood, raids, caravans, spawning, disasters. |
| `src/ui/renderer.js` | Canvas renderer (cached terrain layer, sprites, lighting, weather, effects). |
| `src/ui/ui.js` | DOM panels: powers, commandments, inspector, colony overview, chronicle, menu, event cards. |
| `src/ui/minimap.js`, `src/ui/storage.js` | Minimap; localStorage save slots and settings. |
| `src/ui/audio.js` | `SoundEngine`: procedural WebAudio ambience (wind, rain, drone, birds, crickets), log stingers, power sounds. No asset files. |
| `src/ui/lateui.js` | Late-game panels: the Colony tab's Calendar, Council (with sway buttons), Wonders (with Inspire) and Tales; a settler's view of the Director; temple dedication; the epilogue dialog. |
| `src/ui/mapeditor.js` | The Maps menu page: map list, import/download, the paint canvas (`paint`, `draftFromSeed`), saving through `validateMap`. |
| `src/ui/menus.js` | The Mods and Scenarios menu pages (install/enable/export mods, bundled examples from `mods/index.json`, the scenario editor), `choicesWith` (lands and scenarios on offer with given mods), `optionsFromCode`, save-file export/import. |
| `mods/` | Example mods (`orchards.json`, `hard-winters.json`) and `index.json`, which lists them for the menu. |
| `src/ui/tutorial.js` | `Tutorial` hint cards (`STEPS`, remembered in localStorage) and the `HELP_HTML` overlay. |
| `tools/soak.mjs` | Balance soak: `node tools/soak.mjs [days] [storyteller] [seeds]`. |
| `tools/smoke.mjs` | Browser smoke test (`npm run smoke [seconds] [shot.png]`): serves the game, starts a world, presses tab keys, help, mute, casts a power, pauses; exits 1 on any console error. |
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
| 7 | Director progression & goals: domains and power tiers, faith milestones, temples, scenarios, achievements | ✅ Done |
| 8 | Sound, art & onboarding: procedural audio, seasonal trees, construction stages, smoke, foam, tutorial, help, shortcuts | ✅ Done |
| 9 | Husbandry, cloth & trade: taming, pens, milk and eggs, guard dogs, flax, loom, fine clothes, market and silver, irrigation, millet | ✅ Done |
| 10 | Legacy: dynasties, heirlooms, a history book, a second settlement | ✅ Done |
| 11 | Seas & rivers: boats, fishing grounds, river trade, a coastal biome, storms at sea | ✅ Done |
| 12 | Modding & sharing: data-driven definitions, a scenario editor, seed and world sharing | ✅ Done |
| 13 | Late game: wonders, a council of houses, festivals and holy days, the colony's myths | ✅ Done |
| 14 | A rival god: a second Director with its own followers, contested faith and miracles | ✅ Done |
| 15 | Migration & the map editor: nomad bands, a hand-drawn world, wolves that remember | ✅ Done |
| 16 | Walls that grow from need: palisades, gates, stone walls, sieges | ✅ Done |
| 17 | Daughter villages & trade roads: paths worn into roads, caravans between the colony's own villages | ✅ Done |
| 18 | Crafts found, not researched: discoveries by settlers who handle a material often | ✅ Done |
| 19 | Weather that travels: fronts that drift across the map, seen coming | ✅ Done |
| 20 | Daughter villages on the map: hamlets that grow from who left | ⏳ Next |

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

### Phase 7 summary (`src/sim/director.js`)

- **Divine domains**: `sim.director.domains[cat].xp` grows by the Favor cost of every power the
  Director uses in that category (storyteller uses don't count). Levels I/II/III need 0/60/200
  XP. Powers listed in `POWER_TIER` are tier 2 or 3 and locked until their domain reaches that
  level. `usePower` refuses them with a reason unless `free`, so the storyteller can still send
  them. Sandbox (unlimited) unlocks everything. A level-up logs the newly opened powers. The
  powers panel greys out locked powers (🔒, with the unlock condition in the tooltip) and shows
  each domain's level in the category header.
- **Faith milestones** (average faith 40/60/80, `director.milestones`): each one adds +25 max
  Favor and +25 XP to every domain, and logs a divine event. The Favor cap is now `favorCap()`:
  100, plus 30 per shrine, 60 per temple, 150 per Great Temple, and 25 per milestone.
- **Temples**: Shrine (×1) → Temple (bronze era, ×1.6 worship Favor) → Great Temple (iron era,
  4×4 wonder, ×2.5). Worship is held at the best one (`bestTemple`). The planner builds a temple
  at faith > 45 with 6+ settlers and a Great Temple at faith > 55 with 8+ (both lower in
  Ascension). The renderer draws a pillared temple and a golden-domed Great Temple.
- **Scenarios** (`sim.options.scenario`, `sim.goal`, chosen on the New world screen):
  - Free play (the default).
  - The Shepherd: 20 settlers and the Iron Age.
  - Ascension: a Great Temple and average faith 80.
  - The Adversary: extinction within two years. Smite, Lightning and Meteor are forbidden.
  - Exodus: forces the tundra; survive three winters.

  `checkGoal` runs hourly. A colony counts as extinct only after a full day empty. The outcome
  is logged as "Victory — …" or "Defeat — …" (with an event card) and play continues. The new
  Goals tab shows goal progress, domain bars and locked powers, faith milestones, the current
  temple and achievements.
- **Balance**: Phase 7 doesn't change survival (temperate 8.3, tundra 8.55 over 20 seeds).
  Temples only draw labour once faith is high.
- **Achievements** (15, `ACHIEVEMENTS` with `check(sim)`): the UI checks them on each update,
  stores unlocked ids in localStorage (`getAchievements`/`setAchievements`) and shows a toast at
  the top of the screen.

### Phase 8 summary (`src/ui/audio.js`, `src/ui/tutorial.js`)

- **Procedural audio** (`SoundEngine`, created in `main.js` as `game.audio`):
  - The context starts on the first pointer or key press.
  - Looping noise layers make wind (stronger in snow, storms and winter) and rain. A low drone
    deepens at night. There is birdsong on warm-season days and crickets on summer and autumn
    nights.
  - Layers duck while paused.
  - `onLog` maps chronicle entries to stingers (birth, death, raid horn, catastrophe rumble,
    victory, defeat, good news), rate-limited per kind. Achievements chime.
  - `power(p)` plays a sound per category: a grace chord, a nature whoosh, a wrath thunderclap,
    a fate arpeggio.
  - Settings: Sound on/off and Volume (`settings.sound`, `settings.volume`). The 🔊 button in
    the top bar or <kbd>M</kbd> mutes.
- **Art** (`renderer.js`):
  - Deciduous trees change with the season: spring blossom, summer green, three autumn tints
    (from day 3 of autumn) and bare branching winter trees. Pines get a frosted tint in winter.
    Arid winters stay green.
  - Construction goes through stages: blueprint with stakes, then foundation and timber posts,
    then cross-braced scaffolding and rising walls (`drawConstruction`).
  - Chimney smoke (`drawSmoke`) rises from warm workplaces always, and from homes when it is
    cold or evening. It drifts with the wind.
  - Water tiles next to land have shoreline foam in the cached terrain layer.
  - Fixed a negative-radius `arc` crash: effect age is clamped in `drawEffects`.
- **Onboarding**:
  - Ten hint cards (welcome, powers, inspecting, first power, shrine, raid, death, tech, goals,
    world). Each appears once, when its moment comes (time-based `when` or chronicle-based
    `log`).
  - "Hide hints" turns them off (`settings.tutorial`). Settings → "Replay tutorial hints"
    resets them.
  - The **?** button or <kbd>?</kbd> opens a help overlay with controls and systems.
- **Polish**:
  - Tab shortcuts: <kbd>I</kbd> Inspect, <kbd>C</kbd> Colony, <kbd>O</kbd> World, <kbd>T</kbd>
    Tech, <kbd>G</kbd> Goals, <kbd>L</kbd> Chronicle.
  - A pulsing "Paused" badge above the minimap.
  - Tab tooltips show their keys.
- **No simulation changes**: tests (53) and balance are unchanged.

### Phase 9 summary (`src/sim/husbandry.js`, `src/sim/market.js`)

- **Animals**:
  - New species: wild **goats** (timid, tamable; biome multipliers in `BIOMES[].animals.goat`)
    and **chickens** (bought only).
  - A **tamed** animal keeps `faction: 'wild'` but has `a.tamed = true`. Hunters, wolves'
    ecology counts and migration all skip tamed animals. `chooseAnimalJob` hands tamed
    animals to `tameAnimalJob`.
  - The **Animal Pen** (4×4 zone, wood 24) holds 8 head (`PEN_CAPACITY`). The planner builds
    one when wild goats are near and more when the pens fill (up to 3).
  - **Taming** (`jobTame`, farming skill): goats succeed at 30% + 5% per level. Wolves need 2
    meat, a farming skill of 4+, a colony of 6+ and food to spare; they succeed at 12% + 3.5%
    per level, and a failed attempt can turn the wolf manhunter (15%). There is no taming
    during raids, in frost or in heat over 32°C.
  - A tamed wolf is a **guard dog**: it attacks raiders, manhunters and wild wolves within
    13 tiles, follows its tamer, and eats meat scraps when the colony has food.
- **Produce**:
  - Each day (`dailyHusbandry`), each fed goat stores 2 milk (`a.produce`, up to 6) and each
    fed chicken lays an egg in its pen (`pen.eggs`). `jobProduce` milks and gathers.
  - Milk and eggs are raw food, so cooks use them.
  - Animals breed in the warm months while there is pen room (goats 12%, chickens 20% a day,
    scaled by herd size).
  - In winter they need fodder (grain, cabbage or flax) from the stores, but only while the
    colony has more than 4 days of food. Unfed animals give nothing.
  - In famine (under 1.2 food days) the settlers slaughter one for meat.
- **Cloth**:
  - *Weaving* (bronze age) brings flax fields and the **Loom**, which turns 3 flax into 1
    cloth (`jobWeave`).
  - The workshop sews 2 cloth into **fine clothes** (`tunics`, gear slot `clothes`): +4 mood
    ("Wearing fine clothes") and +4° against the cold.
- **Trade**:
  - *Coinage & Trade* (bronze age) brings the **Market Stall**. **Silver** is a compact item
    that takes no storage room.
  - Every 4 days, **market day** sells up to 150 value of surplus to the friendliest
    settlement. The price factor runs from 0.9 to 1.25 with attitude.
  - It then buys what is lacking: grain in famine, herbs, iron, tools, parkas, weapons and
    bows after raids, flax for the loom, and chickens and goats for empty pens.
  - It sends 60 silver to calm a hostile settlement, and once 140 or more silver piles up, the
    busy market may attract a newcomer (80 silver).
  - Caravans now take silver, trade at 1.15× with a market, and may bring chickens and goats.
- **Irrigation**:
  - *Irrigation* (bronze age) lets settlers dig ditches (`world.irrigated`, saved) on field
    tiles next to water, a well or an existing ditch, so the water creeps along a field
    (`jobIrrigate`).
  - Irrigated crops ignore drought and grow 15% faster.
  - The planner prefers fields near water once irrigation matters.
- **Millet**: a drought- and heat-hardy grain (`CROPS.millet`, yields `grain`, unlocked by
  Hardy Crops). The arid steppe starts knowing Hardy Crops (`BIOMES.arid.startTech`) and sows
  millet as its staple.
- **Director**:
  - Call the Herd can bring wild goats (22%).
  - Three new achievements: Good Shepherds (12 livestock), Merchant Princes (1000 silver) and
    Water in the Desert (50 irrigated tiles on the steppe).
  - Two new tutorial cards: first tamed animal and first market day.
- **UI**:
  - Pens show fences, a trough and eggs. There are drawings for goats, chickens, the market
    stall's awnings and the loom.
  - A collar marks tame animals (red for dogs). Ditches show in the terrain layer.
  - The animal inspector shows tameness, tamer, produce and hunger.
  - The Colony tab gains a Livestock section and silver and irrigation figures. The World tab
    counts wild goats.
- **Balance** (40 seeds, day 40, main → Phase 9):
  - temperate 8.33 → 8.48
  - arid 7.68 → 7.58
  - tundra 9.0 → 7.95

  The new systems change every RNG stream, so individual seeds tell different stories. I
  traced one tundra collapse (seed 16) to a 7-warrior winter raid. Ablating taming, produce
  and caravan livestock did not recover the tundra number, so it looks like variance, but
  keep an eye on it. Arid heatstroke deaths went up until taming and ditch digging stopped
  above 32°C.

### Phase 10 summary (`src/sim/legacy.js`)

- **Registry**:
  - `sim.legacy.people[id]` holds everyone who has lived in the colony: name, gender, birth
    day, parents, day joined, death day and cause, emigration (`left`), deeds, renown and
    generation.
  - Founders are registered at `init`, children at birth (`social.birth`), and newcomers by
    `dailyLegacy`. `kill()` calls `sim.onPawnDeath`, which closes the record.
- **Deeds and renown**:
  - `addDeed(sim, p, text, renown)`. Some come from code paths: slaying a legendary beast
    (20), striking down a warlord (8) and killing a raider (1).
  - Others are matched against chronicle lines in `onChronicle` (`DEEDS` regexes): a relic
    found (15), a prophet (10), chosen as leader (8), married (3), exploring a ruin (3), taming
    an animal (2), coming of age (1). Living to 60 adds 4.
  - A **house** is a surname. `houses()` sums renown, members, the living and generations.
    The richest is the great house.
- **Names**: `inheritName` gives a child the father's surname, unless the mother's house has
  more renown.
- **Heirlooms**:
  - A settler with 10+ renown (`HEIRLOOM_MIN_RENOWN`) turns their first gear into a named
    heirloom when they die: weapon → Spear, bow → Bow, tool → Hammer, coat → Cloak, clothes →
    Mantle.
  - `heirFor` passes it on in this order: child, grandchild, partner, the same house, then the
    most renowned. Children pass it on again when they die.
  - It gives +15% damage (Spear or Bow), +15% work speed (Hammer), or warmth (Cloak +10°,
    Mantle +3°). It also gives a mood ("Carries X" +3) and a memory when received.
  - An heirloom with no heir waits in the stores until an adult takes it. One carried away
    by an emigrant is marked `away`.
- **History book**:
  - `legacy.current` snapshots the stats at the start of each 40-day year. `dailyLegacy`
    rolls it into `legacy.years[]` with `summarizeYear`, which writes a paragraph about
    growth, births and deaths, raids, disasters, relics, techs and eras, the Director's
    temper (grace and wrath spent) and the great house.
  - Notable chronicle lines (`NOTABLE`) are kept as the year's events.
  - `historyText` builds the full plain-text export: years, houses, heirlooms and In
    Memoriam.
- **Exodus**:
  - `startExodus(sim, forced)` needs 10+ settlers. A founder (unhappy or renowned) leads
    kin and malcontents, between 3 and 8 settlers (up to 30% of the colony).
  - They become a settlement faction with `daughter: true`, 20 days of peace, and an
    attitude set by their mood when they left: friends, uneasy kin or bitter rivals.
  - They get `faction: 'emigrant'` and walk off the map (`leaveMapJob`). Those who stay get
    the "kin left" memory.
  - Without the Director, an exodus can happen at 24+ settlers with a market, outside winter
    and raids, with a daily chance of 2.5–6% (+5% at 32+). There are at most 3 daughter
    villages.
  - New Fate power **Exodus** (tier II, 40 favor).
- **Director**:
  - At 3+ generations the title gains an epithet ("…, Watcher of Three Generations").
  - Three new achievements: Dynasty (a fourth generation), Handed Down (an heirloom passes
    on) and Daughter Village.
  - Two new tutorial cards: the first heirloom and the first exodus.
- **UI**:
  - The settler inspector has a **Family** section: house, renown, generation, heirloom,
    parents and children (dead or emigrated), and deeds.
  - The Chronicle has a **History** filter: year summaries (the current one "so far") and
    their events, the great houses, heirlooms and where they are, and **Export the
    chronicle (.txt)**.
  - The World tab tags daughter villages.
- **Tooling**: the smoke server answers `version.json` with 204, so the update watcher's
  local miss no longer reads as a console error.
- **Not done** (from the plan): heirlooms stolen in raids and ransomed back, and an
  end-of-game summary card. Daughter villages use ordinary settlement behaviour (trade,
  envoys, attitude); they do not yet call for aid specifically.
- **Balance** (40 seeds, day 40, main → Phase 10):
  - temperate 7.80 → 8.63
  - tundra 7.58 → 8.47
  - arid 7.90 → 7.40

  Legacy barely touches survival before day 40. The differences come from changed RNG
  streams and sit within the noise band.

### Phase 11 summary (`src/sim/seas.js`)

- **Water travel**:
  - `findPath(..., { water: true })` walks only on water tiles (deep and shallow) at cost 1.
  - `afloat(p)` in `path.js` is true for a settler aboard a boat (`p.boat`) and for species
    with `swims`. The `goto`, `gotoPawn` and `attack` toils pass it on, and
    `Simulation.beginStep` lets afloat creatures step onto water.
  - Walkers still cannot enter deep water.
- **Coast biome** (`BIOMES.coast`, `sea: true`):
  - `generateWorld` lowers the land along one edge (`seaSide`, across the river's course, so
    the river runs into it) into deep water, and lays a sand beach above it.
  - The landing site is scored to sit about a third of the map from the sea and not too far
    from the hills, so stone can be reached.
  - Mild climate, fish ×1.5, starts knowing Fishing, plus 15 fish. Squalls ×1.2. Half of all
    raids land on a beach (`findBeach`) instead of walking in from the edge.
- **Fishing grounds**: `world.fish` (Uint8Array, saved) holds 20–90 on every deep tile,
  patterned by noise from its own RNG stream. It regrows +3 a day (+1 in winter) up to
  `MAX_FISH` 90.
- **Boats**:
  - New tech **Boatbuilding** (bronze, `req: 'fishing'`; `available()` now honours `req`)
    unlocks the **Dock**. The planner places it on the shore with `findDockSite`: land
    touching water, with 40+ deep tiles reachable, and walkable from the colony.
  - A colony builds one dock, and a second at 14+ settlers.
  - Boats are built at the dock (30 wood, `jobBuildBoat`; up to 2 per dock, about one per 5
    settlers, at most 4). Boat-building shares the `fish` work entry with fishing: see the RNG
    note below.
  - `jobFish` tries `jobSeaFish` first. The settler walks to the quay, boards (`p.boat`), and
    sails to a deep tile with fish ≥ 30. They fish for 260 ticks, landing (3–6 + skill × 0.2)
    × biome fish × stock/55, about 3× the shore. That ground thins by 12, its neighbours by 4.
    They sail back and step ashore, then deliver.
  - A settler whose job is cut short while afloat gets `jobRowHome`. One who is downed is
    carried ashore. An empty boat drifts back to the dock (`tendBoats`).
- **Squalls** (`startSquall`; a storyteller incident only on the coast or where there are
  boats; also the Nature II power **Squall**):
  - They last 8–14 h and bring a storm, or snow in the cold.
  - Docks take 4–14 damage. 30% of grounds lose half their fish.
  - Boats at sea turn for home, but each half hour risk capsizing: 5% on deep water, 2% in
    the shallows, ×0.25 with a lighthouse.
  - `capsize` loses the boat. The crew swims to the nearest land from which the colony can be
    reached. Survival is 0.92 − 0.035 × distance, worse in the cold and when hurt. Survivors
    take damage and the "shipwrecked" memory; the rest drown.
- **Navigation** (iron, `req: 'boats'`):
  - Brings the **Lighthouse** (stone 50, wood 15, light 9), which cuts squall and voyage
    losses.
  - Brings sea **voyages**: on market day a docked boat sails to the trade partner, selling up
    to 240 value at ×1.15. The boat is away 1–2 days and lost 7% of the time (3% with a
    lighthouse).
- **Barges**: with a dock, 65% of caravans arrive as a trade barge at the quay. They carry 1.5×
  the goods, stay 20 h and trade at ×1.08.
- **Leviathan**:
  - A mythic species with `swims`. It arrives through the Wrath III power **Leviathan**, or a
    rare storyteller incident on the coast once there are boats.
  - `seaBeastJob` hunts boat crews and settlers standing at the deep water's edge, otherwise
    it circles. It capsizes boats it reaches (8% per 10 ticks), and leaves after 3–5 days
    ("sinks back into the deep").
  - Archers on the shore can kill it, which counts as a legend slain and a deed, gives
    `stats.leviathans` and a mood memory.
- **Director**:
  - **Calm the Waters** (Nature I) ends a squall and adds 30 fish to every ground.
  - Three achievements: Harbour Town (3 boats), Fishers of the Deep (400 fish from the boats)
    and Slayer of the Deep (kill the Leviathan).
  - Two tutorial cards: the first boat and the first squall.
- **History**: boats built, fish caught and boats lost go into the year summary. Sea events are
  notable, and building a boat or surviving a shipwreck is a deed.
- **UI**:
  - Deep water has rolling glints, fish rings on rich grounds and whitecaps in a squall.
  - There are drawings for the dock (planked pier to the berth), the lighthouse (with a
    sweeping beam at night or in a squall), moored and crewed boats (hull, sail, oar wake) and
    the Leviathan (humps, fin and wake). The coast has its own terrain tint.
  - The Colony tab has a **Fleet** section: boats, where they are, catch and losses.
  - Sound: surf on the coast (heavier in a squall) and gulls. Squalls, capsizes and the
    Leviathan play the catastrophe stinger.
- **Performance**: `jobMine` remembers a failed stone or iron search for an hour
  (`colony.stoneMiss` / `ironMiss`). Coastal maps can sit far from rock, and every failed
  search costs 9000 nodes.
- **RNG discipline** (important for balance comparisons):
  - `workOrder` in `ai.js` draws one random number per `WORK` entry. Adding an entry reshuffles
    every game in every biome. That is why boat-building is folded into the `fish` entry.
  - Likewise, sea code must not draw from `sim.rng` unless sea features are actually in play
    (`initFish` uses its own stream, the barge roll only happens with a dock, and
    `findDockSite` picks the nearest site without dice).
  - With this discipline, inland games match main seed for seed until boats appear.
- **Balance** (40 seeds, day 40, main → Phase 11):
  - temperate 8.63 → 8.63
  - tundra 8.47 → 8.47
  - arid 7.40 → 7.40
  - marsh 8.95 → 8.95

  These are identical because inland games diverge from main only once boats appear, which
  is rare before day 40. The new coast averages **9.13**.

  Before the RNG fix, the reshuffled streams made inland biomes look 0.5–1.9 lower over seeds
  11–50, but higher on seeds 51–90. That is a reminder of how large the noise is.
- **Not done** (from the plan): sea raiders landing *by boat entity* (they simply appear on the
  beach); the Leviathan as a deed target for melee (only archers or adjacent defenders reach
  it); a coastal scenario.

### Phase 12 summary (`src/sim/mods.js`, `src/sim/share.js`, `src/ui/menus.js`)

- **Mods** are JSON objects: `{id, name, version, author, desc, items, techs, crops, buildings,
  species, traits, biomes, scenarios}`. Each table is keyed by id.
  - A new id adds an entry. An existing id is deep-merged into the built-in entry: objects merge,
    arrays and values replace, and `null` deletes a field.
  - New lands take `base` (default temperate) and override what they change. They may set `land`,
    the phrase used in the arrival line.
  - Food items a mod adds are raw foods: they join `RAW_FOOD`/`FOOD_ITEMS`, so they are eaten and
    cooked like berries.
  - New crops are appended to `CROP_IDS`, which stays append-only.
- **The schema** (`SCHEMA` in mods.js) lists every field a table accepts, with a type and range.
  - Unknown fields, unknown sections, unknown item, tech, land or power ids, out-of-range numbers
    and missing required fields are all reported with their path, e.g. `buildings.keep.w: 8 is
    out of range (1 to 6)`.
  - A mod may refer to its own additions.
  - Behaviour stays in code. Buildings reuse flags (`joy`, `beds`, `storage`, `warmth`, `light`,
    `worship`, `research`, `craft`, `cook`, `bake`, `medical`, `cover`, `tower`, …). The special
    ones (`dock`, `pen`, `wonder`) are not offered.
- **What the colony does with mod content**:
  - A building with `plan: {pop, max, priority}` is placed by the planner once its tech/era is
    known, the colony is big enough, and half its cost is in store.
  - A crop with `plan: {pop, tiles}` is sown after the built-in crops.
  - A species with `wild: {capacity, herd}` spawns at the start and roams and breeds in
    `dailyEcology`.
  - These lists live in `MODDED` (`defs.js`, to avoid an import cycle). They are empty without
    mods, so **unmodded games draw exactly the same random numbers as before**. Fingerprints of
    15 games across all five lands after 12 days match main exactly.
- **Applying**: `new Simulation({mods: [...]})` calls `applyMods` first thing.
  - Definitions are module-level tables shared by everything, so applying a list first restores
    the pristine tables (cloned at load), then lays the mods on. `applyMods([])` is a no-op until
    mods have been used.
  - Broken mods are skipped and listed in `sim.modProblems`.
  - **Saves carry the full mod objects** in `options.mods`, so a save always loads by its own rules.
  - The UI warns (`noteSaveMods`) when a loaded game's mods differ from the ones ticked in the menu.
- **Scenarios** from mods or the editor are *generic*:
  - Fields: `{name, icon, desc, biome, colonists, goods, techs, storyteller, banned, goals, days,
    loseOnExtinct}`.
  - Goal kinds (`GOAL_KINDS`): `pop`, `era`, `faith`, `years`, `building` (with `building`),
    `techs`, `item` (with `item`).
  - Victory comes when every goal is met at once, with someone alive. Defeat comes on extinction
    (unless `loseOnExtinct` is false) or at the `days` deadline. A scenario with no goals and a
    deadline is a survival run.
  - `lockReason` honours `banned`. `goalProgress` shows one row per goal, plus days left.
  - Editor scenarios are stored in localStorage (`providence.scenarios`). A game started from one
    gets `options.scenario = 'custom-<id>'` and the def itself in `options.scenarioDef`, so saves
    and world codes are self-contained.
- **World codes**: `PRV1.<base64url JSON>`.
  - They carry seed, land, settlers, scenario (a custom one in full), storyteller, unlimited power,
    and `[id, hash]` for each mod (mods are not embedded: codes stay short).
  - "Begin from this code" needs the named mods installed and warns if a hash differs.
  - `#w=<code>` in the URL fills in the code field.
  - The new-world page can copy a code for the chosen settings; a running game can copy its own
    code or a link.
- **Save files**: Save & load exports the running game as `<colony>-yearN.providence.json` and
  imports one.
- **Menu**: new tabs *Mods* (list, enable checkbox, download, remove, bundled examples, paste or
  upload with error list) and *Scenarios* (list with Play/Edit/Download/Delete, the editor, import).
  The New world page lists mod and custom scenarios and mod lands, and names the ticked mods.
- **Examples**:
  - *Orchards*: the Orcharding tech (bronze), an apple grove crop, apples, and a Cider House that
    uses `joy`.
  - *Hard winters*: colder seasons in every land, fiercer wolves, a Winter-born trait, and the
    Long Winter scenario.
- **Tests**: `tests/mods.test.js` (11 tests).
  - Examples are valid.
  - Schema errors.
  - Reset restores the tables.
  - Unmodded determinism across a modded game, and modded determinism.
  - The planner sows a mod crop and builds a mod building.
  - A mod land changes generation.
  - A custom scenario's setup, bans, victory and save.
  - A deadline defeat.
  - A mod scenario and mods coming back with a save.
  - World-code round trip.
  - Mod creatures.
- **Smoke**: the smoke test now installs the bundled mods, reports a broken one, builds a scenario
  in the editor, plays it, then reloads through a `#w=` link and checks the same world begins.
- **Not done** (from the plan): per-settler skills and traits in the editor (only the count); mods
  that add powers or achievements (they are code).

### Phase 13 summary (`src/sim/wonders.js`, `src/sim/council.js`, `src/sim/lore.js`)

- **Everything new waits for the second year** (`lateGame`: day ≥ 40) and draws nothing from
  `sim.rng`. Fingerprints of 15 games across all five lands after 12 days match main exactly, and
  the soak is unchanged. Myths are *recorded* from day one (that is only state), but first told
  in year 2.
- **Wonders**: four era-2 great works with the `wonder` flag, raised one at a time (the Great
  Temple counts) once the colony has 8+ settlers and 40% of the cost in store.
  - **Great Library** (4×3): research ×1.5, and the history book lists twice as many events per
    year.
  - **Great Granary** (4×3): storage 800, spoilage ×0.5, and once a year it opens a 40-grain
    famine reserve.
  - **Grand Hall** (4×4): `joy`, mood +4 for everyone, and festivals are held there.
  - **Great Beacon** (2×2, `coastal`, placed with `placeOnShore`; needs a dock): squall
    capsizes and voyage losses ×0.5.
  - The colony picks by need, unless the council or the Director (**Inspire**, 30 Favor, in the
    Colony tab) has chosen.
  - Builders' labour is tallied (`b.labour`) so the hardest worker earns a deed. Finishing one
    gives everyone the `wonderBuilt` thought and counts toward `stats.wonders`.
  - Each has its own renderer art.
- **Council of houses** (`sim.council`):
  - Seated when 3+ houses have 2+ living members (up to 5 seats; each house's oldest adult
    sits). Seats are re-checked each season, and a dead elder's heir takes the chair.
  - On day 3 of a season the next house in turn proposes the most pressing of: a commandment,
    peace with a hostile neighbour, a feud with the last raider's people, which wonder to raise,
    an exodus (24+ settlers), or a festival.
  - On day 6 the elders vote by traits, faith, mood and opinion of the proposer, with −3 between
    feuding houses. A **sway** (15 Favor) adds ±4 to every leaning. A majority carries it.
  - The proposer's house gets `councilWon`/`councilLost`. A bitter opponent (leaning < −3) may
    start a **feud**: members' opinions sour by 1 a day down to −30, with a −3 mood. A marriage
    between the two houses ends the feud, or it is forgotten after two years.
- **Festivals**: Sowing Day (Spring 3), Midsummer (Summer 5), Harvest Home (Autumn 7) and
  Midwinter (Winter 5), at 11:00.
  - A five-hour `festival` gathering at the Grand Hall, tavern or campfire. It uses the existing
    gathering code in `society.js`, generalised by type, with `startGathering` exported.
  - Settlers get a meal, extra joy, a little faith, +3 opinion of each other, and the `festival`
    thought.
  - The festival is skipped when there are raiders, when meals are under half the population, or
    when food is under 3 days; everyone then gets `festivalSkipped`.
  - The council can vote an extra festival.
- **Myths** (`sim.lore.myths`, max 30):
  - A power of cost ≥ 15 (miracle or wrath; one per power per 10 days) becomes a titled myth,
    e.g. "The Manna at Ashgrove" or "How the Smite Came to Maud". Slaying a mythic beast becomes
    a hero's tale.
  - Every third day from year 2, the best talker tells the least-told myth (at least a season
    old) to up to six adults who have not heard it. Miracles add +3 faith; wrath adds +5 fear
    and +1 faith.
  - Believers keep `p.myths` (and `p.mythWrath`). `directorView` gives loving, awed, fearful,
    trusting or doubting, shown in the inspector.
  - A miracle myth's anniversary is a **holy day** (e.g. Manna Day, the Day the Rain Came): a
    worship gathering worth ×1.5 Favor, held at its dedicated temple if it has one.
  - **Dedicating** a temple (20 Favor, from its inspector) adds ×1.15 to its worship.
- **Epilogue**: `epilogue(sim)` is pure. It returns story lines, score parts (peak population,
  wonders, renown, faith, myths told, techs, generations, years) and a total.
  - It is written once, when a scenario is won or after ten years of free play, and the UI shows
    it as a dialog.
  - The Goals tab can show it at any time.
  - The history export gains Wonders, Council and Tales sections.
- **Achievements** (28): Wonder of the Age, The Elders Speak, A Year of Feasts (8 festivals),
  Made Myth (10 tellings).
- **Tests**: `tests/lategame.test.js` (8 tests).
  - Nothing stirs in year 1.
  - Wonder choice, inspiration, planning, completion and effects.
  - A council vote decided by sway.
  - A feud ended by marriage.
  - A festival is kept, then skipped.
  - Myth, telling, holy day and dedication.
  - The epilogue, and its scenario-victory trigger.
  - Saves.
- **Smoke**: the smoke test now leaps a world to year 2 in the Iron Age, checks the Wonders
  panel, inspires a wonder and opens the epilogue.
- **Not done** (from the plan): a per-wolf memory of unreachable *grazing* targets, and a
  10-year soak profile. Hunting already remembers unreachable prey; changing grazing would
  reshuffle every game's random stream, so it waits for a phase that accepts a balance change.
  Long games run at about 5–7 s per in-game year headless.

### Phase 14 summary (`src/sim/rival.js`)

- **Nothing stirs until it comes.** `sim.rival` is `null` until a rival arrives, and every hook
  is guarded by `if (sim.rival)`. The storyteller's `rival` incident has `minDay: 40`. Its weight
  is 0.15 when there is no rival, at least 4 settlers, and `options.rival !== false`. Fingerprints of 15 games
  after 12 days match main exactly, and the 40-day soak is unchanged.
- **The rival** (`arrive(sim, temper?)`):
  - Its name and temper come from a hash of the seed and day, not from `sim.rng`.
  - It has three tempers. Jealous: drought, blight, discord, eclipse, plague. Seductive: manna,
    bless, aurora, cupid, harvest. Wrathful: lightning, storm, wolves, cold snap, heat wave,
    squall.
  - Lightning, wolves and plague wait for year 2, and the weather acts keep to their seasons.
  - It starts with 30 Favor (max 100). Each hour it gains 0.08, plus 0.12 per follower, plus
    0.12 if its shrine stands. With no followers it loses 0.05 an hour, after a 20-day grace.
  - It acts every 3–5 days if it can pay 80% of the power's cost. Acts go through `usePower(…,
    free)` with `sim.rivalActing` set. `witness()` then sends faith and fear to `rivalFaith`
    (`rivalWitness`) and gives the rivalGift or rivalWrath thought. If no one witnessed an act,
    everyone hears of it at half strength.
  - The Director is never credited: there is no `recordPower` and no domain XP.
- **Answering** (`answerRival`, `ANSWERS`):
  - Most acts can be answered within 1.5 hours. Drought → rain, storm or cold snap → clear
    skies, squall → Calm the Waters, plague or lightning → mend, gifts → aurora, and so on.
  - It costs half the power's price (`answerCost`). Everyone loses 8 `rivalFaith` (followers
    5), non-followers gain +4 faith, the rival loses 10 Favor, and the act becomes a triumph
    myth.
- **Followers**: the existing cult becomes the rival's. `cultName` is its name, including when
  `foundCult` fires during a rival's stay; the `rng.pick` still happens, so the stream is
  unchanged.
  - Each day `rivalFaith` drifts: +0.6 (seductive 1.2), +1 if faith < 25, −1.2 for the devout.
  - A settler converts when `rivalFaith` > 40 and is above their faith. They renounce when
    faith is more than 10 above `rivalFaith`, or above 50 (the old cult rule).
- **Its shrine** (`rivalshrine`, "Dark Shrine", 20 stone):
  - Two or more followers begin one with `findSpot`.
  - The Director can **strike** it (25 Favor, from Goals or the building inspector). The
    council can **ban** it: a new `banShrine` proposal of weight 3, from a non-follower, when one
    stands. Elders vote by allegiance: a follower −8; anyone else 1 + (faith − rivalFaith)/12.
  - A struck shrine can't be rebuilt for 20 days, a banned one for 30.
- **Departure**: the rival leaves after 10 days with no followers, no shrine and Favor under 10
  (and at least 20 days after it came). Its leaving clears `rivalFaith`, frees `cultName`, and
  becomes a triumph myth ("The Going of …").
- **Lore**:
  - Rival acts of cost ≥ 15 become `rival` myths (one per 10 days). When told, they add +4
    `rivalFaith`.
  - Triumph myths add +4 faith and −5 `rivalFaith`, and a temple dedicated to one worships
    ×1.3 (instead of ×1.15). Rival myths can't be dedicated.
  - `directorView` gains `forsaken` (followers) and `torn` (both faiths over 30 and within 20
    of each other).
- **Two Gods scenario** (`twogods`): the rival is there at the start and two adult founders follow
  it. It is won when the rival departs, and lost when it holds a majority of adults for a full
  year (`majoritySince`) or the colony dies.
  - A new achievement, **No Other Gods**, brings the total to 29.
  - The history export gains a section, "The Other God".
- **UI**:
  - The arrival, and every answerable act, gets a rival-coloured event card. An act's card has
    **Answer with …** and the deadline.
  - The Goals tab has a rival panel: temper, Favor, followers, shrine, acts answered, the answer
    button and Strike.
  - Inspector lines show "Follows / Hears ⟨name⟩ (rivalFaith)", the shrine's Strike button, and
    ☾/☀ icons on rival and triumph tales.
  - The chronicle's Divine filter includes rival entries.
- **Tests**: `tests/rival.test.js` has 7 tests, 101 in all.
  - No rival comes in year 1.
  - The storyteller sends one in year 2.
  - Converts, the shrine, and coming back.
  - Answering, and the window closing.
  - The council ban.
  - Two Gods won and lost.
  - Saves.
- **Smoke**: summons a wrathful rival, answers its storm from the card, and checks the Goals
  panel.
- **Balance** (160 days, Balanced Fate, seeds 1–6, before the weight was halved):
  - A rival came between days 60 and 97 in every game.
  - Three of the six starved and left on their own. The others kept 1–6 followers and a shrine
    that the councils banned several times.
  - In Two Gods with no Director input, colonies grow normally (15–22 settlers at day 80). The
    two founders' faith is usually won back by spring of the second year, but the shrine
    stands until it is struck or banned.
- **Not done** (from the plan): neighbouring factions following either god, and a council
  proposal to *honour* the rival's shrine. Followers do not desecrate any differently than
  before, and anyone may help build the dark shrine.

### Phase 15 summary (`src/sim/nomads.js`, `src/sim/maps.js`, `src/ui/mapeditor.js`)

- **Determinism**: everything new is gated (nomads from day 40, maps only when one is chosen,
  faction faith only with a rival present). The one deliberate change is the wolf memory
  below. With `ai.js` taken from main, fingerprints of all 15 games match main exactly. Record
  new fingerprints from main after this merge.
- **Nomad bands** (`sim.nomads`):
  - From year 2, outside winter, a band arrives every 12–24 days (the first after 6–15 days) if
    none is camped.
  - A band is 3–5 travellers (`faction: 'nomads'`, sometimes a child) sharing a surname. They
    camp by shallow water, 14–34 tiles from the colony, on open treeless ground. They stay 3–5
    days, longer while the council is deciding on them.
  - Their jobs: keep camp, visit the colony by day, defend themselves. Raiders attack them.
    They feed themselves.
  - They trade once when they first reach the colony (herbs, hides, berries; they take a few
    meals if there are plenty).
  - `welcome` decides whether they stay:
    - each day: food (≥ 4 days of food +4, under 2 days −6) and faith (a Director band: +4
      if average faith > 55; a rival band: +5 if a third of the colony follows the rival)
    - +3 an hour during a feast or festival
    - a miracle they see +12 (their god) or +4; wrath −12
    - the council's vote +25 or −15
    - the Director's **dream** (20 Favor, in the Colony tab) +22
  - At departure, with welcome ≥ 50 and room under the population cap, they **join**: they are
    registered in the history book, rival bands bring followers, and the chronicle says why
    they stayed. Otherwise they move on, or leave angry at welcome ≤ −25.
  - Either way, the ground within 2 tiles of their fire turns to rich soil.
  - Drawn as tents around a fire, after the trees. They have their own label colour, and the
    inspector calls them "Traveller of …".
- **Council**: a new `welcomeBand` proposal. Kind elders favour it, abrasive ones oppose it. It
  depends on food, and on whether the band shared a feast. Elders lean by allegiance when the
  band follows the rival.
- **Faction faith** (left over from Phase 14):
  - When a rival arrives, each settlement gets `f.god`, about a third of them the rival (by a
    hash, not `sim.rng`).
  - Each day, attitude drifts ±0.4 toward neighbours who share the colony's majority god.
    Raids and alliances already follow attitude.
  - If the rival departs, its neighbours return to the Director.
- **Map editor** (menu → Maps):
  - Start from a generated land (seed and biome), paint ten brushes (grass, forest, soil, earth,
    sand, marsh, shallow and deep water, rock, iron) at sizes 1–5, and set the landing site.
  - `validateMap` requires 120×80 tiles, at least 12 water, 40 trees, 12 stone and 400 open
    tiles, and a landing site away from the edge on open ground.
  - Maps are kept in localStorage (`providence.maps`) and can be downloaded or imported as
    `.map.json`. The New world tab has a **Map** select.
  - `options.map` travels in world codes (`mp`) and saves. `generateWorld(world, rng, biome,
    map)` lays the tiles, scatters bushes, and uses the map's landing site (or searches for one).
  - Format: run-length letters, `a`–`i` for terrain in `T` order, `F`/`G` for grass/soil with a
    tree (about 4 KB for a typical land).
- **Wolves that remember** (`ai.js`): when an animal's graze path fails (its home is across a
  river), it sets `a.cutOff` for 2400 ticks. Until then it roams around where it stands, with a
  smaller path budget.
- **Balance** (40 seeds, 11–50, day 40, Balanced Fate; the wolf change is the only difference
  this early):

  | Land | Main | Phase 15 |
  | --- | --- | --- |
  | temperate | 8.63 | 8.25 |
  | tundra | 8.47 | 7.65 |
  | arid | 7.40 | 7.70 |
  | marsh | 8.95 | 8.38 |
  | coast | 9.10 | 9.03 |
  | mean | 8.51 | 8.20 |

  - Every land is within the 1.0 noise band. Colonies wiped out: 11 on Phase 15, 10 on main.
  - In marsh seeds 11–30, starving wolves stalked settlers 22 times (29 on main), and raids
    were 103 against 97. The extra deaths come from how raids happened to play out, not from
    the wolves.
  - Tundra was re-measured in Phase 16 (see there).
- **Achievement**: Open Hearth (a band settles), 30 in all.
- **Tests**: `tests/nomads.test.js` has 7 tests, 108 in all.
  - Year-2 arrival, a camp by water, moving on, and the soil left behind.
  - A feast, a dream and joining.
  - The council vote.
  - Faction faith drift.
  - A map's encoding, validation, world code, play and save.
  - A wolf's memory.
  - Saves.
- **Smoke**: camps a band and sends a dream. Draws a map (paints water, saves it), picks it
  under New world and begins it.
- **Not done** (from the plan): placing ruins and herds in the editor (ruins and wildlife are
  still procedural), and maps as a mod table (maps travel as files and world codes instead).

### Phase 16 summary (`src/sim/walls.js`)

Walls grow from need, as the design principle asks. A colony that has known only peace never
builds one.

- **The resolve** (`wallReason`, `wantWalls`, run from `dailyWalls`):
  - Triggers: one settler killed by raiders or wolves (`stats.slainByFoes`, counted in `kill`
    only when the cause is blood loss or wounds and `lastHitBy` was a raider or wild
    predator), two raids, or two head of livestock lost to wolves (`stats.livestockLost`).
  - The council can also propose `buildWalls` after one raid or one lost animal. Cowards,
    fearful and industrious settlers lean for it; the brave and the lazy lean against.
- **The ring** (`planRing`):
  - A circle 2 tiles beyond the outermost building, radius 7–13, kept inside the map.
  - Up to 5 radii are tried, and the one that runs through the fewest houses is kept. A house
    left on the line serves as wall: `syncWalls` marks it like a gate (settlers pass, raiders
    do not).
  - Stakes go into shallows and marsh too; only rock and deep water are skipped (they block
    already).
  - Tiles are ordered by angle from `sim.lastRaidFrom`, so the side the trouble came from is
    walled first.
  - One gate per quarter, on the most-walked tile. `world.foot` counts colonists' steps in
    `beginStep`.
  - Ring tiles are not `buildable`, so nothing new is built on the line.
- **Building it** (`planWalls`, a planner hook after modded buildings, before barricades):
  - It waits for at least 4 settlers and 5 days of food. In autumn and winter it needs 20
    days of food, so harvest hands stay in the fields (this was the fix for a famine in early
    balance runs).
  - At most 2 segments rise at once. Gates come first (12 wood); then palisades (8 wood each,
    while wood ≥ 40). Wall sites have priority 8 and gates 6, after food and homes.
  - A breach is just a gap, so it is staked again by the same loop.
  - With masonry and 40 stone, once the ring is whole, the most-hit palisade is pulled down and
    rebuilt as a `stonewall` (10 stone, takes ×0.3 damage, does not burn).
- **Movement**:
  - `world.wall` holds 1 for a wall and 2 for a gate, rebuilt by `syncWalls()`, with a
    `wallCount` gate.
  - `world.blocks(i, mover)`: walls block everyone; gates block raiders who aren't retreating
    and untamed animals.
  - `findPath` takes `opts.mover`, and `beginStep` checks `blocks` when walls exist. Jobs pass
    `mover: p`.
  - A manhunter that can't reach its prey remembers it for 600 ticks.
- **Sieges** (`siegeJob`, called from `chooseRaiderJob` when walls exist):
  - Every 90 ticks a raider checks for a path to the centre. With no way in, it hacks at the
    nearest finished segment (gates favoured, stone avoided) for up to 300 ticks: 0.25 hp a
    tick with a weapon, 0.15 without. There is a 10% chance it sets a palisade alight.
  - `batter` counts `b.hits` and `raid.wallHits`. At 0 hp the segment is destroyed, the
    chronicle names who broke it, and `defence.breaches` goes up.
  - Raiders no longer pick wall segments for their random "wrecking" job.
- **Consequences**:
  - When a raid ends after hacking at a wall that held, `raidEnded` gives every adult a deed,
    adds a chronicle line, and records the myth "The Night the Wall Held" once.
  - `wallMood`: "Safe behind the walls" (+3) when afraid, otherwise "Proud of our wall" (+2)
    for 10 days after the ring closes. The closing gets its own chronicle line.
- **UI**:
  - Renderer: stakes, plank gates and coursed stone that join up with their neighbours, with
    cracks at 25% and 60% damage.
  - The World tab's Defences section shows the ring (% raised, rising, gates, stone, why,
    breaches, times it held).
  - The inspector explains gates and shows hits.
- **Determinism**: everything is gated on `defence.want`. In 14 of the 15 fingerprint games
  results match main exactly. The 15th (temperate seed 1) has two raids by day 11, so its
  walls begin, as intended.
- **Balance**: 40 seeds × 40 days, settlers at day 40 on main → this phase, with deaths by
  blood loss (BL) and starvation (st):

  | Land | Settlers | BL | st |
  | --- | --- | --- | --- |
  | Temperate | 8.25 → 8.93 | 57 → 56 | 11 → 13 |
  | Tundra | 7.65 → 7.83 | 75 → 64 | 15 → 30 |
  | Arid | 7.70 → 7.38 | 68 → 71 | 29 → 32 |
  | Marsh | 8.38 → 9.10 | 75 → 62 | 19 → 13 |
  | Coast | 9.03 → 8.23 | 56 → 72 | 22 → 29 |
  | All | 8.20 → 8.29 | 331 → 325 | 96 → 117 |

  Coast's drop and tundra's starvation are worth watching. In tundra and on the coast, the
  ring's wood and the long trips through the gates to fishing grounds may cost food.
- **Tests**: `tests/walls.test.js` has 8 tests, 116 in all.
  - A peaceful colony builds no wall.
  - The resolve, and the ring starting on the raid side.
  - Gates come first, and a hungry colony builds nothing.
  - Gates let settlers through and keep raiders out.
  - A breach, and its rebuilding.
  - Stone takes less damage, and the stone upgrade.
  - The myth.
  - Saves.
- **Smoke**: resolves on a wall, raises a third of the ring in mixed, damaged segments, and
  checks the World tab.
- **Not done** (from the plan): defenders standing on the wall (cover exists only next to a
  segment) and fire arrows.

### Phase 17 summary (`src/sim/roads.js`)

No road is placed by a planner: feet wear them in, and kin walk them home.

- **Wear** (`dailyRoads`, in the daily tick):
  - `world.foot` counts colonists' steps since the last daily roll. Each day it is folded into
    `world.wear` (a `Float32Array`): `wear = wear × 0.9 + foot`, so wear settles at about 10×
    the daily steps.
  - Wall gates (Phase 16) now use `wear + foot`.
- **Paths**:
  - From day 13 (a season of feet), a tile with `wear ≥ 14` (about 1.4 steps a day) becomes a
    trodden path (`world.path = 1`), unless it is water, a field or under a building. Below 5
    it grows back. The first path gets a chronicle line.
  - `moveCost(i, mover)` is ×0.75 on a path and ×0.55 on a paved road, gated on
    `world.pathCount`. That lowers both A* costs and walking time (`moveDur`).
  - The discount is only for friendly movers (colony, traders, visitors, allies and nomads).
    When raiders and wolves were sped up too, tundra lost about 0.9 settlers on average over
    80 seeds (7.45 against 8.38), with more deaths by blood loss. Friendly-only gives 8.34.
  - By day 40, colonies have 30–80 path tiles.
- **Paving** (`jobPave`):
  - With masonry and at least 20 stone, the 12 busiest unpaved path tiles become candidates.
    They must be within 3 tiles of the first stockpile or next to a paved tile, so the road
    creeps outward from the stores.
  - A settler with nothing else to do (just before idling in `chooseColonistJob`) walks there
    and works 90 ticks for 1 stone. Paved tiles never grow over. The first stone gets a
    chronicle line.
  - Paving is slow (a handful of tiles in 20 days), because idle time is rare. It is meant to
    creep.
- **Kin caravans**:
  - Each friendly daughter village (`f.daughter`, Phase 10) schedules `f.nextKin` 8–15 days
    ahead (none in winter). It then sends a caravan through `spawnCaravan(kin)`, marked
    `cv.kin`. It trades like any caravan.
  - When the caravan reaches the stores, `kinArrive` gives a gift (grain, berries, healroot,
    hides or wood) and +3 attitude.
  - Settlers whose child, parent or sibling left for that village (`legacy.people[*].left.to`)
    get "Kin came home to visit" (+10 for 3 days). Everyone else gets "News from a daughter
    village" (+3 for 1 day). The chronicle names who embraced whom.
  - Daughter villages need about 24 settlers, so kin caravans are a late-game event.
- **Balance**: 40 seeds × 40 days, settlers at day 40 on main → this phase:

  | Land | Settlers |
  | --- | --- |
  | Temperate | 8.93 → 7.95 |
  | Tundra | 7.83 → 7.63 (8.38 → 8.34 over 80 seeds) |
  | Arid | 7.38 → 7.70 |
  | Marsh | 9.10 → 8.18 |
  | Coast | 8.23 → 9.78 |
  | All | 8.29 → 8.25 |

  Everything after day 13 diverges, so differences in single lands are mostly noise.
  Temperate and marsh both fell by about 0.9: re-measure them with more seeds in Phase 18.
- **Rival test**: `the storyteller may send a rival from the second year` now tries 8 colonies
  instead of 4. The rival is a random storyteller event, and with paths the original four
  seeds happened to draw none.
- **Achievement**: All Roads (40 paved tiles), 31 in all.
- **UI**:
  - Trodden earth and laid flat stones in the terrain layer (`drawTerrainTile`, redrawn via
    `world.dirty`).
  - Worn paths, paved road and kin caravans in the World tab's Defences section.
  - The tile inspector shows a path and how often it is walked.
- **Determinism**: paths only form from day 13, so all 15 fingerprint games (12 days) match
  main exactly.
- **Saves**: `world.wear`, `world.path` and `sim.roads` are saved. `pathCount` is recounted
  on load.
- **Tests**: `tests/roads.test.js` has 3 tests, 119 in all. A raider gets no path discount.
  - Wear and path forming and growing back.
  - Paving from the stores outward, with saves.
  - A kin caravan and a reunion.
- **Smoke**: wears a path across the village, paves part of it, and checks the World tab.
- **Not done** (from the plan):
  - The daughter village's own place on the map edge.
  - The council's "pave the road" proposal.
  - Caravan raids.

### Phase 18 summary (`src/sim/crafts.js`)

Small crafts are found by a named settler whose hands know a material well, not researched.

- **Tallies**:
  - `p.handled` counts what each colonist delivers to the stores (the `deliver` toil in
    `jobs.js`): stone, fish, meat, berries, hides and healroot (`TALLIED`). Each wound tended
    counts as `tend`.
  - There is no randomness. Raiders' hands are not counted.
  - The pawn inspector shows the top three ("Their hands know 108 stone, 42 fish").
- **Discoveries** (`dailyCrafts`):
  - From day 13, and at most one every 5 days. Every colonist past a craft's threshold rolls
    `0.06 + overshoot (≤0.1) + skill × 0.008`, ±0.03 for industrious or lazy.
  - `discover` records `{ by, name, tick }`, writes the tale to the chronicle, and adds the
    deed "Discovered …" (renown 3).
  - In five 40-day games: pottery on day 14 and day 28, herb lore on days 18 and 22, and none
    on the coast seed. Most games find one craft by day 40.

  | Craft | Tally (threshold) | Skill | Effect |
  | --- | --- | --- | --- |
  | Pottery | stone (60), needs shallow water within 18 tiles | mining | all food spoils ×0.75 |
  | Smoking | fish + meat (60) | cooking | fish and meat spoil ×0.4 (about like bread) |
  | Dyes | berries (90) | farming | fine clothes +2 mood ("Wearing dyed clothes") |
  | Herb lore | healroot + 3 × wounds tended (36) | medicine | tend quality +0.12 |
  | Shell trinkets | fish (40), coast only | crafting | each caravan pays 3 + adults (≤20) silver (`sellTrinkets`) |

- **UI**: a "Crafts found" section in the Colony tab (icon, name, finder, date and effect;
  clicking selects the finder), and the pawn inspector's tally line.
- **Achievement**: Inventive Hands (three crafts), 32 in all.
- **Determinism**: discoveries only roll from day 13, so all 15 fingerprint games match main.
- **Balance**: 40 seeds × 40 days, settlers at day 40 on main → this phase:

  | Land | Settlers |
  | --- | --- |
  | Temperate | 7.95 → 7.88 |
  | Tundra | 7.63 → 7.60 |
  | Arid | 7.70 → 7.60 |
  | Marsh | 8.18 → 8.72 |
  | Coast | 9.78 → 9.72 |
  | All | 8.25 → 8.30 |

  The re-measure that Phase 17 asked for (seeds 51–90, main → this phase): temperate 8.28 →
  8.05, marsh 8.47 → 7.80. Main at Phase 17 is 8.28 and 8.47 on these seeds, so the
  Phase 16 → 17 drops on seeds 11–50 look like seed noise.
- **Tests**: `tests/crafts.test.js` has 6 tests, 125 in all.
  - Tallying on delivery.
  - No discoveries early or without practice.
  - A named discovery with a deed, one at a time.
  - Spoilage with pottery and smoking.
  - Herb lore, and trinkets (coast only).
  - Saves.
- **Smoke**: discovers pottery and checks the Colony tab.
- **Not done** (from the plan):
  - New buildings (smoke rack, potter's wheel): the effects apply colony-wide instead.
  - Clay as a terrain resource.
  - Myths for renowned finders.
  - The Director's dream nudge.

### Phase 19 summary (`src/sim/fronts.js`)

From the second season, rain and storms are fronts that travel across the map.

- **Fronts** (`sim.fronts`):
  - `{ list, next, warned, stormNear, sky }`. Each front is
    `{ id, type: rain|storm, x, y, r 11–22, vx, vy, strength, born, side }`.
  - `sky` is the state of a separate `RNG` stream seeded from the game seed, so fronts never
    touch `sim.rng`.
  - `hourlyFronts` (first thing in `hourly()`), from day 13:
    - Each hour a front may spawn, with chance `WET[season] × biome.rain × 0.38`. `WET` is the
      wet share of the old season weights. Not during a drought, and at most 7 fronts.
    - It spawns beyond an edge (west ×4, north or south ×1.5, east ×1) and moves 1.2–3 tiles an
      hour. Strength fades 0.006 an hour. Storm odds by season are `STORMY = [0.18, 0.4, 0.18,
      0.2]`.
    - Fronts that leave the map or fall below 0.25 strength are dropped.
  - **Colony weather**:
    - When a front covers `world.center`, it sets the colony's weather to its type for 1.5
      hours. `setWeather` turns rain into snow and storms into blizzards in the cold.
    - From day 13, the old random roll in `tickEnvironment` picks only dry weather (clear,
      overcast or fog).
    - `setWeather(sim, type, hours, fromSky)` sets `env.forced` when it is called by a power or
      an event (not by the sky). Forced weather covers the whole map until it ends, as before.
  - **Local rain**: `rainAt(sim, i)` is the strongest front over the tile (heaviest at its
    heart). Crop growth (`growPlants`) and fire damping and spreading (`tickFires`) use it per
    tile when fronts are active and the weather isn't forced.
  - **Lightning**: `frontLightning` strikes only inside storm fronts (from the sky stream), and
    replaces the old strike anywhere on the map.
  - **Seen coming**:
    - An approaching storm within `r + 24` of the centre sets `stormNear` for 2 hours, and
      writes one chronicle line per storm ("Dark clouds are building in the west…").
    - While it is near, `workOrder` gives harvest and hauling +6 (`stormHaste`).
- **Wet hours at the colony** (6 seeds, days 13–40):

  | Land | Wet, main → this phase | Storm, main → this phase |
  | --- | --- | --- |
  | Temperate | 0.30 → 0.28 | 0.031 → 0.035 |
  | Arid | 0.18 → 0.24 | 0.041 → 0.056 |
  | Coast | 0.36 → 0.40 | 0.090 → 0.083 |

- **UI**:
  - `drawFronts` paints each front in world space: a soft cloud shadow (darker for storms),
    with rain streaks or snow clipped inside it, moving between hours.
  - The old screen-wide rain and snow are drawn only for forced weather and before day 13.
  - The weather readout adds "Rain to the west, coming this way" (`frontNews`).
- **Determinism**: fronts use their own stream and start on day 13, so all 15 fingerprint
  games match main.
- **Balance**: 40 seeds × 40 days, settlers at day 40 on main → this phase:

  | Land | Settlers |
  | --- | --- |
  | Temperate | 7.88 → 8.03 |
  | Tundra | 7.60 → 7.45 |
  | Arid | 7.60 → 8.13 |
  | Marsh | 8.72 → 8.00 |
  | Coast | 9.72 → 10.75 |
  | All | 8.30 → 8.47 |

- **Tests**: `tests/fronts.test.js` has 6 tests, 131 in all.
  - No fronts early, and the main rng is untouched.
  - Drift and fade.
  - Rain only under a front, and a power's rain everywhere.
  - A storm seen coming.
  - Lightning only under storms.
  - Saves.
- **Smoke**: puts a storm over the colony and rain to the west.
- **Not done** (from the plan):
  - Fronts on the minimap.
  - Boats running for the dock, nomads breaking camp, raiders waiting out blizzards.
  - A power creating a front (powers still set map-wide weather).

### Known issues / balance notes

- Cold snaps are mostly solved by hearths and parkas. A colony that loses its hunters before
  Tailoring can still freeze.
- Raids still cause most deaths through blood loss: there are no bandages before Medicine.
- Tundra colonies mostly starve rather than freeze. Fishing and hunting carry them, so an early
  Fishing focus helps.
- Arid steppe: about 7.6 settlers on average at day 40. Millet from the start helps, and
  irrigation needs a bronze-age tech. Heatstroke still takes a few.
- Tundra measured lower after Phase 9 (7.95 against 9.0 over 40 seeds). Results there swing
  hardest from seed to seed. If it persists, look at wolves near the pens and winter raids.
- Silver can still pile up in rich colonies: market day only spends on needs, gifts and
  newcomers. A future sink could be hiring mercenaries or commissioning wonders.
- Results swing a lot from seed to seed: a single raid can decide a colony. Compare balance
  changes with 40 seeds (11–50) and treat differences under 1.0 as noise.
- A wolf pack in the first ten days can still wipe out a young colony (seed 10).
- Wolves cannot reach prey across a river. Since Phase 15, a failed graze path makes the animal
  roam where it stands for 2400 ticks (`a.cutOff`), and failed hunts were already remembered.
- Squalls are frequent on the coast (about 2 in 40 days). Watch that boat losses stay rare
  (none in 20 seeds × 40 days so far).
- Early famine in some seeds (seed 2), before the first harvest.
- The council's fallback proposal is a festival, and lean colonies then skip it, which costs
  mood. Watch this in long games.
- Tales are told at midnight, because `dailyLore` runs in the daily tick; the text says "around
  the fire" all the same.
- Nomad bands arrive and leave at midnight, because `dailyNomads` runs in the daily tick.
- A struck or banned rival shrine is begun again 20–30 days later if two followers remain.
  Watch that this doesn't become a chore in long games.
- While the rival acts (`sim.rivalActing`), `log()` rewrites "the Director" to its name and
  `divine` to `rival`, so the powers' own lines credit it. Lines that never name the Director
  (e.g. "A thunderstorm rolls in") read neutrally.
- Mods change module-level tables, so only one rule set exists at a time. The menu previews
  other mods by applying them and then restoring the running game's (`choicesWith`,
  `restoreSimRules`). Never run two differently-modded simulations side by side in one page or
  test.

## Next phase: 20 — Daughter villages on the map

Daughter villages (Phase 10) are factions with no place in the world. Phase 17 sends their kin
up the road. This phase gives them a place on the map they grow from, kept emergent: where
they settle depends on where the founders walked out, and what they become depends on who
went.

- **Settling**:
  - The band that leaves in `startExodus` walks to the map edge they know best: the most-worn
    road out (`world.wear`, Phase 17), or else the side with the best untouched land.
  - They found a hamlet 25–40 tiles from the colony, on buildable ground near water: a few
    huts, a stockpile, fields.
  - It is a light simulation, not full pawns: `f.village = { x, y, r, huts, fields, pop, stores }`,
    updated daily (growth from food, losses from raids and winter).
- **Growth from who went**:
  - The founders' best skills shape the hamlet: farmers clear more fields, miners open a quarry,
    hunters keep a lodge. Its kin caravans (Phase 17) bring what it is good at.
  - A hamlet that grows past 12 can send its own kin, raise its own palisade after raids
    (reusing `walls.js` ring planning on its smaller footprint), and pave its end of the road.
- **Between the villages**:
  - Kin caravans walk the real road between them, so it wears into a path.
  - Raiders sometimes hit the hamlet instead of the colony. The colony hears of it ("smoke
    from the direction of New Ashford") and can send help: allies (Phase 4) march along the
    road.
  - A hamlet in trouble may ask to come home: its folk rejoin the colony as an exodus in
    reverse.
- **The Director**: the hamlet is in view, and powers can be used there. Its people can be
  inspected (as records, not full pawns) through the World tab.
- **UI**:
  - Hamlet huts and fields drawn on the map (as static decorations, from `f.village`).
  - A label, and the road between.
  - A "Villages" section in the World tab: population, specialty, last caravan, and troubles.
- **Determinism**: exoduses happen only at 24+ settlers, never in the first 12 days.
- **Tests**:
  - An exodus founds a hamlet on good ground in the right direction.
  - The hamlet's specialty follows its founders.
  - It grows, and it shrinks after a raid.
  - Kin caravans start from it.
  - Saves.
- **Check**: `npm test`, soak and smoke. Measure long games (seeds 11–30, 120 days) to see
  hamlets founded and growing.

## Later phases (outline)

5. **Economy & technology** — done.
6. **World & catastrophes** — done.
7. **Director progression** — done.
8. **Sound, art & onboarding** — done.
9. **Husbandry, cloth & trade** — done.
10. **Legacy** — done.
11. **Seas & rivers** — done.
12. **Modding & sharing** — done.
13. **Late game** — done.
14. **A rival god** — done.
15. **Migration & the map editor** — done.
16. **Walls that grow from need** — done.
17. **Daughter villages & trade roads** — done.
18. **Crafts found, not researched** — done.
19. **Weather that travels** — done.
20. **Daughter villages on the map** — see above.
21. **Ideas**, kept emergent: a second continent reached by sea, fire arrows and siege ladders for raiders who meet a wall, and crafts that need their own workshops (smoke racks, a potter's wheel).
