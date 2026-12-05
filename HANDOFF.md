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
| 9 | Husbandry, cloth & trade: taming and pens, flax and looms, a market, irrigation | ⏳ Next |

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

### Known issues / balance notes

- Cold snaps are mostly solved by hearths and parkas. A colony that loses its hunters before
  Tailoring can still freeze.
- Raids still cause most deaths through blood loss: there are no bandages before Medicine.
- Tundra colonies mostly starve rather than freeze. Fishing and hunting carry them, so an early
  Fishing focus helps.
- Arid steppe is the hardest land in practice: about 6–7 settlers on average at day 40, mostly
  lost to starvation and raids. Phase 7 eased its drought and locust rates a little. Irrigation
  or drought-hardy crops would be a natural fix.
- Results swing a lot from seed to seed: a single raid can decide a colony. Compare balance
  changes with 20 seeds and treat differences under 1.0 as noise.
- A wolf pack in the first ten days can still wipe out a young colony (seed 10).
- Early famine in some seeds (seed 2), before the first harvest.

## Next phase: 9 — Husbandry, cloth & trade

The colony's economy is still only food, wood, stone and iron. Phase 9 adds animals that
settlers keep, a textile chain, a market and a fix for the arid steppe.

- **Taming & husbandry** (new `src/sim/husbandry.js`):
  - Settlers with Animals skill (or a new `handling` use of an existing skill) can tame wild
    deer, boar or wolves. Tamed wolves become guard dogs that join fights.
  - New species: goats and chickens arrive with caravans or the "Call the Herd" power.
  - Pen building (fenced area). Penned animals breed slowly and yield milk (food) and eggs, or
    are slaughtered for meat in a famine.
  - Animals need feeding in winter (hay from grain).
- **Flax & cloth**:
  - A flax crop. A loom building (Tech: *Weaving*, bronze era) turns flax into cloth, and cloth
    and hides into clothing.
  - Clothing quality affects mood ("Wearing fine clothes") and cold resistance, alongside
    parkas.
- **Market**:
  - A market stall building. Caravans trade there automatically. Surplus is sold for "silver",
    a new item, and silver buys what the colony lacks (`sim.colony` demand flags).
  - The Director's "Trade Caravan" power fills the stall.
  - Faction attitude changes prices.
- **Irrigation**: an *Irrigation* tech. Settlers dig ditches from water to fields, and
  irrigated fields ignore drought. Millet is a new drought-hardy crop for arid.
- **UI**:
  - Animal inspector: tameness, owner, products.
  - Pens drawn with fences.
  - Loom and market sprites.
  - The Colony tab lists livestock.
- **Tests**:
  - Taming succeeds with skill.
  - Pens breed.
  - The loom makes cloth.
  - The market trades surplus for silver.
  - Irrigated fields survive drought.
  - Save and load keep tamed animals.
- **Balance**:
  - Arid should come up to about 7.5 at day 40 (20 seeds).
  - Temperate and tundra should not drop.
- **Check**: run `npm run smoke` after UI changes.

## Later phases (outline)

5. **Economy & technology** — done (taming/herding, flax and a market stall are still open).
6. **World & catastrophes** — done.
7. **Director progression** — done.
8. **Sound, art & onboarding** — done.
9. **Husbandry, cloth & trade** — see above.
10. **Legacy** — dynasties and family trees, heirlooms, a colony history book export,
    multi-generation Director titles, and a second settlement founded by an exodus.
