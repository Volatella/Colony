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
| `src/sim/husbandry.js` | Livestock and guard dogs (`tame`, `addLivestock`, `LIVESTOCK`, pens), jobs `jobTame`/`jobProduce`/`jobWeave`/`jobIrrigate`, tame-animal AI (`tameAnimalJob`), `dailyHusbandry` (milk, eggs, breeding, fodder, famine slaughter), `husbandryNeeds` colony flags. |
| `src/sim/market.js` | Prices (`VALUE`, `ANIMAL_PRICE`), what the colony keeps and wants (`reserveOf`, `wishesOf`), `sellSurplus`, `marketDay` every 4 days at a Market Stall. `Simulation.trade` (caravans) uses the same tables. |
| `src/sim/legacy.js` | Everyone who ever lived (`sim.legacy.people`, `register`, `personOf`, `childrenOf`), deeds and renown (`addDeed`, chronicle matching in `onChronicle`), houses (`houses`, `greatHouse`, `inheritName`, `generations`), heirlooms (`onDeath`, `heirloomBonus`), the yearly history book (`summarizeYear`, `historyText`), the exodus to a daughter village (`startExodus`, `maybeExodus`), `dailyLegacy`. |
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
| 11 | Seas & rivers: boats, fishing grounds, river trade, a coastal biome, storms at sea | ⏳ Next |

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
- Early famine in some seeds (seed 2), before the first harvest.

## Next phase: 11 — Seas & rivers

Water is scenery so far: settlers fish from the shore and floods spill over the banks. Phase 11
puts the colony on the water.

- **Coastal biome** (`BIOMES.coast`):
  - The map generator makes one edge open sea (deep water, a beach band, sea cliffs) with a
    river that reaches it.
  - It has rich fish, fewer trees, mild winters and frequent storms.
  - It is selectable in the new-game menu. A scenario could follow, e.g. "The Harbour"
    (three boats and a lighthouse).
- **Deep water and boats**:
  - Separate shallow water (wadeable, slow) from deep water (impassable on foot). Pathing
    needs a boat flag. Keep the A* cost tables in `world.js` cheap.
  - New tech **Boatbuilding** (bronze age; requires fishing): a **Dock** built on shore and
    shallow tiles, and a **boat** (wood 30, crafted at the dock). A boat is an entity with
    `x, y, crew, cargo`.
  - Settlers with a fishing job can take a boat out to **fishing grounds**: deep tiles with a
    `world.fish` density that depletes and regrows, shown as ripples. Boat fishing yields
    about 3× shore fishing.
- **River trade**:
  - With a dock and a river or sea edge, trade barges arrive (a waterborne caravan) and stay
    longer.
  - The market can send a boat to a friendly settlement for better prices (an off-map trip
    of 1–2 days with a risk of loss).
  - Daughter villages from Phase 10 are the natural first partners.
- **Storms at sea**:
  - A new catastrophe, **Squall**, applies to the coast and large lakes: high wind, boats at
    sea may capsize (crew must swim; drowning risk by skill and health), docks take damage,
    and fishing grounds scatter.
  - **Lighthouse** building (iron age): boats at sea get warning and return. Its light shows
    in the night render.
- **Raiders by sea**: on the coast, some raids land by boat on the beach rather than walking
  from the map edge.
- **Director**:
  - *Calm the Waters* (Nature II) ends a squall and fills fishing grounds.
  - *Leviathan* (Wrath III) summons a sea beast that hunts boats. It is a legendary beast
    and can be slain for a deed (feeds Phase 10 renown).
  - Achievements: "Harbour Town" (3 boats) and "Lost at Sea".
- **UI**:
  - Draw boats (hull, sail, crew dots), the dock and the lighthouse, and add wave animation
    on deep water.
  - The inspector shows boat crew and cargo. The Colony tab gets a fleet section.
  - Add tutorial cards for the first boat and the first squall. Add sea ambience (gulls,
    surf) in `audio.js`.
- **Tests**:
  - Deep water blocks walkers but not boats.
  - A dock and a boat can be built after the tech.
  - Boat fishing yields more and depletes the grounds.
  - A squall can capsize a boat, and the crew survives or drowns.
  - Barges trade.
  - Save and load keep boats and fish density.
  - The coastal map generates a sea edge.
- **Check**: balance must not drop in the existing biomes (40 seeds each). Report the coastal
  average too. Run `npm run smoke` after the UI changes.

## Later phases (outline)

5. **Economy & technology** — done.
6. **World & catastrophes** — done.
7. **Director progression** — done.
8. **Sound, art & onboarding** — done.
9. **Husbandry, cloth & trade** — done.
10. **Legacy** — done.
11. **Seas & rivers** — see above.
12. **Modding & sharing** — data-driven defs loaded from JSON, scenario editor, seed sharing.
