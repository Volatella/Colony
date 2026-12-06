# ✦ Providence

A colony simulation in the spirit of RimWorld — except you are **not** the colony's leader.
You are the **Director**: an unseen power over weather, fortune and catastrophe. The settlers
live entirely by their own will. They farm, build, hunt, cook, fall in love, quarrel, grieve,
bury their dead and pray. You cannot give them orders. You can only shape their world —
nurture it into a thriving town, test it with hardship, or bring it to ruin.

![Providence screenshot](docs/screenshot.png)

## Playing

**Play online:** <https://volatella.github.io/colony/> — rebuilt automatically on every push to
`main`. If a new version lands while you're playing, a banner offers to autosave and reload.

To run it locally instead: the game is plain HTML + JavaScript (ES modules), no build step. Serve the folder and open it:

```bash
python3 -m http.server 8080
```

then visit <http://localhost:8080>. (Opening `index.html` straight from disk won't work, because
browsers block ES modules on `file://`.)

**Controls:** drag or WASD to pan · mouse wheel to zoom · <kbd>Space</kbd> pause ·
<kbd>1</kbd>–<kbd>4</kbd> speed · click to inspect · <kbd>Esc</kbd> cancel a power ·
<kbd>Shift</kbd>+click to cast a power repeatedly · <kbd>F</kbd> follow the selected settler ·
<kbd>I</kbd> <kbd>C</kbd> <kbd>O</kbd> <kbd>T</kbd> <kbd>G</kbd> <kbd>L</kbd> switch side tabs · <kbd>M</kbd> mute · <kbd>?</kbd> help.

## What's simulated

- **Settlers** with traits, eight skills, needs (food, rest, recreation, temperature comfort),
  mood built from dozens of thoughts and memories, mental breaks (daze, binge, tantrums,
  arson, berserk rage, desertion), wounds, bleeding, disease and immunity.
- **Autonomous work**: a job system where each settler weighs firefighting, rescuing,
  doctoring, harvesting, building, burying, cooking, hunting, sowing, felling, mining,
  crafting, foraging and hauling against their own skills and needs.
- **A colony mind** that decides what to build next — stockpiles, campfires, huts,
  storehouses, kitchens, shrines, workshops, infirmaries, fields of grain and healroot.
- **Social life**: conversations, friendships, insults and brawls, romance, weddings,
  pregnancy, children who grow up, old age, mourning.
- **Living world**: seasons, a day/night cycle, weather, snow cover, temperature, crops that
  grow and freeze, wild trees and berry bushes, spreading fire, spoilage, deer, boar and
  wolves, raiders and trade caravans.
- **Faith and fear**: settlers react to your acts. Miracles build faith, wrath builds fear.
  Both feed your **Favor**, the power you spend. Shrines, prayer and prophets strengthen you.
- **Society**: backstories, an elected leader, worship gatherings that swell your Favor,
  seasonal feasts, and a fear-born cult of the Adversary that drains you and defiles shrines.
- **Commandments**: lay one standing law on the colony — Honour the Dead, Abstain from Flesh,
  Keep the Day of Rest, Show Mercy, Pray Each Day, Live in Peace. Kept, it builds faith;
  broken, it brings guilt.
- **Neighbours and war**: rival settlements and raider gangs that remember how they were
  treated. Envoys bring gifts or demand tribute, alliances send warriors to your aid, and
  raids are led by warlords. Settlers build watchtowers and barricades, craft bows, take
  prisoners and win them over. Raiders may carry off the fallen, who can be ransomed.
- **Technology**: settlers study at a Study through the Stone, Bronze and Iron Ages: hearths,
  fur parkas, fishing, hardy cabbages, bread, wells, taverns, smithies, iron, medicine, stone
  houses and crop rotation. The colony picks its own research, and you can guide its minds
  from the Tech tab.
- **Five lands** to settle: temperate forest, boreal tundra, arid steppe, fen and sea coast.
  Each has its own climate, wildlife and dangers.
- **Catastrophes**: floods that drown fields and leave rich silt, tornadoes, ash winters from
  distant eruptions, plague rats in the stores and locust swarms. Herds of deer and boar breed,
  migrate and can be hunted out, and wolves follow them.
- **Ruins and legends**: settlers search the ruins of an older age for relics (the Sun Idol,
  Star Chart, War Horn and others), treasure, or the guardians sleeping inside. The Great Bear
  and the Ash Wyrm roam the land, and slaying one is remembered for generations.
- **A Director who grows**: the greater powers (Resurrection, Earthquake, Summon Beast and
  others) unlock as you use each domain of Grace, Nature, Wrath and Fate. Faith milestones
  expand your Favor, and devout settlers raise temples and, in time, a Great Temple.
- **Scenarios and achievements**: play freely, or take on The Shepherd (twenty settlers in the
  Iron Age), Ascension (a Great Temple and fervent faith), The Adversary (ruin them without
  striking anyone down) or Exodus (three winters in the frozen north). Twenty-eight achievements
  carry over between games.
- **Husbandry and trade**: settlers tame wild goats and wolves. Penned goats and chickens give
  milk and eggs, breed in summer and need fodder in winter, and a tamed wolf becomes a guard
  dog. Flax is woven into cloth and sewn into fine clothes. A market stall sells surplus for
  silver on market day, and irrigation ditches and hardy millet let fields survive the
  drought.
- **Legacy**: everyone who ever lived is remembered. Families carry their names and renown
  down the generations. A renowned settler's spear or cloak becomes a named heirloom for
  their children. The Chronicle's History page tells each year as a story that you can
  export, and a crowded colony may split to found a daughter village.
- **Seas and rivers**: with Boatbuilding, settlers raise a dock on open water and build fishing
  boats. They sail to the deep fishing grounds, where the catch is far richer but the shoals thin
  when fished hard. Trade barges tie up at the dock, and with Navigation a lighthouse warns the
  boats of squalls and boats carry the market's goods to distant neighbours. Squalls can capsize
  a boat and leave its crew swimming for shore. On the coast, raiders come by longboat, and the
  Leviathan rises from the deep to hunt the boats.
- **The late game**: from the second year, the colony's story deepens.
  - In the Iron Age the settlers raise wonders, each with a lasting effect: a Great Library,
    a Great Granary, a Grand Hall, or a Great Beacon on the coast. You can inspire which one
    they build next.
  - Once three families each have two living members, their elders form a council of houses.
    It votes each season on commandments, war and peace, wonders, festivals and exodus. You can
    sway a vote. Bitter votes start feuds, and a marriage between the houses ends one.
  - Four seasonal festivals are kept each year. The anniversaries of your miracles become holy
    days.
  - Your great deeds become myths, told around the fire. They shape how each settler sees you,
    and you can dedicate a temple to one.
  - When a scenario is won, or after ten years, the chronicle closes with a scored epilogue.
- **A rival god**: from the second year, another power may come to contend for the colony. It
  is jealous, seductive or wrathful. It works its will with droughts, gifts, storms and plagues,
  wins followers among the doubting, and its followers raise it a dark shrine. You can answer
  each of its acts within the hour, at half the price, and everyone who sees the answer turns
  back to you. You can also strike its shrine, and the council can vote to tear it down. Starved
  of worship, it leaves. In the **Two Gods** scenario it is there from the first day.
- **Travellers**: from the second year, nomad bands follow the seasons across the land and pitch
  their tents by the water. They trade, and they watch. A full larder, a feast while they are
  camped, a god they know, a miracle, a kind council vote or a dream from you may persuade them
  to stay. Otherwise they move on, and their old fires leave the ground richer.
- **Walls that grow from need**: a colony that has known only peace never builds a wall. After
  raiders come twice, after one of its own is killed by raiders or wolves, or when the council
  votes for it, the settlers mark out a ring beyond their houses. They set gates where their
  feet already wear paths and raise the palisade a few stakes at a time, starting on the side
  the trouble came from. When they run short of wood or food, gaps are left. Raiders with no way
  in hack at the wall, and a breach is staked again. Once masonry is known, the most battered
  stretches are rebuilt in stone, and a wall that held becomes a tale.
- **Roads no one planned**: where the settlers' feet keep going, the grass wears away into a
  path, and where they stop it grows back. Once masonry is known, settlers with time on their
  hands lay flat stones along the busiest paths, so a road creeps out from the stores. Daughter
  villages send their folk back along the road every week or two, with news, gifts and
  reunions for families that parted.
- **Crafts found, not researched**: settlers remember what their hands have handled. A
  quarryman who has dug enough clay by the river, a fisher who hung her catch too near the fire,
  a forager stained red by the berries: each may stumble on a craft. Pottery, smoking, dyes,
  herb lore and, on the coast, shell trinkets. The chronicle names who found it.
- **Weather that travels**: rain and storms roll in from the edge of the world as fronts, drift
  across the land and pass over the colony, or miss it. Only the fields beneath a front are
  watered, lightning strikes only under storms, and a storm seen building on the horizon sends
  the settlers hurrying to bring the harvest in.
- **Map editor**: paint a land of your own in the Maps menu, with rivers, forests, hills and
  iron, and mark where the settlers land. Play it, download it, or share it in a world code.
- **Mods, scenarios and world codes**: the Mods menu installs JSON mods that add or change
  items, crops, buildings, creatures, lands, traits, technologies and scenarios. It checks each
  mod and says exactly what is wrong with a broken one. Two examples ship in `mods/`: Orchards
  and Hard winters. A scenario editor lets you set the land, settlers, goods, known
  technologies, forbidden powers, goals and a deadline. A world code, or a `#w=` link, lets a
  friend begin exactly the same world. Saves can be exported and imported as
  `.providence.json` files, and each one keeps the mods it was played with.
- **Sound and seasons**: procedural audio with no asset files (wind, rain, birdsong, crickets,
  and cues for births, deaths, raids and every power). Trees blossom, turn gold and lose their
  leaves, chimneys smoke on cold evenings and buildings rise from scaffolding.
- **Gentle onboarding**: hint cards appear the first time each system matters, and a help
  overlay (<kbd>?</kbd>) explains the controls.
- **51 Director powers** across Grace, Nature, Wrath and Fate — from Blessing, Manna and
  Resurrection to Meteor, Plague, Earthquake and Raiders, to Kindle Love, Sow Discord and Madness — and the
  diplomatic Peace Treaty, Call to Arms, Sow Enmity and Turn Coat, Revelation and Dark Age for knowledge, and Flood, Tornado, Eruption, Plague
  Rats, Locust Swarm, Summon Beast and Unearth Ruin, and Squall, Calm the Waters and Leviathan at sea.
- **Storytellers** (None, Gentle Muse, Balanced Fate, Cruel Ruin) that send events on their
  own, so the colony has a story even while you only watch. A sandbox mode gives unlimited Favor.

## Development

```bash
npm test          # headless simulation tests (Node 20+)
npm run soak      # balance soak: several seeds for 40 days
npm run smoke     # browser smoke test with Playwright: fails on any console error
```

A mod is a JSON object with an `id`, a `name` and any of the tables `items`, `techs`, `crops`,
`buildings`, `species`, `traits`, `biomes` and `scenarios`. A new id adds an entry; an existing
id changes only the fields given. See `mods/orchards.json`, and the `SCHEMA` in
`src/sim/mods.js` for every field a table accepts.

The simulation (`src/sim/`) has no DOM dependencies and runs headless; the browser layer is
in `src/ui/`. See [HANDOFF.md](HANDOFF.md) for the architecture and the content roadmap.
