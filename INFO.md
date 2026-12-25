# Survival Game

A multiplayer sandbox survival game in the browser, built with TypeScript, three.js, Geckos (WebRTC) and Vite. For now it
is the start of the game: players punch trees and bushes for what they drop and plant acorns, together in one world. The
factory (belts, extractors, chests) is built and simulated but put away for later.

## Run it

```sh
npm install
npm run dev
```

Open the address Vite prints (port `5173`). Type your name, then:

- **Create game**: a new world, with a name (no two worlds share one), a seed (empty for a random one), a **world size**
  (Small, Medium, Large, Extra large); the size is for **Play offline** too. Its name and six-letter code are at the top left; click
  them to copy an invite link (whoever opens it lands on Join game with the code filled in).
- **Load game**: the saved worlds that are not running. **Load** starts one again where it was left. **Export** downloads
  a world as a `.json` file, and **Import from file** adds one (under a new name if its own is taken). **Delete** removes
  a saved world for good, after asking (`DELETE /api/saves/<code>`; not one that is running).
- **Join game**: the worlds running now, by name, with who is in them; or one by its code.

**Saving.** The server keeps each world as a file, `<code>.json.gz` (gzipped JSON), in its saves folder (`SAVES_DIR`; else `saves` in `DATA_DIR`, the folder a host keeps for the game; else outside the project, so git never touches it:
`%APPDATA%\FactoryGame\saves` on Windows, `~/Library/Application Support/FactoryGame/saves` on a Mac,
`~/.local/share/factory-game/saves` elsewhere: `defaultSavesDir` in `apps/server/src/save-folder.ts`): every minute (`SAVE_EVERY_MS` in `apps/server/src/index.ts`), when the world closes (ten
minutes after the last player leaves), and when the server is stopped (Ctrl+C, or a host stopping it: SIGTERM). Restart the server and the world is
in Load game. A save holds the seed (the ground is worked out from it again), only what differs from what the seed
grows in each chunk (what was built, changed, or grown since, and the IDs of what the seed grew that is gone: the rest
is grown again on loading, with the same IDs, so a world nobody has changed much is a few KB; what the seed grows in
each chunk is worked out once and kept, `generatedOf` and `pristineOf` in the room's `chunk-growth.ts`, so a save, every minute,
only compares and takes a few milliseconds even with whole islands), the animals, and every
player who has played there, by name: come back with the same name and you are where you were,
with what you had. So two players in one game cannot share a name. The world names things in the data by number (an
item, a liquid, a crop, the recipe a station, the loom or the altar is on), so a save keeps the key of every number of
every such list (`keys`: `dataKeys` in `packages/shared/src/data-keys.ts`), and it still loads after the data changes:
each number is put back to the one with its key now (`remapsFrom` in the room's `save.ts`; which of a building's
numbers name what is its `refs` in `sim/entity.ts`). An item taken out of the game is dropped, and so is something stuck
in the ground that was one, and what is gone from what an item carries (a crucible's metal, a lunchbox's food); a recipe
taken out is let go of (the machine stops). Animals' stats are saved with their names, so it loads after a kind's stats
in its file are added to, taken from or put in another order. A work station saved while working stops on loading, as nobody is at it. Saves of one
world are written one after another, never two at once. Changing how the world grows
(`DEFAULT_PLANT_GENERATION`, or data the generator reads) changes the untouched parts of old saves when they load: the
server logs a warning for each chunk that grows differently than when it was saved. Exports are the same gzipped file;
imports take that or its unzipped JSON. The format is `packages/room/src/save.ts`; a save from another version of it
(`SAVE_VERSION`) is turned away. A save has shapes of its own for what is in its chunks and its links (`SavedEntity`:
a building's numbers and lists by name, its slots as `[item, count, carried]`; `SavedDrop`; `SavedLink`), written and
read only there, not the ones pages are sent (`EntityState`, `DropState`, `LinkState`): what is sent can change without
changing the saves, and the other way round.

**Singleplayer**: **Play offline** on the menu makes a world that runs in your own browser, on your own computer: the
game server's `GameRoom` runs in a Web Worker (`apps/client/src/net/local-server.worker.ts`), and the page talks to
it through the same messages and reliable streams as over the network (`connectLocal` in `net/connection.ts`), so it plays
exactly as a hosted game does. Nothing goes to a server (the page itself still has to be served, by `npm run dev` or
any static host of `npm run build`'s output), and nobody else can join. It is named by the **World name** above it
("Offline world" if that is empty). It is kept in the browser (IndexedDB: the same gzipped save as a hosted world's file,
`net/offline-worlds.ts`), saved as soon as it is made, every minute (`SAVE_EVERY_MS`, as on the server), when the page
goes into the background (it may be closed from there) and when you leave; **Load game** lists the worlds played
offline in this browser under the server's, to play again or delete. Clearing the site's data in the browser deletes
them. The worker ticks the room on the same timer as the hosted server (`startTicking` in the room's `tick-loop.ts`).

| Command | What it does |
| --- | --- |
| `npm run dev` | Client (Vite, port 5173) and server together, both reloading on changes |
| `npm run dev:client` / `npm run dev:server` | One side only |
| `npm test` | The tests in `tests/` |
| `npm run typecheck` | Type-checks the client and the server (and the shared code and the room with each), the tests and the benchmarks |
| `npm run lint` | ESLint over the code: its and typescript-eslint's recommended rules (`eslint.config.js`) |
| `npm run format` / `npm run format:check` | Prettier lays the code out (`.prettierrc.json`: no semicolons, single quotes, lines up to 160), or only checks it does; `data/`, `res/` and this file are left as they are written (`.prettierignore`) |
| `npm run build` | Builds the client into `apps/client/dist` and the server into `apps/server/dist` (no type-checking: that is `npm run typecheck`; Vite's memory is held to 256 MB of heap, for a host's limit) |
| `npm start` | Runs the built server (after `npm run build`), which serves the page too, on one port (see "Hosting") |
| `npm run bench` | The performance benchmarks of the server and the simulation (see "Performance") |
| `npm run bench:render` | The render benchmark, in a headless Chrome (see "Performance") |
| `npm run bench:profile -- <name>` | One benchmark with a CPU profile written to `bench/profiles` |
| `npm run fuzz -- <seed> <ticks> <loss> [--creatures] [--stats]` | Plays a room with a few scripted players over a lossy pretend network and prints a hash of where it ends up (`bench/fuzz.ts`; `--creatures` puts herds and monsters round them): the same for the same seed, so a change meant to change nothing can be checked against the hash from before it. `--stats` also counts what the creatures did (ticks hunting, fleeing, grazing, chasing, attacks, damage to players...), for a change that changes how they are run, where the hash cannot stay the same: over a few seeds those should come out about the same |
| `npm run browser:smoke` / `browser:work` / `browser:offline` / `browser:online` / `browser:fishing` / `browser:gear` | Plays the real page in a headless Chrome (`bench/browser/`): it starts and walks; a workbench and an altar fill their bars and finish; an offline world is kept and loads again; an online game over Geckos with no desyncs; a line is cast from the shore, a fish bites, and it is pulled in with the mouse (and to one side) and landed; the Gear panel is laid out as it should be, its character and pet each turned by a drag, and a chest's buttons are in their places |

Every text file is UTF-8 with LF line endings, in the repository and in the working copy (`.gitattributes`), and editors
are told so, and to indent with two spaces (`.editorconfig`). Comments are wrapped at 120 characters, by hand.

## Project structure

- `data/` holds the game's data as JSON, read by the shared code when it loads (each file by its own reader in
  `packages/shared/src`, all checking it the same way with `data-check.ts`), which stops with a message naming the
  entry if one is wrong, a misspelt field included. The dev server picks a change up on reload; restart the game server
  too, since it reads them once.
  - `items.json`: what every item is (its number is its place in the file, from 1: nothing to keep by hand): its key, name, picture (`icon`, under `res/`), what it puts down
    (`places`), its tool kind, its stack size, its `tags` (such as `seed` or `meat`), the crop a seed grows (`crop`),
    how hot a fuel burns and for how long (`fuel`), and buckets (`bucket`). Items tagged `organic` rot to compost.
    A metal's item (`metal`: the ingots, rods, plates and gears) has a base picture for its `icon`
    (`icons/materials/metals/ingot.png`, `rod.png`, `plate.png`, `gear.png`), drawn in the base palette (`base` in
    `res/icons/materials/metals/metals.json`: eight colours, each channel 0 or 255, one for each part of the shading),
    which the page paints in that metal's colours (`metals` in the same file) when a game starts: each base colour
    swapped for the metal's colour of the same part, anything else (the outline) left as it is (`metals.ts`,
    `prepareIcons` in `ui/icons.ts`). A new shape is one base picture, for every metal; a new metal is one palette.
    (`rod.png` was made from `bronze-rod.png` and `plate.png` from `copper-plate.png`, each of the metal's colours
    swapped back for the base colour of the same part: painted bronze and copper, they are those pictures exactly.)
  - The numbers to tune, each file by item key, beside others of their kind:
    - `weapons.json`: every weapon's `harvest` (and a shot's `ammo`), its plain attack (`attacks`, a list of one, with
      all its own numbers: damage, reach, arc or width, cooldown, windup, speed, lunge, lungeHit, endLag, knockback,
      swing; and, for one that chains, its weapon's `comboWindow` and its own `chain`), and what it does held down
      (`charged`); see the comment at the top of `packages/shared/src/weapons.ts` for what each means. `hand` is bare
      hands. At the top, `comboSteps`: how many steps the attack sequence of a weapon that chains has (1: none, as now).
    - `food.json`: what eating each food does: health back over a while (`regen`, health a second, for `seconds`),
      armour for a while (`armor`, for `seconds`: frostgrass soup), poison (`poison`, health lost a second, for
      `seconds`), or health back at once (`heals`: a potion, which goes in the potion slot; a mushroom); or, for one
      that hurts to eat (the truesight flesh), how much it hurts (`hurts`: it is not eaten if that would kill), whether
      it gives truesight (`truesight`), and how much more health its eater has at most for good (`maxHealth`, the
      truesight flesh's 25). Only what is eaten is in it (raw meat and raw chicken are not); what a fire cooks is in
      `machines.json`.
    - `armor.json`: each piece's slot (head, body, feet), `insulation` and `defense`.
  - `armor-sets.json`: the armour sets (`packages/shared/src/armor-sets.ts`): the `pieces` of each, and what wearing
    them all gives: `attack` (more damage with every attack), `health` (more health at most) and `healOnHit` (health
    back for every creature or player an attack hurts; no set has it now).
    A key there that is not an item, or a field that belongs in one of them left in `items.json`, stops the game at
    start-up with a message saying which.
  - `stations.json`: what the player makes by hand (`"player"`: the first tools, and the stump), and what the work
    stations make: the stump, the workbench, the carpenter's bench, the pottery station, the anvil and the alchemy table
    (`stations.ts`; nothing else goes in it: a name that is not a station stops the game at start-up). A station's own
    `"tool"` (the anvil's `"hammer"`) is a tool every one of its recipes needs (but one that says `"tool": false`).
    For each recipe: what it takes, the tool it needs, what it makes, how long it takes (`seconds`), and its category
    in the list.
  - `machines.json`: what every other building that works does (`packages/shared/src/machine-data.ts` lists the names
    it may have, and which file reads each). `"fire"` is what a
    campfire cooks, at what heat, for how long; `"oven"` is a station of its own, `{ "includes": ["fire"], "recipes":
    [...] }`: its own recipes (dough into bread) and everything a campfire cooks besides; `"kiln"` likewise; each fire's `speed` is how much quicker it is at what it includes (as
    a work station's is), not at its own; the kiln has its own
    (unfired crucibles and ingot molds fired) and `"includes": ["bricks"]` (the firing of bricks). `"bricks"` is how unfired bricks fire in a stack, `"crucible"` what
    melts in a crucible and how, and `"casting"` an ingot mold's timings (see "The workshop"); `"heater"` how many times
    as long fuel lasts in a bronze heater (`fuelLasts`), `"boiler"` how a boiler boils (the heat it needs, how long a
    bucket takes, and how many buckets of water and of steam it holds), `"loom"` the mechanical loom's recipes and how
    much steam it holds, `"well"` how often a well gives the pipes a bucket of water (see "Pipes"), `"barrel"` and
    `"rack"` what a barrel and a drying rack make, `"altar"` the rituals and `"lunchbox"` the lunchbox.
  - `crops.json`: what grows in farmland (wheat, frostgrass, sunflowers): its seed, how long it takes (in random ticks,
    about 11 seconds each; tenths allowed), what breaking it when grown gives, and whether it is only sown where snow lies (`snow`:
    frostgrass).
  - `plants.json`: how long the wild plants take to grow, in random ticks (`packages/shared/src/plants.ts`): a sapling
    into a tree, a berry sprout into a berry bush, a young cactus into a cactus, a young palm into a palm tree (each its
    `growTicks`), and a clump of
    mushrooms another bulb (`growTicksPerBulb`, up to `bulbs`); and how many times as fast a crop grows in a watered or
    a composted plot (`farmland`).
  - `pets.json`: the pets (`packages/shared/src/pets.ts`, the room's `pets.ts`): each by its item's key, whether it
    flies, its speed, size, how it fights (`style`, and a stalker's `stalk`), its damage, `cooldown`, `reach`,
    `knockback` and `poison`, and how it keeps to its owner (`wander`, `catchUp`, `fastest`, `range`, `leash`, `teleport`, `stuck`; see "Pets").
  - `mobs/`: every creature but the pets and the bugs, a file each, named by its kind (`mobs/wolf.json`), read by
    `packages/shared/src/mobs.ts` (the comment at its top says what goes in a file; `mob-files.ts` lists the files, as
    the page cannot list a folder: a test fails for one in the folder that is not listed). Every one has its hp, armour,
    speed, size, how hard it is to push about (`mass`) and what it drops. An **animal** (its file has `life`) has what it
    eats from a feed trough, its herd size (or that it lives alone: `solitary`), its milk and eggs, the cobwebs a spider
    spins (`webs`), how a hostile one hunts (`hunt`, and a scarab's `roll`) or its bulls guard the herd (`guard`), and
    its stats (see "Animals"). A **monster** (its file has `attack`: the skeletons and skeleton archers, the frost lich
    and its wisps, goblins, goblin archers and shamans, mummies, dust elementals, the golem, and bees and their queens)
    has how far it notices a player and chases one, and its attack (see "Monsters"; each kind of attack is read by
    `mob-attacks.ts`). The frost lich's attack is its spells: how often it casts, and each spell's radius, damage, timing and counts (see the comment
    at the top of `packages/shared/src/monsters.ts`).
  - `buildings.json`: how many hit points each building has (`{ "tree": { "hp": 30 }, ... }`), counted in a weapon's
    `harvest` (an axe's is 3, so 6 hp is two hits): every plant, rock and building that is hit, but saplings, berry
    sprouts and loose flint, which always take one (`HP_FROM_DATA` in `packages/shared/src/buildings.ts`). Each one
    must be there, and nothing else.
  - `bees.json`: the bees' colonies (`packages/shared/src/bees.ts`): how many workers a wild hive has, how far and how
    often they forage, how long they gather, how much honey a hive holds, how
    far a queen looks for a new home, how far smoke reaches, and how many come out at each hit (see "Bees").
  - `bugs.json`: the spade and the bugs (`packages/shared/src/bugs.ts`): how far a spade reaches (`spadeReach`, tiles),
    how long a bug stays before it goes (`despawnSeconds`), each bug's `bait`, `speed` (tiles a second) and `size`
    (tiles long), and what digging turns up where (`digs`: by `"sand"` or a biome's key, each bug with its `chance`;
    see "Spades and bugs").
  - `fishing.json`: fishing (`packages/shared/src/fishing.ts`; see "Fishing"): the water's `friction`, the `cone` a fish
    swims off in, how near a fish is landed (`landReach`), how much more a fish swimming against the pull counts
    (`against`), how long a bite takes (`biteSeconds`) and how bait speeds it and brings the better fish (`bait`), each
    rod (`rods`, by its item: its `castDistance`, `lineLength`, `snapTension`, `pull`, `tensionPerSecond` and
    `easePerSecond`), and each fish (`fish`, by its item: its `water`, `chance`, whether it is the `better` catch, its
    `strength`, `burstSeconds`, `waitSeconds` and `mass`).
  - `drops.json`: what trees, bushes, rocks, grass, saplings and sprouts drop, and on the far islands clay, copper and
    tin rocks, sand, cacti, sunflowers and cobwebs, wild frostgrass at the skeletons' camps, and what keeps each camp (a skeletons' statue,
    a goblins' lean-to, a mummies' tomb: nothing, for now) (each item `min` to `max`, and a
    `chance` in percent if it is not always), and how many punches knock a stick loose (`packages/shared/src/drops-data.ts`).
  - `world-gen.json`: how the world grows (`packages/shared/src/world-gen-data.ts`): how much grows (trees, bushes,
    rocks, grass, flint), the cells the patches are laid out over, the ponds (how often, how big), where the skeletons'
    camps grow (`camps`) and the way into the dungeon; where the pyramid stands in the desert (`pyramid`); the
    mushrooms in the forest (`forest`); what grows on the meadow (`meadow`: its rivers, clay,
    sunflowers, grass and hives) and the desert (`desert`: cacti, pockets of sand), and where the goblins' camps
    (`goblinCamps`) and the mummies' tombs (`tombs`) grow. A save keeps the plant numbers it was made with; the rest
    changes old worlds' untouched ground too.
  - `camps.json`: what keeps each kind of camp (`packages/shared/src/camps.ts`), by what keeps it (`skeleton-camp`,
    `goblin-camp`, `tomb`): its `monsters` (each `kind` of monster, `min` to `max` of it, picked for each camp by
    the seed and where it is; the first kind's stand round the camp and the others' between them), how soon one killed
    comes back (`respawnSeconds`), how far round the fire they patrol (`patrolRadius`), the `rocks` by it (their
    `kind` and `count`, at most 8), and how many patches of `frostgrass` grow wild by it (on the spots its rocks
    leave: the two together at most 8; picked, they do not come back). Any monster can keep any camp. Its rocks grow with the world, so
    changing them changes old worlds' untouched ground too.
- `packages/shared` is everything the server and the client must agree on (the package `@factory/shared`, which they
  import by that name: everything is in its `index.ts`, but the checks of what a page sends, `@factory/shared/protocol-schemas`,
  so the page's bundle has no validation library; the server's and the benchmarks' builds bundle it, and the room, and
  leave the npm packages out, `--external`): the deterministic factory simulation
  (`src/sim/`), the items and buildings, inventories (`inventory.ts`, with the slot helpers the machines are built on:
  `countIn`, `takeIn`, `fitsIn`, `putIn`), the stations (`stations.ts`, `machines.ts`), steam (`steam.ts`: the boiler and the
  loom), the pipes' ends (`pipes.ts`), weapons (`weapons.ts`), the
  cold (`cold.ts`), world generation, the dungeon's layout (`dungeon.ts`), player movement, the commands, and the
  protocol. The stump and the workbench are one kind of machine, a station (`StationEntity`, `isStation`), laid out by
  `STATION_LAYOUT`; a station's recipes can take in another's (`includes` in `stations.json`: the workbench makes
  everything the stump does). A world (`sim/factory-world.ts`) finds its buildings by kind (`ofKind`, kept by
  `sim/kind-index.ts`); `tile-facts.ts` keeps what never changes about a tile (its island, whether it is water).
- `packages/room` is the game room (the package `@factory/room`, which the server, the page and the tests import by
  that name: everything is in its `index.ts`): one `GameRoom` per game (`game-room.ts`), which runs the authoritative
  world and decides what each client is sent. The hosted server runs rooms, and the page runs one in a Web Worker for a
  singleplayer world, so a room touches neither the disk nor the network (it is handed each player's `PlayerTransport`,
  and gives and takes a save as data). The room is the tick's order and the wiring (the contexts it hands each part); its parts keep their own state: `server-player.ts` (a player
  as the server keeps them: what the rules work on, `PlayerState`, which a command's context has too; their page, `page`;
  and their movement inputs, `input`), `chunk-sync.ts` (which pages simulate which chunks, and what they are sent of them and of
  the creatures near them: `CreatureNews`),
  `chunk-growth.ts` (a chunk's first growth, and how it differs from it now, for saving), `wild-growth.ts` (grass,
  berries, clay and sand coming back), `server-machines.ts` (the buildings the server alone runs: the work stations and
  the altars), `tick-loop.ts` (the ticks on time, for the server's rooms and an offline world's alike), `upkeep.ts` (what the server does to buildings by itself: healing, lent tools coming back),
  `player-moves.ts` (walking, flying and rafts), `warps.ts` (waystones) and
  `digging.ts` (the spade). What the room hands each part (its context) is made once, in `room-contexts.ts`, out of
  what the room lends them (`RoomParts`, which says in one place what every part needs of it). `commands.ts` runs the
  players' commands (`runCommand`; the few the room runs itself, what is held, respawning, the pet, flying and the room's
  settings, are its `RoomCommand`s), each with what `command-context.ts` hands it; what a building does when it is used
  (`use`, `work`, a machine's buttons, a bucket poured on it) is that kind's rule in `building-rules.ts`; and these carry them out: `hits.ts`
  what a hit does to a plant, a rock or a building, `drops.ts` where what drops lands, `food.ts` eating (and the
  lunchbox), `metalwork.ts` the crucible and the ingot mold, `rituals.ts` an altar's rituals started and stopped, and the
  animals', rafts' and combat's own; `combat.ts` the attacks and everything that flies; `rafts.ts` the rafts on the water; `mobs.ts` the mobs, every creature but
  the pets and the bugs, as one set (`Mobs`, one ID each; what one is, its slots for what it does, is `mob.ts`), and
  what they do by kind: `animals.ts` the animals (in three parts: their life with their herd, `herd-life.ts`, hunting,
  `animal-hunting.ts`, and ropes, `animal-ropes.ts`) and `monsters.ts` the monsters, each lent the set (`MobStore`) and
  going through its own kind; they find their way about with `steering.ts`, and hunt players as every hunter does (`hunting.ts`: looking round for them, calling others onto them, the wound-up blow),
  each kind by its own rules; `bees.ts` the bees' colonies; `dungeons.ts` the dungeons' copies, and `frost-lich.ts` and `golem.ts` the
  boss fights; `pipes.ts` the pipes' networks (see "The pipes' networks"). What every set of creatures has in common (the mobs', the pets', the bugs') is `creatures.ts`'s `CreatureSet`: keeping them by ID
  and by chunk, where each was on the last few ticks (`PositionHistory`, which also keeps the players', so an attack is
  judged against where its player saw them), taking a blow (knockback, stun), and looking round for players
  (`WATCH_EVERY`, `nearestPlayer`). A new kind of creature extends it, and one that hunts uses `hunting.ts`.
  What the tests and `bench/` reach into a room for is its `testing` (typed, so a change that breaks one breaks it
  where it compiles).
  `save.ts` reads and writes saves, putting their numbers right as they load, by key (`remapsFrom`: see "Saving").
- `apps/server` is the hosted game server (`index.ts`): a small HTTP API to make, find, load, export and import
  worlds, the Geckos connections the games are played over, the timer every room ticks on, saving the running worlds
  every minute, and the saves folder on disk (`save-folder.ts`).
- `apps/client` is the page:
  - `main.ts` shows the main menu and starts a game. The game is its own chunk of the bundle (as is three.js), loaded
    when a game starts (and fetched a second after the menu shows), so the menu comes up quickly.
  - `game.ts` runs one game: it makes the connection, the page's copy of the factory and the parts of a game (`game/`),
    ties the server's messages and the player's input to them, and each frame gathers what they would draw and hands it
    on; it draws nothing itself. Each thing in it is made before what uses it (an element made over the others whose
    handlers need the parts of the game is made later into its place: `placeFor`), and nothing that calls into them starts
    until all of it is made: the connection (`connection.start`, handed what it hands on to), the frames and the timeout
    come last. What it ties together is in `game/`: the parts made (`parts.ts`), what the server tells of handed to
    the part it is for (`news.ts`), each frame (`frame-loop.ts`) and what the panels do (`panel-actions.ts`). The parts share `game/context.ts`'s `Game`: the world and the connection, the
    players and the creatures near, what the server has said (`Session`), the hotbar slot picked (`Selection`), what
    is open (`OpenPanel`, one thing at a time) and the mouse (`Pointer`). Each part keeps its own state, takes in what
    the server tells of it, and works out its share of a frame: `attacks.ts` the player's attacks (charging, lunges)
    and everyone's swings; `use.ts` the right button (opening, putting down, tying, pouring metal) and eating;
    `crafting.ts` and `crucible.ts` making things; `waystones.ts` travelling; `mobs.ts` the mobs near
    (one set of tracks, `mobTracks`), each heard and drawn by `animals.ts` or `monsters.ts` (`ropes.ts` what they are
    tied to); `shots.ts` what flies; `effects.ts` sparks, damage numbers,
    the enemies' red marks and bursting clouds; `traps.ts` the dungeon's spike traps; `players.ts` the players;
    `building-views.ts` the buildings and what lies on the ground; `footsteps.ts`; `overlay.ts` what is drawn
    over the ground for the player's hand; `page-ui.ts` the page's elements (the hotbar, the panels, the map, a boss's
    health); `controls.ts` the mouse and the keys; and `debug.ts` the debug view (F3). Beside the parts are what they
    work out what to draw and play with: `attack-shapes.ts` (what an attack covers, and the arms' pose as it is made),
    `attack-feedback.ts` (how a hit sounds and sparks, by what it hits), `clouds.ts` (soft clouds: frost, poison,
    dust, a blizzard), `ground-marks.ts` (the shapes painted on the ground: the lich's spells, the debug view's
    hitboxes; a skeleton's attacks and your own charging show nothing on the ground), `light-tracker.ts` (the light of
    fires and torches round the player, for the night) and `machine-views.ts` (what each machine's panel shows).
  - `net/` is everything between the server and the parts of a game. `factory-mirror.ts` is the page's copy of the factory, simulated from the server's log (see "Networking"); what
    is not simulated it hands on as it arrives, each event to its handler by its kind (`NowHandlers`), the creatures'
    news put together whole first (`onCreature`, which `game.ts` hands each kind's part: `creatureParts`).
    `local-player.ts` predicts the player's own movement, `remote-players.ts` smooths the others,
    `creature-tracks.ts` keeps the animals and the monsters near the player (where each has been, which way it faces,
    when it was hurt, and those falling over), `prediction.ts` draws what the player has asked for before the server
    answers, `tick-clock.ts` keeps time with the server, and `connection.ts` is the connection: a Geckos channel, or the
    Web Worker of a singleplayer world (`local-server.worker.ts`), behind the same reliable streams;
    `lag-simulator.ts` makes the network worse on purpose for trying the netcode (see "Testing the netcode"), and
    `desync-diff.ts` shows how a chunk that went wrong differs from the server's (development builds).
  - `audio/` plays the sounds (`sounds.ts`); `creature-sounds.ts` is the sound each kind of creature makes when it is hurt
    (every kind must have one: the tests check).
  - `camera.ts` is the camera's tuning (its zoom and its angle), `settings.ts` the player's settings (the keys and how
    loud), and `input.ts` the keys held down.
  - The world is drawn in 3D with three.js (`render3d/`), handed a plain `WorldFrame` (`render3d/frame.ts`) each frame;
    it knows nothing of the network or the simulation. It is seen from the south at an angle through an orthographic
    camera, with the grid square to the screen (north is up). Every model is built in code from simple low-poly shapes
    in `render3d/models/` (one function per thing: the caveman, trees, bushes, rocks, grass, each building, the
    animals and monsters, arrows; a file for each kind of thing, `parts.ts` what they are all built of, and all of them
    in `render3d/models.ts` as one `models` to import); `ground-colors.ts` paints each chunk's ground; `ground.ts` lays it down, with the
    sea's surf and the dungeon's walls; `fog.ts` the fog over the far islands (for a player without truesight), `fog-depth.ts` how far into it each tile is (for the fog and the ground under it alike); `paint.ts` paints the indicators and tile frames onto the ground and makes the
    words; `three-view.ts` puts it together (the renderer, the camera, sunlight and shadows, picking what is under the
    mouse), and `world-scene.ts` is what is in the scene, keeping each thing's model from frame to frame by its ID and
    reusing the effects (sparks, numbers, bars) with `reuse.ts`; `creature-poses.ts` makes and poses the animals,
    monsters and pets (their gaits, bites, rolls and attacks), `player-pose.ts` the players (walking, dressed, holding
    and swinging what they hold), and `tints.ts` lights a model up red when hurt, or makes a ghost of what is about to be
    put down; `ritual-timeline.ts` says when each part of an altar's ritual is drawn. Items on the ground use their
    icons. `bake.ts` makes each building's and creature's model as few meshes as it can be
    (see "Performance").
  - `frame-timer.ts` times each part of a frame for the debug view; `render-bench.ts` (with `render-bench.html`) is
    the render benchmark.
  - `ui/` is the page's own elements over the canvas: the menu, the inventory and station panels, the hotbar (with
    health), the top bar and its messages, the list of who is playing, the map (`map-view.ts`),
    the Escape menu and the debug text. `icons.ts` gives every item its picture; `overlay-canvas.ts` is the canvas an
    effect over the whole screen is drawn on (the snow's haze, the frost); `liquids.ts` gives each liquid its colour
    wherever it is shown (in a barrel, on a panel's gauge).
- `res/` holds the item icons and sounds (see "Art" and "Sound").
- `tests/` runs with `node:test` through `tsx`. `helpers.ts` wires a real `GameRoom` to real `FactoryMirror` clients
  through the same reliable stream the page uses, over a pretend network that can lose and shuffle messages. A test
  reads its numbers (hit points, drops, recipes) from the data, so changing `data/` does not break it. Tests play by
  the game's own rules: a room's options only say what its world has in it (`plants`, `animals`, `wildAnimals` in
  `GameRoomOptions`: an empty plain to build on, or a world with only the creatures a test puts down), and what a hit
  knocks loose lands on the ground, to be picked up as a player does (`TestClient.gather`).
- `bench/` measures how fast it all is (see "Performance"), and holds the checks of a whole game: the fuzzer
  (`fuzz.ts`) and the browser checks (`browser/`; see the commands above).

## The world

The world is a chain of **biomes**, one per step of the game, each an **island** of its own in a sea that goes on
every way (`packages/shared/src/terrain.ts`; the numbers are `islands` in `data/world-gen.json`): the forest, the
mountains, the meadow and the desert. The mountains lie the way the seed picks from the forest; after them the chain
curves round: the meadow lies 70° round from the way the chain was going (from the forest to the mountains), to one
side or the other (the seed's: `curveSide`), and the desert 45° round from the way from the mountains to the meadow,
the same side (each biome's `turn` in `BIOMES`). The meadow is as far from the mountains (middle to middle) as the
mountains are from the forest, so that crossing is a raft's, over the shallows; the desert is not over the sea but one
land with the meadow (`joins` in `BIOMES`): its middle is their two radii less `JOIN_OVERLAP_PERCENT` (25%) from the
meadow's, so they overlap well, and their coasts wander freely where they meet, so the noise shapes the land there and
where the meadow gives way to the desert (each tile is the biome it is deeper inside). The meadow and the desert are as
big as the mountains (`radiusPercent` 95). Each is a rough
disc round a middle, its radius set by the world size (`WORLD_SIZES`) and its coast pushed in and out by noise, as
ragged in every world (`bumpiness` 60: up to `MAX_BUMP_PERCENT` of the radius at 100). Each island (but the
desert) lies a short way over the sea from the one before it: on the side facing its neighbour (within 30° of the line between their middles,
easing off to 70°) its coast still wiggles and has bays, but reaches out at most `facingBump` tiles past its radius
(`wanderAt`), and the islands are placed far enough apart (`gap` more than both of those) that the two coasts can
never meet, however the noise falls. So the only way over is by raft: the narrowest crossing is usually 10 to 12
tiles (6 at the least, 30 or so at the most). Islands not next to each other in the chain keep at least `OCEAN_GAP`
tiles of sea between them. The sea is water: nobody walks into it. The order and each biome's size, temperature and
what grows back in it are `BIOMES`.

The sea is pale on the **shelf** by the land, out to about `shelf` tiles (6; give or take a little, so its edge
wanders), further on a side facing the next island (up to `shelfFacing` more, the more squarely it faces it), and
all the way across between two neighbours: a band of shallows about `shelfJoin` tiles each side of the line between
their middles, wandering a little (`shelfWidthAt`), so the pale water shows which way to go. Which tiles are shelf is
worked out in one place (`isShelf`, in `packages/shared/src/coast.ts`: the distance to land against that width, its
edge wandering by the same noise everywhere), and the ground's picture, the map and a raft's speed all use it, so they
agree to the tile. Beyond is the dark
**deep ocean**, which slows a raft (see Raft). There is nothing out in it, as far as anyone could sail: the world is
`WORLD_RADIUS_CHUNKS` (1000) chunks out each way, 32,000 tiles. The forest has sand beaches; the mountains' rock runs straight down into the
water. Ponds never form within `POND_SHORE` tiles of the sea (`world-gen.ts`).

The ground is drawn as a picture of each chunk (`apps/client/src/render3d/ground-colors.ts`), 8 pixels to a tile and
drawn with its pixels sharp (no filtering), as pixel art. Every tile is drawn as what it is, edge to edge, with nothing
softened or blended across the edges between tiles: sea or land, forest or mountain, a beach tile, a pond tile, shelf or
deep ocean. Water is flat and all of one depth: the shelf one pale colour and the deep ocean one dark colour, a hard line
between them.
Within a land tile the colour varies in patches of grass and rock and a pixel grain. In the mountains it is snow or rock,
never a mix, a whole tile at a time: snow lies where the air makes it cold enough, and the line between them runs along
the tiles' edges (`isSnowAt`, in `ground-colors.ts`, which the map uses too), wandering
`SNOW_LINE_WANDER` degrees either way of where the air alone would put it, in big tongues and bays, and is bumpy along
its length (`SNOW_BUMPS`). The land is level everywhere; only the water lies lower.

**Water** lies a little below the ground (`WATER_DEPTH` in `apps/client/src/render3d/ground.ts`), set into it with a
bank down to it: earth by a pond, sand by the forest's sea, rock in the mountains. The water itself is flat colour: a pond
one blue, the sea one pale blue over the shelf and one dark blue over the deep.

**Surf**: waves of white foam roll in over the sea near the land and break on it, a wash of froth thinning away after
each, one every `SURF_PERIOD` seconds, a little sooner or later along the shore, out to `SURF_REACH` tiles
(`ground.ts`). They are drawn in pixels the size of the ground's.

- **Forest** (round the spawn): trees, berry bushes, grass and flint; chickens and deer. The trees are thick at the
  forest's heart (`forestDensity` in `data/world-gen.json`), a few between (`treeScatter`), and each is drawn 1.4
  times as big as it was (`TREE_SIZE` in `models/plants.ts`), its canopy over its tile's edges (only its trunk is in the way). (It had ponds; no biome
  has them now, `ponds` in BIOMES in `terrain.ts`, but the code is kept for a biome to come. Fresh water is from a
  well.)
- **Mountains** (an island a short way over the sea from the forest: take a raft): rocks, thick on the ground; wolves; skeletons'
  camps; the way into the dungeon; and the cold. It is
  mild where they meet the forest and colder the further in you go (`temperature` in `BIOMES`: 12°C at the edge to
  −58°C at the far side, bent by `curve` so the cold is deep in; the first half or so is out of the snow; it is about
  −35°C, deadly, at the way into the dungeon).

- **Meadow** (the third island, under fog: see below): a brighter grass, with flowers in it; grass, patches of
  **sunflowers**, **beehives** (see "Bees") and no rocks (its only stone is the goblins' camps' metal); and **rivers**
  (`rivers` of them, `riverWidth` wide), each from inland, a fifth to a third of the way out, winding down to the sea
  (whole numbers only, so every page has them where the server does: `layRivers` in `world-gen.ts`). A river is fresh
  water like a pond: nobody walks into it, nothing grows on it, a bucket fills there and a raft floats on it; they set
  off evenly round the island and start inland, so the land is one piece round their heads. **Clay** lies on some of the
  tiles along their banks (`clayChance`); dug up, it comes back on the same spot slowly, about 10 minutes after it is
  gone, once nothing stands there (its `regrows` in `buildings.ts`, `regrowSpots` in the room's `wild-growth.ts`, which does the
  desert's sand the same way; when it went is not
  saved, so after a restart what is gone comes back 10 minutes on). Cows live here, and the **goblins' camps** are here, with the meadow's only
  **tin rocks** (see "Goblins' camps"). Grass grows back as in the forest.
- **Desert** (the fourth, joined to the meadow, under fog too): sand all over (`ground` "sand" in `BIOMES`; every tile of it
  `isSandAt`), in drifts; **cacti** and **pockets of sand** (patches of sand to break); **palm trees** here and there near
  its shore (`palmScatter`, 40 in every 1000 tiles within `palmShore`, 4 tiles, of the sea, never two side by side:
  `desertPlantAt` in `world-gen.ts`; about 50 to 60 on a medium world); **spiders** and **scarabs**; the
  **mummies' tombs**, with the desert's only **copper rocks** (see "Mummies' tombs"); and the **pyramid** (see "The pyramid").

**The fog.** The meadow and the desert (`fogged` in `BIOMES`, `isFoggedAt`) are shrouded in fog until a player eats a
**truesight flesh** (an altar ritual: see Altar). Until then, for them: each island is under a wall of white fog
standing over all of it and 9 tiles out to sea round it (`FOG_REACH` in `render3d/fog-depth.ts`), a few tiles high
(`render3d/fog.ts`): four sheets of mist one over another, together thick enough that the island cannot be made out
though a little shows through, each swirling in soft, simple shapes at its own pace, its edge thin, wispy and
billowing in and out. They can sail into it, and it parts in a small pocket round them, round as the camera sees it
(`CLEAR_RADIUS`), its rim ragged with quicker wisps, some still blowing through, so they still see themselves and
their raft. Under it the island's ground is painted as fog, banks and rivers and all (`ground-colors.ts`), and the sea
fades smoothly into one pale colour as the fog thickens, paler still near the island, with no surf breaking on its
coast (`seaUnderFog` in `ground.ts`), so nothing of the coast shows through; and nothing on the islands is drawn (no plants, animals, monsters, other players or what lies on the ground: `inFog` in
`game.ts`), nor can it be used; the map shows them as fog with nothing on them, and no goblins' camps or mummies' tombs; and they cannot
set foot on them: the island's land is as solid as a wall to them, stepping off a raft too
(`solidFor` in the room's `player-moves.ts`, and the page's own player alike), and a waystone there cannot be travelled to
("fogged"). Eaten, a truesight flesh lifts the fog for that player, for good (it is kept in their save: `truesight`;
the server tells their page with `sight` in the log when they eat it and whenever they join): it is each player's own.

**The cold** (`terrain.ts`, `cold.ts`). A player's **body** has a temperature of its own (it starts at
`BODY_NORMAL`), which drifts towards the temperature round them: the air's, plus `INSULATION_WARMTH` (about 13°) for each
level of **insulation** they wear (each piece of armour's own `insulation`, added together: 1 a piece for the leather,
bone and bronze armour, 2 and more for later sets). Three levels keep the body at 0°C in the frost lich's hall when
its fight starts (−40°C): not slowed, until the hall grows colder.
It cools by `BODY_COOLING` degrees a second plus `BODY_COOLING_GAP` percent of how much colder it is round them (so
the bitter cold gets in within seconds), and warms likewise (`BODY_WARMING`). Within `CAMPFIRE_WARMTH_RADIUS` tiles of
a lit **campfire** it warms towards that `CAMPFIRE_WARMTH` degrees warmer, and never less than `CAMPFIRE_COMFORT`: you
can always warm up by a fire. It is the body, not the air, that counts: below `COLD_AT` (0°C) you slow down, more and
more the colder you get, to `FREEZING_SPEED_PERCENT` at `DEADLY_COLD_AT` (−25°C) (`coldSpeedPercent`); below that you
lose `COLD_DAMAGE` (6) every `COLD_DAMAGE_EVERY` ticks (2 seconds), and no armour stops it. Nothing shows the body's
temperature or the insulation worn (only each armour piece's tip says its insulation): a player learns what their armour
is worth by how fast the cold gets to them. That is seen: as your body cools, **frost** creeps
in over the edges of the view, rime and ferns of ice reaching further in the colder you are, until in deadly cold only a
small clear patch is left in the middle and the ice throbs (`frost-view.ts`, `frostOf`). **Snow** falls in the world in
cold air: flakes in the air over the ground, falling to it and blown along by the wind, as heavy as it is cold where
each falls (`snowIntensity`: none at `SNOW_STARTS_AT`, a full snowstorm in the coldest air anywhere, the mountains' far
side, evenly between), so the snowline shows from outside it: near the warm a few flakes drifting slowly down, deeper
in thicker, falling faster and blown harder, and at the coldest whipped about in a dense storm. How many there are
follows how heavy it is over the ground in view,
hidden behind what stands in front of them, dimmed at night, and melting away where they land (`render3d/snowfall.ts`).
Each is a six-armed crystal, every one a little different (its arms, its side branches, its middle, how bright) and
turning slowly as it falls; one too small to show that is a dot. And a white haze closes in over the edges of the view
as heavy as the snow where you stand, to a near whiteout, as dark as the snow at night (`snowstorm-view.ts`). No snow
falls in the dungeons, but for the frost lich's rooms while it is fought: their air grows colder and colder (see the
frost lich), and it snows there on a scale of its own: none as the fight starts, then heavier as the air grows colder, to a full
snowstorm once it is as cold as the coldest air anywhere (`hallSnowIntensity`; at a degree every 6 s, about two
minutes in) (the server sends the air's
temperature there, `hallAir` in the state message). The server keeps each body's temperature and sends it
with the player's health (in tenths of a degree); the page slows its player by it the same way.

**Armour** goes in the three armour slots in the Gear panel (head, body, feet): click a piece to put it on or take it
off, or drag it. Each piece has an `insulation` (see "The cold") and a `defense` (`armor.json`):
every hit on you does the sum of your armour's defense less, but always at least 1 (`damageAfterArmor`: a hit of 15
through 10 armour does 5). The cold, and the frost lich's blizzard, go straight through armour. Made at the workbench:
**leather armor** (defense 4) and **leather boots** (2), of leather and fiber, and the **wolf helmet** (4; leather,
fiber and wolf fangs): insulation 1 each, so the three together are enough to stay in the ice crypt (−40°C) without
slowing. The **bone armour** (a **bone helmet**, **bone chestplate** and **bone greaves**: defense 8, 10 and 6;
insulation 1 each) is made at the altar, each piece from bones, leather, a lich core and blood (see "Altar").
Worn, after its icons, the bones lead and the leather (dark, nearly grey) only holds them on: a horned beast's skull
over a cap, the horns sweeping up and darkening to their points; a square ribcage right round the body (its ribs
across the front, down the sides and round the back to the spine, a breastbone), collarbones, a shoulder blade over
each shoulder with a row of bones along its top, a bone down the front of each upper arm and forearm, and a skirt of
bone plates on a thin belt; and shaped boots (a round toe) whose leather goes on up round the whole shin to the knee,
solid all round (wider than the leg, square as it is, so none of it shows through) with a darker rolled top, with a
bone toecap, plates down the top of the foot and strips along its sides, and up each shin a bone plate with splints
and a kneecap, strapped on.
The **bronze armour** (a **bronze helmet**, **bronze plate armor** and **bronze boots**: defense 8, 11 and 6;
insulation 1 each) is made at the anvil, each piece from bronze plates, leather and sheets (see "The
workshop"). Worn, after its icons: a bronze bowl over the head, a darker band at the brow, cheek guards down either side
of the face and a guard over the back of the neck, and a crest of blue horsehair over the top from the brow to the
neck; a bronze cuirass right round the body, paler on the chest, a great round pauldron over each shoulder, a leather
belt with a bronze buckle and a skirt of bronze plates, and a bronze band round each upper arm; and bronze boots with a
darker rim, a greave of bronze up the front of each shin. Each piece also takes **tempered scarab shells** (4 for the
helmet, 5 for the plate armor, 3 for the boots; see "The workshop"). Worn whole it is a set (below).

**Armour sets** (`data/armor-sets.json`, `packages/shared/src/armor-sets.ts`): wearing every piece of a set gives its
bonus on top of what the pieces give by themselves:
- **Leather** (the leather armor, leather boots and the wolf helmet): every attack does 3 more damage, whatever it is
  made with.
- **Bone** (the bone helmet, chestplate and greaves): 25 more health at most.
- **Bronze** (the bronze helmet, plate armor and boots): 5 more armour (`armor`), on top of the pieces' own.

**Health**: a player has `PLAYER_MAX_HEALTH` (100) at most, 25 more for good once they have eaten a truesight flesh
(`maxHealth` in `food.json`), and more while they wear a set that gives it (`playerMaxHealth`); taking it off, any
health over the new most is lost. Knocked out, a player wakes with all of it.

Worn, the leather armor is a tunic fitted close over the body, with low shoulder pads, sleeves
down the upper arms (which swing with them), a belt and a skirt of flaps over the tops of the legs; the caveman under it
is lean and in proportion (long legs, a flat torso wider at the shoulders, a neck and a modest head), so armour does
not make him bulky. Worn boots go on the feet and step with them.

Being hurt makes a thud and a grunt (the `hurt` sound); others being hurt, a dull thump, from where they are.

**Camps** (`tendCamps` in `packages/room/src/monsters.ts`): every camp is kept by a building that stands in the world
(`isCampKind` in `buildings.ts`): a skeletons' **statue**, a goblins' **lean-to**, a mummies' **tomb**. It takes its
tile and stands in the way. The seed grows one in the middle of each camp (`grownCamps` in `world-gen.ts`), with the
camp's rocks two tiles out to its sides and back (`campRockSpots`, `CAMP_ROCKS`; nothing else grows round it) and the
rest of the camp drawn round it (a fire two tiles in front, which its monsters keep to and patrol round, and bones,
stakes or fallen blocks). While it stands, its monsters come back `respawnSeconds` after one is killed (only while
nobody is watching), and as they do, its broken rocks come back too, on their own spots, and a skeletons' camp's
frostgrass that was picked (`refillRocks` in the room's `monsters.ts`). **Break it** (a goblins' lean-to or a tomb only with the building hammer,
a swing a hit: see "Building hammer"; a skeletons' statue, of stone, only with a pickaxe, as rock is; `hp` in
`buildings.json`) and it drops nothing (`drops.json`), and the
camp is gone: its monsters still standing stay, but none comes back, and nor do its rocks. The map marks each camp
where its building stands (as the seed grew it, or as it is now on ground you have loaded). **What keeps each kind of
camp, and how soon they come back, is `data/camps.json`** (`CAMPS` in `camps.ts`): its monsters, each kind `min` to
`max` of it; `respawnSeconds` (150 s for all three); `patrolRadius`; its `rocks` (kind and count); and its
`frostgrass`. Now: a skeletons' camp 3 skeletons and 1 or 2 skeleton archers, with 2 rocks and a patch of frostgrass; a
goblins' camp 2 to 4 goblins, 1 or 2 goblin archers and a goblin shaman, with 3 copper rocks; a tomb 2 or 3 mummies and
1 or 2 dust elementals, with 3 tin rocks.

**Goblins' camps** (`goblinCampSites` in `world-gen.ts`, `goblinCamps` in `data/world-gen.json`): on the meadow, one
in some of its `cell` squares, well clear of the sea and with no water (a river, the sea) within `clearing` + 1 of
the lean-to: a lean-to of patched hides, a fire burnt down to ash, sharpened stakes and gnawed bones (`goblinCamp` in
`models/landmarks.ts`), each kept by goblins, **goblin archers** and **goblin shamans** (see "Monsters"), with the meadow's only
metal by the lean-to (**copper rocks** now), as `data/camps.json` has it.

**Mummies' tombs** (`tombSites` in `world-gen.ts`, `tombs` in `data/world-gen.json`): in the desert, found and kept
just as the goblins' camps are: a squat sandstone tomb on a plinth, a dark doorway between two pillars under a lintel,
and fallen blocks in the sand round it (`tomb` in `models/landmarks.ts`), each kept by mummies and **dust elementals** with
them (see "Monsters"), with the desert's only metal by it (**tin rocks** now), as `data/camps.json` has it.

**How many camps, and where** (each kind alike: the skeletons', the goblins' and the tombs; `spreadCamps` in
`terrain.ts`): the cells come up with some, by chance, as above; then any that would clump with one before it is left
out (nearer than 0.55 of the room each would have, were the island's camps spread evenly over it: `CAMP_SPREAD`), and
while an island has fewer than its least, one more is put where a camp can go as far as can be from every camp there
already (never within `CAMPS_NEAREST`, 14 tiles, of another). Its least is `least` (3) for an island as big as a small
world's, more on a bigger one by its area (`leastCamps`): 3 in a small world, 7 in a medium one, 18 in a large one,
38 in an extra large one; so no world is ever without a kind of camp, and its metal. Of the skeletons' camps added,
half are in the snow (where frostgrass grows), as of the rest. Worked out from the terrain alone. In a world made
before this, camps already grown stay where they are and new ones only come on ground not grown yet; but a skeletons'
camp's coffins and railings follow the sites as they are now (`CAMP_GROUNDS`), so there one moved can leave a statue
without its graveyard, or a graveyard without its statue.

**Skeletons' camps** (`campSites` in `terrain.ts`, `tendCamps` in `packages/room/src/monsters.ts`): a few in the
mountains, where the air is from `CAMP_WARMEST` down to `CAMP_COLDEST`, each what is left of a graveyard, like the
ground round the ice crypt's mausoleum: in the middle a statue (the hooded mourner that stands before the mausoleum:
what keeps the camp, broken with a pickaxe, in the way by its plinth only),
a dead fire in front of it, bones, coffins round the fire (some with their lids slid off) and broken iron railings
round the edge of its clearing (`CAMP_GROUNDS` in `terrain.ts`, the world's, so they stay when the statue is broken;
in the way as the crypt's are, see below) and a couple of rocks, each kept by skeletons and skeleton archers (see "Monsters"; how many is `data/camps.json`). A **skeleton camp** can also be made at the altar, and a **goblin camp** and a
**mummy camp** are items too (no recipe yet: from the item spawner); each is put down only in its own land (a skeleton
camp in the mountains, a goblin camp on the meadow, a mummy camp, its tomb, in the desert: `CAMP_BIOME`; elsewhere
"A camp only goes in its own land"), and is kept just the same, by its own monsters, with its own rocks. Their icons
are `icons/buildings/camps/`.
They **patrol**: each walks slowly to a spot within `patrolRadius` (11 tiles) of the fire, stands a while, and picks
another, the one furthest from where the others are and are going, so they spread out round the camp rather than
clump. A spot is only one it can walk to in a straight line from the fire with its whole body clear of everything
on the way (not just its middle: `straightClear` in `steering.ts` sweeps its width), and the same goes for any
creature deciding it can walk straight somewhere, so none catches on the corner of a tent or a rock and turns to and
fro there, or stands stuck short of where it is going. Alert one and the whole camp comes, wherever each is. One that is killed comes back `respawnSeconds` (150 s)
later, but only once a player is within `CAMP_ACTIVE` tiles of the camp and none within `CAMP_UNSEEN`, so they never
appear in front of you. How many of each kind a camp keeps is picked by chance (each kind's `min` to `max`) when it is
made and **picked again every time its dead come back** (`rollPlaces` in the room's `monsters.ts`): those still
alive keep their places, up to the new numbers (any over stay until killed, and are not replaced).

**The dungeon** (`packages/shared/src/dungeon.ts`, `packages/room/src/dungeons.ts`) is an **ice crypt**: frosted
flagstones between walls of ice, colder than anywhere outside (`DUNGEON_AIR`, −40°C), though no snow falls there.
Its way in is a mausoleum deep in the mountains' snow (`dungeonEntrance` in `terrain.ts`, `DUNGEON_SHARE` of the way
in): grey stone, 3 tiles across and 3 deep, a dark doorway under a portico of columns and a pediment with a skull
carved in it, iron gates standing open, a pitched roof (`mausoleum` in `models/landmarks.ts`). Its doorway, the middle of
its front (south) side, is the way in: step onto it and you are taken into a copy of the dungeon of your own, or the
copy a friend is in now. Nobody walks onto the rest of it, so it is gone into from the front only, and nothing is built
on it (`onGraveyard`, `graveyardBlocks`). Round it in its clearing lie what is left of a graveyard (`CRYPT_GROUNDS` in
`terrain.ts`): two statues either side of the way up to it (a hooded mourner and an angel with a broken wing), coffins,
some with their lids slid off and a skull inside, and broken iron railings, a length still standing (bent, bars
missing), one fallen flat or a lone post (none behind the mausoleum, where they would not show). The statues, the
coffins and the standing railings are in the way, each only as far as it is drawn: a statue its plinth, a coffin its
box (an open one's lid lies low beside it, walked over), a railing a thin strip along it (`graveyardBoxes`: boxes of
a tile, as a fence's are, for players, monsters, animals and pets alike); a fallen railing or a post is walked over.

- **The way through.** From the stairs it goes through every room in turn, each with its guards in it: the guard room,
  the archery, the crypt (each about the guard room's size, with a few pillars at the sides), and then the **door** to
  the frost lich's rooms, a slab of ice that stays shut until every guard in the copy is dead. The rooms are far
  enough apart that a guard never notices a player in another room, and small enough that a guard hit (or one that
  notices you) calls every other guard in its room: each is within `ALERT_RADIUS` (10 tiles) of the rest, with no
  pillar between them. That is the layout's doing, not the code's (`tests/dungeon.test.ts` checks both).
- **Spike traps** lie in the floor, and in the walls, shooting out across the floor beside the wall (`WALL_SPIKE_REACH`
  tiles). They are hard to see: a few small holes, the colour of the floor. Step on one (you, or a monster: skeletons walk into them too) and it clicks; `TRAP_DELAY`
  (0.4 s) later its spikes come up, for `TRAP_ACTIVE` (1 s), hurting everything on it once, players and monsters alike
  (`TRAP_DAMAGE`, 25, less a monster's armour; a wall's spikes push away from the wall too; the lich, which never moves,
  is not hurt); then it takes `TRAP_RECHARGE` (5 s) to be ready again. So the way past one
  is to set it off, step back, and go while it recharges.
- **The lich's rooms.** Through the door is a **waiting room** (smoother stone), and across the mouth of the lich's
  **hall** (a great round chamber, `BOSS_HALL_RADIUS` tiles from its middle to its wall) a glowing **line**. Whoever
  crosses it starts the fight: the door shuts behind everyone in the lich's rooms (nobody else gets in, but whoever is
  in the waiting room can still go on in and fight), the lich wakes, and its health shows across the top of the screen,
  as a number (hp / max) and a bar marked off every 50 hp (`BOSS_NOTCH` in `ui/boss-bar-view.ts`). It has its `hp` in `data/mobs/frost-lich.json` (800) with one player
  there, and 80% of that more for each player after the first (`BOSS_HP_PER_PLAYER`: 1.8 times for two, 1440; 2.6 times for
  three, 2080).
- **The fight** (`packages/room/src/frost-lich.ts`). The lich never moves from the middle of its hall (nothing knocks it
  about or stuns it): you move round it, dodging what it casts. Every `CAST_EVERY` (3.2 s) it casts a spell: for
  `CAST_TICKS` (a second) it raises its glowing staff, which tells you the spell: **held high overhead for icicles**, **levelled at you for
  shards** (it faces you as it casts), lifted a little for the rest (`STAFF_HIGH`, `STAFF_LEVEL` and the rest in
  `creature-poses.ts`) (nothing is drawn round it; a blizzard's snow gathering as far as it will blow, and a ring where
  called-up archers will come, show those), and then the spell goes off. As it
  starts, it picks by where the players are: if more are within `closeRange` (5.5 tiles) of it than further off
  (a tie either way, at random), one of its close spells, else one of its far ones:
  - **close**: a **blizzard**, a whirl of driven snow out to the close range for 4 seconds (its snow gathers there as
    the cast comes), hurting everyone in it 8 every half second, armour or not; or **frozen wisps**, 4 waves of them over 6 seconds,
    each wave one wisp for every player at once (so 4 for each player in all), on a ring halfway out to the wall (anywhere else in the hall if no spot there will do),
    never within 5 tiles of a player: each drifts after the nearest player, slower than you run, pushing the other
    wisps away rather than bunching up, and bursts against them (26), and is gone after 15 seconds;
  - **far**: **icicles** falling from the ceiling where each player stands (and 4 more near), cold mist gathering
    on the ground where each will land, as far as it hurts, just under a second before (40 each), and frost flowing
    out over that ground as it shatters; or a **shotgun** of 6 ice shards fanned at each
    player (18 each);
  - and now and then (a quarter of its casts), instead, it **calls up skeleton archers**: 3 for one
    player, and 2 more for each player after the first (5 for two, 7 for three), round the edge of the hall, set on the players at once (a purple ring shows where as the cast comes). It
    calls up no more until every one of those is dead and it has cast 10 times since.
  Every number here is the lich's `attack` in `data/mobs/frost-lich.json`, to tweak.
- The lich's rooms start at `BOSS_AIR` (−40°C: you need the wolf helmet, leather armour and boots not to be slowed) and
  get a degree colder every `BOSS_COLD_EVERY` (6 s), so a slow fight freezes you. Kill it and the door opens. (Its hall
  has no chest.) If everyone in its rooms dies or gets out, after
  `GIVE_UP_AFTER` (3 s) the door opens and the lich is whole again.
- **What the lich leaves**: one lich core, for anyone; and for every player who hurt it in the fight (even one who
  fell before it did), one of its `rewards` (in its file: the bone longbow, Permafrost or the skewer, picked at
  random for each), lying where it fell and **bound** to that player: nobody else can pick it up, and it never goes
  away by itself (`bound` in `game-room.ts`, kept in the save). If the copy is cleared away before they come back for
  it, it is put down just outside the way in, for them.

The stairs out (where you came in) take you back to just outside the mausoleum, two tiles in front of (south of) its
doorway, so you do not walk straight back in (`Dungeons.outside`); and so do the stairs at the top of the
lich's hall, set into the wall at its top (`X` in the layout, `hallExit`), so nobody has to walk all the way back: they are sealed
with a slab of ice until the lich falls (`seal` in `dungeons.ts`), and open for good once it has. A copy nobody has been in for `CLOSE_AFTER`
is cleared away, so the next visit starts fresh. The layout is the text in `dungeon.ts` (`CRYPT_BELOW_HALL`, its legend in the
comment over it; `roundHall` makes the hall): edit it to change the dungeon. Copies sit in a far corner of the world (`DUNGEON_ORIGIN`,
31,000 tiles out each way), further than anyone could sail; nothing can be built or broken in them, and none of it is saved (a player saved inside
one comes back outside the mausoleum).

**The pyramid** (`PYRAMID_LAYOUT` in `packages/shared/src/dungeon.ts`, `packages/room/src/golem.ts`) is the desert's dungeon,
a copy of its own for whoever goes in, just as the ice crypt is (`DUNGEON_KINDS`: each kind's copies are a grid of slots of
their own beside the crypt's, `dungeonSlotsOf`; a friend going in joins the copy of that dungeon someone is in).

- **Outside**: a big stepped pyramid of sandstone courses, a gilded capstone on top (`pyramid` in `models/landmarks.ts`), standing
  on the 3 by 3 tiles round its middle (`pyramidSite` in `terrain.ts`: `share` (0.85) of the way into the desert from where it
  meets the meadow, so on its far side, on the nearest spot with desert all round and no sea near; `pyramid` in `data/world-gen.json`).
  Nobody can walk onto it or build on it (`pyramidBlocks`, `onPyramid`), but for its **doorway**, the middle tile of its
  south side, a dark opening between two pillars under a lintel, steps going down into it (`pyramidDoorway`): step into
  it and you are taken in. Nothing grows within `clearing` (5) tiles of its middle, and no mummies' tomb stands near it.
  It is under the desert's fog like everything else there, and shows on the map (a gold triangle) once that has lifted.
  Beside it stand **smaller pyramids** and a **sphinx**, as at Giza (`PYRAMID_GROUNDS` in `terrain.ts`: a 2 by 2
  pyramid and a 1 by 1 one off its north-east corner, and the sphinx, lying 1 by 2 tiles, off its south-west, facing
  south as the doorway does; `smallPyramid` and `sphinx` in `models/landmarks.ts`): none of them can be walked onto or built on either
  (`onPyramidGrounds`, part of `onPyramid` and `pyramidBlocks`).
- **Inside**: sandstone flagstones between sandstone walls, as warm as the desert outside (no cold of its own). From the
  stairs, the way goes through three big rooms, each with pillars and short walls to fight round: the first room, the
  mummies' gallery and the chamber of the elementals, each kept by five or six **mummies** (`m` in the layout) and three
  or four **dust elementals** (`e`), laid out as the crypt's are (no guard notices you from another room; one hit wakes
  its whole room: each guard's `room`, from `DungeonPost`). Every way between two rooms (and from the stairs to the
  first) is blocked by **sandstone walls** (`W` in the layout, three thick across a way three wide: the `sandstone-wall`
  building, rough reddish blocks in dark mortar, cracked, after nothing else in the pyramid), which only a **bronze
  pickaxe** breaks, a hit at a time (3 hits a block: `buildings.json`); anything else is turned down ("Only a bronze
  pickaxe breaks this sandstone"). A pickaxe's strike reaches two blocks deep, so six swings get through. Nothing else in
  it can be broken. Every fresh copy has them all again (`Dungeons.open`). It has no spike traps. Then the **door** (a slab
  of sandstone), shut until every guard is dead, the waiting room, the line, and the golem's **square hall**
  (`PYRAMID_HALL_SIDE`, 21 tiles a side, `squareHall`), the golem in its middle. Crossing the line starts the fight just as
  the lich's does: the door shuts behind everyone in the golem's rooms, its health shows across the top of the screen, and
  it has `BOSS_HP_PER_PLAYER` more of it for each player after the first. Kill it and the door opens, and so do the
  stairs cut into the top of its hall (sealed with sandstone until then); if everyone in its rooms falls or gets out,
  it is whole again. The stairs out take you to two tiles in front of the doorway (`Dungeons.outside`). It drops a **golem
  core** (`drops`).
- **The golem** (1500 hp, armour 20: `data/mobs/golem.json`): a hulking giant of sandstone blocks, hunched, two
  amber eyes and amber cracks glowing in its chest, its long arms hanging to great stone fists (`golem` in `models/monsters.ts`).
  Unlike the lich it walks after you (slower than you run), and when it is ready (`firstAttack` into the fight, then
  `cooldown` after each attack) it attacks: if you are within `closeRange` (3 tiles) a **stomp** or a **swing**, else a
  **launch** or a **leap** (each a half of the time). Each winds up first in a pose of its own, and nothing on the ground
  shows where any of them will land (only its pose and its sounds give them away); as each lands it throws up dust over
  all the ground it covered, so its shape shows: round the golem for a stomp and a swing's sweep, in clumps along the strip each
  straight blow of a swing hits, round where it comes down from a leap, and a clump where each boulder comes down (`golemHeard` in
  `game/monsters.ts`, `Shots.draw`). Nothing stops an
  attack once it has started, and it is never knocked back.
  - **Stomp**: quick (`windup`), a foot raised high in front (`GOLEM_STOMP_LIFT` in `creature-poses.ts`, leaning back to do it) and stamped down: everyone within `radius` of it is hurt and knocked away.
  - **Swing**: 2 or 3 blows (`blows`, `min` to `max`, at random), `between` apart: a straight one, a sweep, and
    (if there are 3) another straight one; the first aimed at you as it winds up, each after aimed afresh as the one
    before lands (`nextBlow` in the room's `golem.ts`).
    - Straight: its fist raised up over its shoulder and slammed into the ground in front of it, lunging forward the way
      it swings (`lunge`, over the last `LUNGE_TICKS` of the blow's windup, so it slides in smoothly as the fist comes
      down), hurting along a strip straight out in front of it, from its middle to `reach` past its edge and `width`
      (2 tiles) across (`hurtAlong`).
    - Sweep: its right arm drawn out to its side and back, the body turned away with it, then swept round low across
      its front: everyone within `sweep.radius` (2.4 tiles) of it is hurt (`sweep.damage`) and knocked away
      (`sweep.knockback`). It does not lunge.
  - **Launch**: a boulder drawn back in its fist (`windup`), then thrown at you, and another, and another (`count`, 3,
    `between` apart: its arm thrust out and drawn back with the next): each aimed straight at you as it is thrown, then
    off by up to `miss` (10°) either way, at random (`width` across, at `speed` for up to `range`), tumbling as it flies.
  - **Leap**: it crouches, aimed where you were (`lead`, no further than `range`), leaps (`air` in the air, over anyone in
    its way) and crashes down, hurting everyone within `radius` of where it lands. Its next attack
    comes `afterLeap` (0.2 s) after it lands, not `cooldown`, so a leap runs straight on into a stomp or a swing.
  - **Rockfall**: `first` (12 s) into the fight, then `every` (22 s) after, and each time `faster` (2 s) sooner than the
    last time, but never sooner than `fastest` (10 s): 22, 20, 18 and so on down to 10. It is no attack of its own: it
    comes in between two, as soon as it is due and the golem is not in the middle of one (it never cuts one short), and
    the golem's wait for its next attack runs on through it, so it only holds that attack up if it comes due before the
    pounding is done (`windup`, 0.6 s: quick). It raises both fists and pounds the ground,
    and rocks fall from the ceiling in `waves` (3 to 5, at random: `min` to `max`) waves, `between` apart: in each, one where each player stands and
    `rocks` (14) more anywhere on its hall's floor. Each rock shows only its shadow, the rock's own size, growing and
    darkening as it falls (`warning`; `rockShadow` in `ground-marks.ts`: nothing marks how far round it hurts), and it
    lands in a small clump of dust. It fights on as they fall. The pounding shakes the screen, and each wave shakes it
    again, less, as its rocks start to fall (`ROCKFALL_QUAKE` and `ROCK_WAVE_QUAKE` in `apps/client/src/game/effects.ts`:
    how far the view is thrown about, in tiles, and for how long).
  Every number is the golem's `attack` in `data/mobs/golem.json` (see the comment over `MonsterAttack` in
  `packages/shared/src/monsters.ts`). Its boulders and its rocks are the projectile items `boulder` and `falling-rock`.

A world's size is kept in its save as a radius (`terrain: { radius }`, the radius of a biome at 100 percent, in tiles),
not as the name of a preset, so changing the presets (`WORLD_SIZES`) never changes a world already made.

## Playing

The keys are the defaults; every key can be changed in **Esc → Settings → Controls** (kept in the browser).

| Key | Action |
| --- | --- |
| W A S D (or arrows) | Walk |
| Left click (hold) | Attack with what the picked slot holds, towards the mouse (see "Fighting"); held over grown crops, picks them all as fast as you sweep |
| Right click | Use, whatever you hold (it never attacks): open or toggle a chest, station, gate or feed trough; sleep in a bed (a sleeping bag, a straw mat or a bed); put down what you hold; hang a hide on a drying rack; lead or milk an animal with a rope or bucket; use a bucket on a pond, barrel or plot, pour a bucket of fresh water into a boiler, or empty it on bare ground; open a pipe to see its network, or, holding a wrench, set the pipe's end on the side nearest the mouse |
| Ctrl + right click | A target dummy is picked back up (with no room for it, nothing). Anything else: as a plain right click (`quickUse` in `game/use.ts`) |
| Q | Put away what you hold (no slot picked: bare hands); again to go back to the slot you were on |
| R | Turn what you are about to put down a quarter turn clockwise (its ghost under the mouse turns with it); it stays turned for the next thing you put down. It goes down facing that way (its `dir`, sent with the `place` command, kept in the save), drawn turned and standing in the way turned (`boundsOf` in `commands.ts`: a drying rack turned a quarter runs north to south). Everything put down turns but what takes its shape from what it joins (walls, doors, fences, gates, floors, pipes: turned, their joins would point the wrong way) and what grows; whether a kind turns is `rotatable` in `buildings.ts`, set for each kind |
| F | Drink from the potion slot (to the right of the hotbar): a potion (a mushroom) gives back health at once (its `heals` in `food.json`), only while you are hurt, and once every `POTION_COOLDOWN_TICKS` (10 s), whether from the slot or held; while you cannot take another, its picture is grey, its colour coming back clockwise from the top as the cooldown runs (see "Food and potions") |
| Left click, holding food | Eat it (it does not attack): see "Food and potions" |
| 1 – 9 over the inventory | Swap the stack under the mouse with that hotbar slot |
| 1 – 9 | Pick a hotbar slot |
| E | Your inventory |
| Tab (hold) | Who is playing: everyone in the world by name (the host and you marked), under the world's name and code. A line at the top left, under the world's name, says when someone joins or leaves |
| M | The map: the world as far as you have explored it (whatever a 16:9 screen zoomed all the way out shows round where you have been, ±15 tiles across and ±10 north and south: `groundSpan` in `camera.ts`, so what you see on screen is on the map; kept in this browser, for each world and name, a 64-tile square at a time, so it goes on as far as you sail), with everyone on it, and the trees, bushes, rocks and what players have built drawn on it as little pictures (`GLYPHS` in `map-view.ts`; as they are now where the page has the ground loaded, else as the seed grew them); drag it with the left button to look around (a double click brings it back to you); scroll the mouse wheel over it, or press its + and − buttons, to zoom in and out (from a quarter to four times its size, about the mouse; kept until the page is closed); nothing to make first |
| Mouse wheel | The hotbar slot: down for the next, up for the one before, wrapping round (from bare hands, from the slot held before) |
| Alt + mouse wheel | Zoom (Alt held is the game's: the browser does not take it to its menu). A game starts zoomed all the way out (`DEFAULT_ZOOM` is `ZOOM_MIN`). A W let go while Ctrl is held is let go when Ctrl is, whether the page heard it or not: Chrome keeps Ctrl+W (and Ctrl+T, N, Tab, Page Up and Down, F4) for itself, so it may never pass on W's letting go, and you would walk on (`modifierUp` in `input.ts`; Cmd on a Mac lets go of every key). Held on past Ctrl, W must be pressed again |
| Esc | Close panels, open the menu (Settings, Respawn, invite link, leave), or go back from the settings |
| F3 | Debug view: the numbers at the top left, and hitboxes: every body's round space (players yellow, animals blue, monsters red) and the solid parts of what stands on the ground round you (magenta) |
| F9 | (Development builds) break this page's copy of a chunk, to watch a desync be found and repaired |

- **Tree**: punching does not hurt it, but every `STICK_EVERY` punches knock a stick loose, with a leaf, for as long as
  it is punched: it never runs out (a knife strips bark instead of a stick, still without hurting it). Only an **axe**
  chops it down (`maxHp` / 2 hits), for oak logs, acorns, leaves and a stick (`felled` in `drops.json`). A tree keeps no
  count of sticks or bark, only of the punches towards the next. Trees are solid. (Logs and planks are **oak logs** and
  **oak planks**, `oak-log` and `oak-plank`, after `icons/materials/oak-log.png` and `oak-plank.png`; a save made when
  they were `log` and `plank` keeps them: `RENAMED` in `items.ts`. "Logs" and "planks" below are oak ones.)
- **Palm tree** (`palm-tree`, by the desert's shore): only a **bronze axe** fells it ("Only a bronze axe fells a palm
  tree": nothing else does anything to it, no sticks, no leaves), `hp` 24 in `buildings.json`, for 2 to 4 **palm logs**
  and 1 to 3 **coconuts** (`broken` in `drops.json`). A coconut is put down (right click) only on sand ("A palm only
  grows on sand"), as a **young palm** that grows over `growTicks` random ticks (`young-palm` in `data/plants.json`:
  12, about two minutes) into a palm tree: a coconut half in the sand with a shoot, a short trunk with small fronds,
  then nearly a palm; punched before that, it gives its coconut back (`dug`). At the workbench an axe of **tier** 2 or better (a
  bronze axe, not the makeshift one) makes a palm log into two **palm planks**. A tool's `tier` is in `items.json` (the
  makeshift tools 1, the lowest, and 1 if not given; the bronze axe and pickaxe 2), and a recipe in `stations.json` can
  give one beside its `tool`: any tool of that kind and that tier or higher will do (`fitsTool` in `stations.ts`), so a
  better axe added later makes palm planks too. A palm is a tall, ringed trunk curving up and leaning,
  under a crown of long drooping fronds, with coconuts clustered under them, each a little different
  (`palmTree` in `models/plants.ts`). Palm logs and planks are not fuel, and nothing is made from palm planks yet.
- **Bush**: each punch breaks it a little, and an axe twice as fast. When it is gone it drops 2 fiber and its
  berries (`drops.json`). It is drawn as leafy cards crossing through its middle, pictures of leaves with gaps that
  show the cards behind; a berry sprout grows through three looks on its way to a bush (a tiny seedling, a small leafy
  clump, then nearly a bush with green berries), and a sapling three on its way to a tree. Bushes can be walked through, at `BUSH_SPEED_PERCENT` speed, with a quiet
  rustle.
- **Rock** (in the mountains): cannot be broken by hand; only a **pickaxe** breaks it (`maxHp` / 2 hits). When it is
  gone it drops 2–4 stone and 1–2 flint. Rocks lie in groups and are solid.
- **On the meadow and in the desert**: **copper rocks** and **tin rocks** (by the goblins' camps and the mummies' tombs, as `camps.json` says:
  rocks with chunks of the metal showing in them) and **clay** (grey lumps, the grey of its icon) break only to a pickaxe, for copper chunks, tin chunks and clay (shaped into bricks at a pottery station: see "The workshop"); a **pocket of sand**
  breaks only to a pickaxe too, for sand; a **cactus** (solid, a ribbed green column with arms and spines) breaks to
  anything for 2 to 3 cactus (`drops.json`), which is put down again (right click) only on the desert's sand, not a
  beach ("A cactus only grows on the desert's sand": `isDesertSandAt` in `terrain.ts`), as a **young cactus** that grows over `growTicks` random ticks (`young-cactus`
  in `data/plants.json`: 8, about a minute and a half) into a cactus, looking a little bigger as it goes (a round nub, a short fat column, then a taller
  one with an arm budding); punched before that, it comes back up as one cactus (`dug`); a **sunflower** (as tall as a player, its head turned to the camera) breaks at a hit for its seeds
  (1 to 3) and a **sunflower** (an item, for the health potion); a **sunflower seed** is sown in
  farmland, as any seed ("Seeds are sown in farmland" anywhere else), and grows there into a sunflower (`sunflower` in
  `crops.json`: picked, a sunflower and 1 to 3 seeds). The sunflower is drawn as tall as a player on a ribbed stem, broad veined leaves on short stalks all the way
  up, and a head facing the camera: a green cup of sepals, two rings of petals and a disc of seeds in rings, lighter
  towards its middle. A **cobweb** (spun by a spider, strung between two twigs) slows
  you down walking through it, like a bush, and breaks at a hit for string.
- **Mushrooms** grow wild in the forest (`mushroomScatter` in `forest` in `data/world-gen.json`), a clump with one
  bulb on it, and a mushroom is planted (right click) on any ground with soil, no farmland (not on sand or the mountains),
  as a clump of one. A clump grows another bulb every `growTicksPerBulb` random ticks, up to `bulbs` (3) (`mushroom`
  in `data/plants.json`), and breaks at a hit for every mushroom on it. Drawn as red caps spotted white on pale stems,
  as their icon. A mushroom is a potion (see "Food and potions").
- **Frostgrass** grows wild only at the skeletons' camps in the snow, one patch by each (`frostgrass` in
  `data/camps.json`; `campFrostgrass` in `world-gen.ts`, `campInSnow` in `terrain.ts`: snow on the camp's middle tile).
  Half the skeletons' camps are in the snow (the odd one over too), as far as the mountains have room: each cell of
  the camps' grid tries `CAMP_TRIES` (12) spots, keeping its first good one and its first good one in the snow, and as
  many camps are made as before (`halfInSnow` in `terrain.ts`). The patch goes on one of
  the spots round the camp its rocks leave), a tuft of pale blue-white blades out of a drift of snow. It breaks at a hit
  for a frostgrass and 1 or 2 **frostgrass seeds** (`drops.json`), and does not come back. Its seeds are sown in
  farmland, and only where snow lies (`snow` in `crops.json`, `snowOnTile` in `terrain.ts`: the snow drawn on the
  mountains: "Frostgrass only grows where snow lies"), and grow into frostgrass (picked: 1 frostgrass and 1 or 2 seeds).
- **Flint** also lies in the forest from the start, a piece here and there: hit it (with anything) to knock it loose,
  then pick it up. It is drawn as a few sharp flakes of dark flint lying on their sides on the ground. It is a "loose item" (`loose` in `buildings.ts`).
- **Grass** grows in clumps, and spreads back slowly where it has been eaten (a tuft every `GRASS_SPREAD_TICKS`, 15 s,
  in each chunk near a player, in the room's `wild-growth.ts`), until a patch (tufts touching, corners too) is `GRASS_PATCH_MAX` (15) big. How: every 15 s,
  each chunk near a player (or with something built in it) with fewer than `GRASS_MAX_PER_CHUNK` (40) tufts picks one
  of its tufts at random and a tile beside it, and grows a tuft there if that tuft's patch is under 15, the tile is
  free, and (for wild grass) it is in the forest, out of the spawn's clearing and more than `WILD_KEEP_CLEAR` (4) tiles
  from anything built; a chunk with none gets one anywhere. Grass that is already by something built (planted, or there
  first) spreads there regardless, and anywhere, so grass planted in a pen grows into a lawn, even while you are away.
  Pulled up by hand it gives a wheat seed 30 percent of the time and a **grass seed** half the time; cut with a
  knife it gives straw (`drops.json`). A grass seed planted (put down like a building) is a tuft of grass.
- **Where plants take root**: grass, berry bushes and saplings, planted or spreading, only on ground with soil: not
  on sand (a beach: forest land right beside the sea, `isSandAt` in `terrain.ts`) and not in the mountains (rock and
  snow: their biome's `soil` is false). Planting there is refused ("Nothing grows there."); spreading skips it
  (`canGrowAt`). A beach is not the desert's sand: no cactus or palm goes on it either, nor farmland (`isBeachAt`), and
  a spade does not dig it. Nor is anything grown on the beaches when the world is made (`plantAt` in `world-gen.ts`; a world
  made before that keeps the few it had, and its coast's chunks log that they grow differently now when it is loaded).
- **Berry bushes** come back slowly too, so a world never runs out: now and then (`BERRY_SPREAD_TICKS`, a minute) a
  chunk near a player grows a berry sprout beside a bush in a patch of fewer than five, or, with none, somewhere in it.
  Neither grass nor bushes grow back within `WILD_KEEP_CLEAR` tiles of anything a player has put down.

### Farming

- **Stump** (3 logs, by hand): right click to open it. It works exactly as the workbench does (the same code,
  `packages/shared/src/stations.ts`): its **tool slot** on the left (marked only by a small knife in its corner), then
  its four input slots, two by two (`STATION_LAYOUT`), an arrow that fills as it works, and its output slot, with your
  inventory under it and its recipes to the right (every panel has its recipes on the right). No slot of any station
  or machine has a label. While it works, a small line at the foot of its panel says what it is making ("Crafting
  planks"; every machine has one: "Cooking raw meat", "Making tannin", "Drying hide"). A station recipe's
  input can be any item of a kind (`"#cooked meat": 1`, by a tag in `items.json`): Craft puts in whichever of it you
  have.
  Pick one and press **Craft**: the tool it needs goes into the tool slot from your inventory (a different tool there
  comes back out to you: with a knife in it, picking planks takes the knife out and puts your axe in), and enough
  input for one more (Shift: five more; Ctrl: all you have; an ingredient that is any of a kind, like a breakfast
  sandwich's cooked meat, goes in as one kind only, the one already in it or else the one you have most of, so the
  four input slots never fill with every kind you have: `oneKindEach` in `stations.ts`), and it keeps working through them, but only while you
  stay at it: close it or walk off and it stops, keeping how far it had got. A tool Craft put in comes back to you when
  you leave the station (close it, open something else, walk off, or leave the game), if it is still in the tool slot
  and you have room for it; with no room it stays there. A tool you put in by hand (or took out and put back) stays
  (`returnLentTools` in `packages/room/src/upkeep.ts`, which keeps which tools Craft lent, and to whom; the server only:
  a restart forgets them). A recipe can be made when its tool is on you or already in the tool slot. It makes planks (an axe and a log make two), a wooden spear (a knife and a log), a club (two logs),
  a **breakfast sandwich** (bread, salt, any cooked meat and a fried egg), a **wooden bowl** (a knife and a log), and the stations: the
  workbench (20 planks, 10 stone), the campfire (3 logs, 5 stone) and the sleeping bag (3 leather). An axe or a knife
  left in it is drawn stuck in the stump. Idle, the line at the foot of its panel says "Not crafting" (a fire "Not
  cooking", a barrel "Not making anything", a rack "Not drying"). What it makes is `"stump"` in
  `data/stations.json`.
- **Alchemy table** (10 palm planks, at the workbench): a station like the anvil (right click it: four slots and a
  tool slot; pick a recipe and press **Craft**; it works while you stay at it). With a **glass blowpipe** in its tool
  slot (a tool of its own kind, `blowpipe`) it blows **molten glass** into **empty potions** (`"alchemy-table"` in
  `stations.json`, 3 seconds). It has a **tank**, a copper basin that holds one bucket of any liquid a bucket holds
  (`"tank": 1` in its entry in `stations.json`, `STATION_TANKS`; the table's `liquid` and `amount`; see `tanks.ts`): right click the table holding a full bucket to
  pour it in (only while it is empty), or an empty one to draw it back out; its panel shows what is in it, and the basin
  on the model shows the liquid's colour. It also makes the **potions** (no tool), each taking a bucket of liquid out
  of the tank (a recipe's `"liquid"`): a **health potion** from an empty potion, a sunflower and a mushroom, with
  **honey** in the tank, and a **defense potion** from an empty potion, a cactus and a bronze ingot, with **frostgrass
  soup** in the tank (5 seconds each; see "Food and potions"); without it, Craft does not start, and the recipe list
  shows the liquid among what it takes. An alchemy table put down before it had a tank loads with it empty. Its model
  is built as the other stations are (after `icons/buildings/station/alchemy-table.png`): a top of three palm planks
  with seams between, rails under it, four square legs braced low down with a shelf on them (a jar and a stoppered
  bottle), and on top a small green potion, a tall purple flask, a rack of three vials, a mortar and pestle, and the
  copper basin at the back (`alchemyTable` in `models/stations.ts`).
- **Glass blowpipe** (2 copper rods, at the anvil): the alchemy table's tool.
- **Fishing** (no fishing yet: only what it will take): a **bronze reel** (a bronze gear and a bronze plate) and a
  **bronze hook** (a bronze rod) at the anvil, a **fishing line** (4 thread) at the loom, and the **fishing rod** (10
  palm planks, a reel, a hook and a line) at the anvil.
- **Bronze spade** (3 bronze ingots, 2 sticks and 2 string, at the anvil) and **bug net** (4 thread and 5 palm planks,
  at the workbench): see "Spades and bugs".
- **Carpenter’s bench** (10 planks, at the stump): a station like the stump and the workbench (pick a recipe, press
  **Craft**, it works while you stay at it), and the only place fences, gates, walls (wooden, stone and brick) and
  doors, wooden and stone floors, chests, target dummies, armour stands, beds and furniture are made. It includes no
  other station. Its recipes are in sections: **Buildings** (fences, gates, and what has a use: the chest, the target
  dummy, the armour stand and the bed), **Walls** (wooden, stone and brick walls, and doors),
  **Floors** (wooden and stone) and **Furniture**: a **table** (4 planks), a **low table** (3 planks), a **round table**
  (4 planks) and a **chair** (2 planks), put down like buildings; all stand in the way.
- **Stone floors** (stone, at the carpenter’s bench: four from 1) are floors like the wooden ones, of flagstones, and come up only
  to a pickaxe.
- **Wooden walls, doors and floors** (planks, at the carpenter’s bench: a wall from 2, a door from 3, four floors from 1): walls
  are three quarters of a tile thick, of upright boards, and join the walls and doors beside them (not fences) as fences do, and stop
  players and animals. A door works as a gate does, in a wall: it opens by itself for a player, and a right click keeps it open
  or shut. It goes in a wall of any kind, and takes its frame from the walls beside it (`frame` in its view: the kind of
  wall on each side along its run): beside a stone or a brick wall, the short stretch of wall at that side of its tile
  is of that wall, ending at the doorway in a jamb of through-stones or bricks (short and long in turn), its cap and
  parapet stopping at the doorway; beside a wooden wall, or nothing, boards with a wooden jamb post. Nothing runs
  across over the doorway (no lintel, of any kind): it is open above the door. A floor lies under whatever stands on its tile (a tile has one floor, and one thing on it: see `Chunk`), so
  anything can be put down on it, and items on the ground lie on it. Floors side by side meet at the tile's edge; on a side
  with no floor beside it, a floor is drawn reaching an eighth of a tile past its tile, so it covers the ground beside
  a wall; it covers a tuft of grass laid over it (the tuft
  is gone), but not anything else that grows or was found there, and nothing grows up through it. An axe swing takes
  up what stands on a floor first, and the floor once its tile is clear.
- **Stone and brick walls** (at the carpenter’s bench: a stone wall from 2 stone, a brick wall from 2 bricks) are walls
  like the wooden ones in all but their look and what takes them down: as thick, as tall and as much in the way
  (`wallBoxes`), and every wall (wooden, stone or brick: `isWallKind` in `fences.ts`) joins the walls and doors beside
  it, whatever they are made of. Only the building hammer takes them down, as anything built. They are drawn (`masonryWall` in
  `models/structures.ts`) as a wooden wall is, a block in the middle of the tile and a stretch to each side it joins, but solid:
  on each face, courses of blocks in mortar, every other course set half a block along, each block a little different
  in colour and in how far it sits back into the mortar, laid as if over the whole world so walls side by side run on
  unbroken; quoins (corner stones, long and short in turn) up each outside corner; and a cap along the top: a darker
  lip overhanging both faces, in one piece the length of the wall, and on it the coping, blocks laid along the wall in
  rows across it (every other row half a block along), as if over the whole world too, so they run on from tile to tile
  with no seam, the joints between them showing the lip. Where walls meet, the coping of the one running through
  (along x, unless the wall runs only along z) goes on over the meeting and the other's stops against it, and a joint
  never comes so near an end that it leaves a sliver of a block. A stone wall is four rough courses of grey stones
  (their joints wandering) in dark mortar, its coping paler grey stones two abreast, and on the coping at each face
  battlements (`parapet` in its look), all of one paler stone: a low course of stones all the way round the top, and
  on it merlons, a third of a tile apart from the middle of each tile (so they line up from tile to tile and on both
  faces, and one stands over every corner, its two pieces there reading as one), with crenels between; staggered as
  stones are laid, a joint of the course under the middle of each merlon, so each sits across two of its stones; the
  joints in mortar sunk a little below the stones' tops. They follow the
  faces: along x on the north and south faces, on over the corners, and along z on the west and east faces, stopping
  against those; each runs on to the tile's edge where the wall does. A brick wall is nine even courses of fired bricks
  (the reds of a stack of them) in pale mortar, its coping bricks laid flat, six abreast, and nothing on it.
  Their icons are `icons/buildings/building/stone-wall.png` and `brick-wall.png`.
- **Fences and gates** (planks and rope, at the carpenter’s bench): fences join the fences and gates beside them (I, L, T and X shapes) and stop
  players and animals, but only where the post and rails are drawn (`fences.ts`), so you can walk close round them. A
  gate opens by itself while a player is within `GATE_OPEN_RADIUS` of it. Right click it to open it and keep it open,
  or shut it and keep it shut; a gate shut by hand opens by itself again once a player walks over it. Animals only get
  through an open gate, even on a rope, so open it before leading one through.
  - **Tying up**: right click a fence, then right click an animal or a raft (within `TIE_REACH`, 5 tiles, of the fence),
    and it is tied to the fence on a rope: the rope you were leading it on, or else one from your things. A fence holds
    one; it is drawn with the rope wound round its post, and the rope runs from there to what is tied. Tied, it is held
    to the post as if led there (the same spring, but the fence does not give: drawn in to `LEAD_LENGTH`, and once drawn in, never further than
    `ROPE_HELD`, 4.5 tiles) (an animal wanders slowly round it; a raft is pulled back to it,
    however it is rowed), and the fence does not give. Right click the fence again to untie it, the rope back in your
    things. A right click anywhere else after the fence ties nothing. Animals and rafts stay tied when the game is
    saved; if the fence is taken down, the rope falls off (`tie` in the room's `commands.ts`; untied with a right click on
    the fence: `use`, see `building-rules.ts`).
- **Farmland** (workbench): right click it with a seed to plant it. The crop grows on the plot's random ticks; hit it
  when it is grown for the harvest and 1–3 seeds back, which leaves the plot as it was. A crop still growing can only
  be dug up (for its seed back) with a tool, not fists. Harvesting is your attack: whatever your punch or swing covers
  is harvested, so a swing along a row takes several. It costs 3 planks and a compost. A plot has **one bonus at a
  time, for good**: right click it with a bucket of water to water it (the bucket left empty), and its crop grows
  `watered` (1.4) times as fast; or with a compost to compost it (the compost used up), and it grows `composted` (2)
  times as fast (`farmland` in `data/plants.json`; a random tick grows a crop `GROWTH_STEP` times its plot's bonus:
  `randomTick` in `entity.ts`). Compost on a watered plot takes the water's place; water on a composted plot is refused
  ("This plot is already composted."), so a bucket poured by mistake never throws the compost away; the same again is
  refused too, keeping the bucket or the compost (the plot's `pour` rule in the room's `building-rules.ts`). The soil
  shows which: pale and dry with neither, dark and wet watered, a warm reddish brown with dark crumbs of compost over it
  composted (`plot` in `models/plants.ts`). Wheat grows through six stages, thicker and
  taller each time, from a few shoots to a dense, golden stand of heavy heads: always in three tidy rows along the
  plot's furrows, the plants evenly spaced and all of a height, the ripe heads all nodding the same way. The debug view (F3)
  shows a plot's growth and whether it is watered or composted when you hover over it.
- **Breaking what you put down** (everything: fences, gates, the stump, plots, feed troughs, the workbench, campfire,
  barrel, drying rack and chests) takes an axe (stone floors and stone and brick walls a pickaxe): a fist does nothing. It comes back as its item, with whatever was in
  it. Anything that is hit (what you put down, and trees, bushes and rocks too) and left alone for 6 seconds heals back, a point every third of a second
  (`HEAL_DELAY_TICKS`, `HEAL_EVERY_TICKS` in the room's `upkeep.ts`), and its health bar goes once it is whole. An animal or a monster that has been hurt has a health bar too, over its head, until it is whole again or dead (not a boss, whose bar is across the top of the screen). An animal hurt heals by itself once it has gone 10 seconds without being hurt: a twentieth of its health a second, back to whole (`ANIMAL_HEAL_DELAY_TICKS` in the room's `herd-life.ts`).
- **Chest** (8 planks, at the carpenter’s bench): somewhere to keep things.
- **Armour stand** (5 planks and 2 sticks, at the carpenter’s bench): wears armour on show. Right click it for its
  panel: three slots, head, body and feet (marked faintly with a helmet, a tunic and a boot, as your own armour slots
  are), each taking only armour worn there, one piece (`slotsFor` in `sim/entity.ts`); it keeps it as a chest does
  (broken with the building hammer, it comes back with what it wore). Its model follows `icons/buildings/furniture/armor-stand.png`:
  a wooden post on three feet splayed a little out (well inside its tile), a crossbar at the shoulders with its ends turned up, and a round knob for a head, facing
  the camera; dressed in what is on it as a player is (`wear` in `models/people.ts`: a helmet on the knob, body armour on the
  post and crossbar, without sleeves, boots standing in front of its foot).
- **Feed trough** (planks): animals nearby eat what they like from it (cows: wheat or straw; chickens: any seed), which
  leaves them well fed for 90 seconds.
- **Rope** (3 fiber, by hand, or quicker at a stump or workbench): the first tools are bound with it. Right click an animal with it to lead it. A led animal wanders slowly. The rope is a
  **spring**: slack up to `LEAD_LENGTH` (3 tiles), and past it it pulls you and the animal towards each other, as hard
  both ways, `ROPE_PULL` for each unit it is stretched (`ropeForce`). Each of you is sped up by that over your own
  weight (`mass` in its file in `data/mobs`, against `PLAYER_MASS`, 1; anything under `ROPE_MIN_MASS`, 0.6, counts as that so
  a chicken does not whip about), loses `ROPE_FRICTION` (40%) of that rope speed each tick so nothing slides on past,
  and never goes faster than `ROPE_MAX_SPEED` on it (`ropeStep`). So a cow (lighter) follows you, slowing you a
  little; a deer (mass 9) that bolts barely slows, and drags you along faster than you walk (about 6.5 tiles a second
  standing still, more walking with it): a ride. Put on from far off, both ends are drawn in, never jumping. (All in
  `constants.ts`.) Right click it again to take the rope back. A rope pulled past `LEAD_BREAK` snaps. A rope also pulls a
  raft along by the post in its middle, and ties an animal or a raft to a fence (see Raft, and Fences).
- **Bodies block each other**: every player, animal and monster takes up a round space (its `halfSize`, a player's
  `PLAYER_HALF_SIZE`), and none can stand on another. Once everything has moved on a tick, any two that overlap are
  pushed apart, the lighter one more (`mass`; a boss never budges), up to
  `PUSH_PER_TICK` each, `SEPARATE_PASSES` times over, so skeletons closing in on you or deer fleeing into a corner
  spread out instead of piling up (`packages/room/src/bodies.ts`). Frozen wisps are not bodies: they burst on contact.

### The workshop

- **Workbench** (20 planks, 10 stone, at the stump): pick a recipe in the list at the side and press **Craft**: what
  it takes for one more goes into its three input slots from your inventory (Shift: five more; Ctrl: as many as you
  can), counting what is in it already (half of it there and half on you, the half on you goes in: `topUp` in
  `game/crafting.ts`; a loom's Craft too), and it keeps making it while what is in it is enough. Press again to add more. What a station made before and
  still holds in its output slot counts too, and goes first: Craft on a recipe that takes it moves it from the output
  slot into the input slots (as far as it fits; `reuseMade` in `game/crafting.ts`), and the recipe list counts it as
  had, so planks just made there go straight into what is made of them next. It only works while you stay at it. Like the stump, it has a **tool slot**, on the left: a recipe that needs a tool (an axe for planks, a knife
  for a spear or a bow) can be made when the tool is on you or already in the slot, and Craft puts it in from your
  inventory, swapping out a different tool there. Tools are not used up. Pressing Craft for another recipe while it is
  making one does not stop it: it makes the fail sound. Hand crafting takes Shift and Ctrl the same way. Every recipe book,
  by hand, at the stump and at the workbench, is a grid of pictures (hover one for its name; click it to see what it
  takes and craft it) in the same groups, in this order (`category` in `data/stations.json`, `GROUP_ORDER` in
  `recipe-book.ts`): **Materials** (planks, flour, rope), **Weapons**, **Armor**, **Ammo** (arrows, sling stones; bolts at the anvil),
  **Tools** (the bucket too), **Buildings** (the stations, fires, chests, fences, plots and the rest) and **Food**. A
  machine's own groups (a fire's cooking, a barrel's) come after those. The workbench makes everything the stump does
  too, and the stump everything you make by hand. The workbench also makes the mortar and pestle (a pickaxe and 4
  stone), flour (the mortar and pestle and a wheat) and the makeshift oven (20 stone): they need wheat from a garden
  plot, which only the workbench makes. The tool in its tool slot rests on its top (an axe on its side, the mortar
  and pestle standing).
- **Stations include others, and better ones are quicker.** In `data/stations.json` a station is
  `{ "speed": n, "includes": [...], "recipes": [...] }`: it also makes everything the stations it includes make (each
  recipe whose output it has no recipe of its own for, after its own), so a bigger station can always do what a
  smaller one does, and nothing is declared twice. What you make by hand is the `"player"` station (speed 1); the stump
  (speed 2) includes `"player"`, and the workbench (speed 3) includes the stump, and so the player's too. A recipe a
  station declares itself takes its own `seconds`; one it includes takes `seconds` × the speed of the station that
  declared it ÷ its own speed: a stump recipe of 3 s takes 2 s at the workbench, and the knife (4 s by hand) 2 s at the
  stump and 1.3 s at the workbench. By hand, it takes its own time too (`handCraft` in the room's `commands.ts`):
  each Craft click joins a queue, made one after the other only while the inventory is open (closing it calls the
  whole queue off: the page says so with `open`'s `hand`), a bar under the crafting book filling smoothly, frame by frame, as
  the first is made ("Making Rope (2 more)"); what it needs is taken when it is done, and if it is gone by then the rest
  of the queue is dropped. Includes can chain, but not go round in a
  circle; a station must have the input slots for what it includes (`parseStations` in `stations.ts`).
- **Campfire** (3 logs and 5 stone, at the stump): put fuel in and **Light** it. Each fuel can only get the fire so
  hot (sticks 250°, planks 300°, logs 400°, charcoal 800°: `fuel` in `items.json`; the fuel slot is under the cooking
  slot, with a flame between them that burns down as what is burning runs out, `burnFraction` in `machines.ts`), and
  the heat gauge climbs to it and falls when the fuel runs out. A log burnt leaves charcoal one time in four.
  **Put out**, a fire (any: the campfire, the oven, the kiln, the bronze heater) only stops taking fuel: what it has
  already caught burns on to the end, keeping it as hot, alight and warm, and only then does it cool; lit again before
  then, it takes no new fuel until that is burnt out (`isBurning` and `stepCampfire` in `machines.ts`).
  Food in its cook slot cooks once the fire is hot enough, faster the hotter it is; its recipe list shows the heat each
  needs. **Leaves** cook into **smoke** (`"smoke": true` in its recipe in `machines.json`: it makes nothing, at 100°,
  15 seconds a leaf): while they do, grey puffs rise off the fire, and angry bees near it calm down (see "Bees"). Leaves
  are fuel too: put in, they go to be cooked first (into the cook slot, or onto leaves there), then onto the fire; drag
  them to the fuel slot to burn them. Barrels and drying racks beside it (or one tile further, at half) get its heat, over a chunk's edge too (the
  server works that out every `BORDER_HEAT_EVERY` ticks and sends it, rounded down to `BORDER_HEAT_STEP`).
- **Makeshift oven** (20 stone, at the workbench): a campfire of stone, a kind of fire like it (`FireKind`, `isFireKind` in
  `buildings.ts`: it burns, warms and heats what is beside it the same, with the same panel), but what it
  includes from the campfire it cooks `speed` (2) times as fast (`"oven"` in `data/machines.json`), and it bakes dough
  into bread, which a campfire will not take (`cookingOf` in
  `machines.ts`). Its picture is `icons/buildings/oven.png`, and its model is built after it: a beehive dome of stones
  laid in courses that cover it all over, an arched dark mouth framed by stones at the front, and a short chimney on
  top.
- **Pottery station** (workbench: 10 planks, 10 stone, 2 rope, 4 clay): a station like the carpenter's bench
  (`"pottery"` in `data/stations.json`; it includes nothing): 1 clay into an **unfired brick**, a grog and a clay into
  **fire clay**, 4 fire clay into an **unfired crucible**, and 3 clay into an **unfired ingot mold**. Its model follows `icons/buildings/station/pottery-station.png`:
  a straight-sided tub of wooden staves bound by two dark hoops, on three splayed legs braced by rails and a spindle to
  a foot (turned so one leg stands at the back, none straight at the camera); on top, inside a thick rim, a bevelled grey
  stone wheel with throwing rings worn into it and a dark hub.
- **Firing needs charcoal.** Firing bricks, the kiln's firing and melting need 600° (`heat` in `data/machines.json`):
  more than logs give (400°), less than charcoal (800°).
- **Bricks**: an unfired brick is put down (right click) as a **stack of bricks** (the `bricks` building, one slot), and
  right clicking the stack with another unfired brick adds it, up to `most` (12) in a stack. Beside a fire at least
  `heat` (600°) hot (a campfire, an oven or a kiln, on any of the eight tiles round it) the whole stack fires at once, in
  `seconds` (180), beside any of them alike (`"bricks"` in `data/machines.json`,
  `firingSpeed` in `machines.ts`); away from a fire it waits, keeping how far it had got, and a brick added starts it
  over. Fired, the bricks turn from grey to brick red, and take no more unfired ones. A hit, even a punch, takes the
  stack down and gives back every brick in it, fired or unfired, each popping out on the ground by itself (`hit` in the
  server's `hits.ts`). They are
  cribbed as for firing: three to a course with gaps between, each course across the one under it, each brick bevelled
  and a shade of its own, a little askew, with the frog showing on those on top.
- **Grog**: a brick ground at the workbench with the mortar and pestle gives 2 grog.
- **Charcoal in the kiln**: two oak logs in the kiln's cook slot fire into one charcoal in 15 seconds, at 800° (only on
  charcoal: `inputCount` in its recipe in `machines.json`; one log by itself waits for another). Logs put into a kiln
  go to be fired first (as leaves on a campfire go to smoke), and onto its fire only once the cook slot is full.
- **Kiln** (workbench: 20 bricks, 4 planks, 10 stone): a third kind of fire (`FireKind`): it burns fuel, warms and heats
  what is beside it like a campfire, with the same panel, but cooks nothing a campfire does: it fires an **unfired
  crucible** into a **crucible** and an **unfired ingot mold** into an **ingot mold** (`"kiln"` in
  `data/machines.json`: at 600°, 60 seconds), which nothing else fires; it heats a **scarab shell** into a **hot
  scarab shell** (at 700°: charcoal, 800°, is hot enough and wood, 400°, is not; 90 seconds), which, dropped in a barrel
  full of water (all 8 buckets, `liquidUse`, used up), is quenched into a **tempered scarab shell** in 2
  seconds, for the bronze armour; it melts **sand** into **molten glass** (at 700°, charcoal's heat; 60 seconds),
  for the alchemy table; it melts the metal in a
  crucible (see below); it fires unfired bricks put in it, one at a time, by the bricks' own recipe (`"includes":
  ["bricks"]`: `"bricks"`'s input, output, heat and seconds, as a fire recipe), `speed` (13.5) times as fast: 10 seconds
  a brick on charcoal. Bricks stacked beside it fire as beside a campfire. Its model follows `icons/buildings/station/kiln.png`: a square kiln of plain flat faces, its corners set with
  quoins long and short in turn, stepping in at the shoulder under a dark band and a pale cap, with a square chimney; a
  dark arched firing door framed in darker brick on a stone sill at the front; on a plinth of blue-grey stone with a
  stoke hole. Lit, the door and the stoke hole glow and flames rise from the chimney. Models of many small parts like it
  are merged into one mesh a colour, built once (`merged` in `models/parts.ts`).
- **Crucible** (`crucible.ts`, `crucible-setup.ts`; `"crucible"` in `data/machines.json`): it does not stack, and holds
  up to `slots` (4) ingots' worth of things, one to a slot (`metals`: each metal by the ingot it casts into, and what
  melts into it): copper and tin chunks and ingots, one ingot's worth each, and what the anvil makes of copper, tin and
  bronze, melted down again, each worth the ingots that went into it (`worth`): a rod one, a plate two, a gear four (so
  a gear fills a crucible, and pours out as four ingots). Bronze ingots and bronze parts melt back into bronze, but
  only by themselves (mixed with copper or tin, nothing melts). Right click holding it (anywhere but on a building with a panel, or an
  ingot mold) to open it: its panel is the building panel, with its slots beside the inventory, and what goes in and
  comes out goes by the `crucible` command. What it holds is what the item carries (see "Items that carry something"),
  so it keeps it in chests, in the kiln, on the ground and in saves; an empty one carries nothing. Its tooltip says what
  is in it, and a molten one is named for its metal ("Crucible of molten bronze": `itemName`). In a kiln it melts, at `heat` (600°) in `seconds` (30): one metal alone melts into that metal, and metals together only in an alloy's
  proportions (`alloys`: bronze is 3 copper to 1 tin, counted by worth), and it is as many ingots' worth as went in. A crucible whose mix is
  wrong still goes in the kiln, which says "Not melting" (and does nothing). Molten, it cannot be opened.
- **Lunchbox** (3 bronze plates and 10 palm planks, at the anvil; `lunchbox.ts` in the shared code and the page's
  `game/`; `"lunchbox"` in `data/machines.json`): it does not stack, and has `slots` (5) slots, each a stack of food
  (anything that is eaten, potions too). Right click holding it to open it, as a crucible: its panel beside the
  inventory; what goes in (onto the slot it is dropped on, or a click: onto its stacks of that, then its first empty
  slots) and comes out goes by the `lunchbox` command. The attack button, holding it, eats everything in it, from its
  left slot to its right, each stack all of it, as each would be eaten held (the `eat` command, `eatLunchbox` in the
  server's `food.ts`): what cannot be eaten now (a second potion, before the cooldown is over; one more truesight
  flesh than your health takes) stays in it. What is in it is what the item carries (see "Items that carry something"),
  so it is that lunchbox, with its food, in chests, on the ground and in saves, and the page knows it from the player's
  inventory, for its panel and its tooltip. Emptied, it carries nothing: the empty lunchbox again.
- **Items that carry something** (`packages/shared/src/item-data.ts`): a crucible (what it holds) and a lunchbox (its
  food) keep that on the slot they are in (`data` on a `Slot`), and it goes wherever the item goes: moved between
  slots, put in and taken out of buildings (the `inv` world event carries it), dropped and picked up (an item on the
  ground has it too), sent to the page with the player's inventory (`data` in `pinv`) and in chunk snapshots, kept in
  saves (`invData` beside a building's `inv`; a player's slot as `[key, count, data]`), and in every chunk's hash. An
  item carrying something is one of its own: it never stacks, and two only count as one kind if they carry the same (a
  crucible holding copper and one holding tin swap places rather than merging); one carrying nothing is the plain item.
  Counting a kind of item for a recipe or a station counts only plain ones, belts never carry them, and an altar's
  pedestal holding one is passed over by its rituals. Taken from a building, what is in the slot clicked comes first
  (the `slot` of the `take` command); Shift takes every one of that item, whatever each carries.
- **Ingot mold**: put down on the ground (right click; the `mold` building, one slot holding the mold, then the ingot
  cast in it). Low on the ground, it stands in nobody's way (not solid, for players or animals). No panel, and nothing goes in or out of it but by a right click (`isClosed`; the `cast` command, `cast`
  in the room's `metalwork.ts`). Right click it with a crucible of molten metal (from anywhere in reach) to pour one
  ingot's worth in, at once: it is full straight away, and hardens in `hardenSeconds` (15) (`"casting"` in `data/machines.json`): its colour goes in a straight line
  from a hot yellow to the metal's own, glowing in it, the glow fading evenly to nothing (`castMetal` in
  `models/machines.ts`, rebuilt in `CAST_STEPS` steps). Right click it then to take the ingot: the mold is gone. Pour a crucible
  four times for four ingots; the last leaves it empty. A hit, even a punch, picks an empty mold back up, or takes out a
  hardened ingot as a right click does; not while the metal is still hardening. The moment it has hardened, a wisp of
  steam rises off it with a glint of the metal (`steamPuff` in `clouds.ts`). Its model follows
  `icons/materials/fired-ingot-mold.png`: a fired-clay block with an ingot-shaped hollow.
- **Anvil** (workbench: 6 bronze ingots): a station like the workbench (pick a recipe at the side, press **Craft**, and
  it works while you stay at it), but every one of its recipes needs a **hammer** in its tool slot (`"tool": "hammer"`
  in `"anvil"` in `data/stations.json`), but the hammer itself (`"tool": false` in its recipe): Craft puts yours in from your inventory, and it comes back to you when you
  leave, as at a stump. It includes no other station. It makes the metal parts, each metal alike (tin, copper and bronze):
  a **rod** from an ingot, a **plate** from 2 ingots, a **gear** from a plate and 2 rods, and 4 **nails** from an ingot
  (`icons/materials/metals/nail.png`, its base picture, made from `bronze-nail.png` as `rod.png` was); the **bronze
  axe** and **bronze pickaxe** (each 3 bronze ingots, 2 sticks and 2 string: tools of their kinds, harder hitting than
  the makeshift ones, `weapons.json`; only the bronze pickaxe breaks the pyramid's sandstone walls); the **wrench** (a bronze
  gear and a bronze ingot); **copper pipes** (3 from a copper plate); the bronze armour (see "Armour"); the bronze
  weapons (see "Fighting"); the **bronze heater** (6 bronze plates, 2 bronze rods) and the **bronze boiler** (8 bronze
  plates, 2 copper pipes). Its model follows `icons/buildings/station/bronze-anvil.png`: a bronze anvil, its broad face
  polished pale over a narrow waist on a spreading foot, a horn tapering out to the left and a square heel at the right
  with its hardy hole, on a squat dark block of wood; the hammer in its tool slot lies on its face.
- **Hammer** (anvil, needing no hammer itself: 2 bronze ingots, 5 sticks and a string): a tool (`"tool": "hammer"`), a short wooden handle
  with a bronze head across its end: what the anvil works with. It is no weapon (the bronze hammer is: see "Fighting").
- **Wrench** (anvil): a tool (`"wrench"`) of bronze, for setting pipes' ends (see "Pipes").
- **Pipes** (`packages/shared/src/pipes.ts`, `packages/room/src/pipes.ts`). **Copper pipes** (anvil: 3 from a copper
  plate) are put down like anything else (a right click; drag to lay a run). A pipe joins the pipes beside it, end to
  end, and the well, boiler, loom or barrel beside it; every pipe joined together, over chunk edges too, is one **network**,
  which holds one liquid (water, steam, or whatever a barrel gave it), at most a bucket for each pipe in it (`PIPE_HOLDS`).
  - **Ends.** Each of a pipe's four ends is one of: not there; joined to the pipe beside it; an **input** (into the
    network), which takes from the building there; or an **export** (out of the network), which gives to it.
  - **Tanks.** What a pipe can take out of a building or put into it is the building's say: each liquid it keeps is in
    a **tank** that pipes may fill, drain, or neither (its record's `tanks`: `tanksOf` in `sim/entity.ts`), and a pipe touches nothing else. A well
    can only be drawn on (water out); a boiler's water can only be put in (fresh water, nothing else) and its steam only
    taken out; a loom's steam can only be put in. So no pipe ever takes a boiler's water, or a loom's steam, and an end
    against a building can only be what its tanks allow (`endModesFor`): against a well an input, against a loom an
    export, against a boiler an export (water in) or an input (its steam out). A **barrel** is both: pipes fill it with
    any one liquid a bucket holds (not steam; only while it holds none of anything else, up to its 8 buckets) and take
    whatever it holds back out, so it can stand between a well and a boiler, or hold what pipes bring; sealed, it still
    is (only buckets and hands are shut out) (`pipeTakes`, `pipeGives` and `pipeFlow` in `tanks.ts`).
  - **Put down**, an end against a building is the first of those (`endModesFor`'s first): an input from a well, an
    export into a loom, and an export into a boiler or a barrel (the wrench makes the one that is to take its steam, or
    the barrel's liquid, an input).
    Taken away, what was beside a pipe leaves its end there not there.
  - **The wrench.** Right click a pipe holding a wrench and the end on the side of its tile nearest the mouse goes on
    to the next it can be against what is beside it (`nextEnd`), round and round: against a boiler an export, an
    input, not there; against a well or a loom, what it can be, or not there; against another pipe, joined or not
    there, at both ends of the joint, which parts two networks or joins them. With nothing pipes join beside it, it
    stays not there ("There is nothing beside that end for a pipe to join").
  - **Its network.** Right click a pipe holding anything else to open it: beside your inventory, what its whole
    network holds, out of how much (a bucket a pipe), and how many pipes, inputs and exports are in it.
  - **How it flows.** Each tick a network takes in a bucket at each of its inputs that has one to give, while it has
    room, and gives a bucket out at each of its exports that has room for what it holds. A **well** gives the pipes
    drawing on it a bucket of water a second (`"well"` in `data/machines.json`), however many draw on it: it keeps
    none (a bucket filled at it by hand still fills as before). Networks that hold different liquids, joined, keep the
    one most of their pipes held (the rest is spilt); a pipe broken spills what was in it.
  - Pipes do not stand in the way. Drawn after `icons/buildings/automation/copper-pipe.png`: copper pipe lying on the
    ground, from the middle of its tile out to each end that is there, rounded where they meet unless it runs straight
    through; an end against a building reaches over to it (`pipedReach` in its look, `render3d/building-looks.ts`: the
    page tells the model what is beside each, `pipeTo`) and flares out wide if it is an input, or narrows if it is an
    export, with a lip round its mouth. A pipe with no ends is a straight length across its tile, flanged at both ends,
    as in its icon.
- **Bronze heater** (anvil: 6 bronze plates and 2 bronze rods): a fourth kind of fire (`FireKind`, `isFireKind`): lit,
  it burns fuel as a campfire does, but each lasts `fuelLasts` (2) times as long (`"heater"` in
  `data/machines.json`), and it cooks nothing: its panel is its fuel (its flame over it), the charcoal its logs leave,
  and its heat. It heats what is beside it as any fire does (a barrel, a drying rack, a stack of bricks, a boiler; over a
  chunk's edge too), and warms whoever is near it. Its model follows `icons/buildings/station/bronze-heater.png`: a
  squat bronze stove, near enough a cube, its edges and corners rounded, on a dark foot and under a dark lid; in its
  front a dark firebox behind a grille of three bars, which glow hot while it burns.
- **Bronze boiler** (anvil: 8 bronze plates and 2 copper pipes; `packages/shared/src/steam.ts`): water piped into it,
  or poured in by the bucket (right click it holding a bucket of fresh water: anything else is turned down, "That does
  not go in there", and so is a bucket once it is full, "There is no room in it for more"), boils into steam: it holds up to 8 buckets of water and 8 of steam, and while it is at least 250° hot (from a fire
  beside it, a bronze heater, as a barrel gets its heat), it boils a bucket of its water into a bucket of steam every 2
  seconds (`"boiler"` in `data/machines.json`). It has no slots: its panel shows its water, its steam and its heat,
  and what it is doing. Its steam is piped out (see "Pipes"); its water never comes back out, by pipe or bucket. Its
  model follows its icon: a tall round bronze tank on a dark foot, banded low and high, its top domed, and out of the
  top of the dome a copper pipe rising and bending over to the right, flanged at its end; on its front two gauge
  glasses side by side at the same height, the water blue in them.
- **Mechanical loom** (workbench: 12 planks, 4 bronze gears and 4 bronze rods; `steam.ts`): it weaves by itself on
  steam piped into it (it holds 8 buckets of it). Pick one of its recipes at the side and press **Craft**: what it takes
  for one more goes in from your inventory (Shift: five more; Ctrl: all you have), as at a station, and from then on it
  makes it again and again whenever it has what it takes and the steam each one uses, whoever is there or not;
  waiting for steam, it keeps how far it had got. It takes in only what its recipes work from. Its recipes: 4 string
  into a **thread**, 4 thread into a **sheet**, and 4 thread into a **fishing line**, each in 6 seconds, using its own
  `steam`: a bucket for a thread, two for a sheet, three for a fishing line (`"loom"` in `data/machines.json`), shown
  among what each takes as buckets of steam, against how many the loom holds (not needed to press Craft). Its
  model follows `icons/buildings/station/mechanical-loom.png`: a wooden frame, tall at the back, the pale warp threads
  running from a beam low at the back up through two heddles and the reed into blue cloth wound on a roller at the
  front, a bronze gear wheel on its right side and a copper pipe stub at the back. While it weaves (its recipe picked,
  what that takes in it, and steam enough: `weaving` in its view), it is seen at work, pass after pass: the shuttle
  flies across the warp and back, the beater swings forward to beat the weft up after each pass, the heddles change
  over, and the wheel on its side turns (`weave` in `models/machines.ts`, which moves the parts the model names).
- **Drying rack** (workbench): dries one hide at a time into a dried hide, in two minutes cold, as fast again for every
  100° from a campfire beside it (`"rack"` in `data/machines.json`). It has no panel: it works like farmland.
  Right click it with a hide to hang the hide on it (only while nothing is on it), and hit the dried hide to get it
  back: it falls off, and the rack stays, unhurt (`rackRefusal` in `machines.ts`, `hit` in the server's
  `hits.ts`). While the hide is still drying, a hit is as on anything put down (the building hammer takes it down, with the hide).
  A wet hide hangs dark on it while it dries, and the dried one pale and flat.
- **Well** (workbench: 12 stone, 2 rope, a bucket and 6 planks, no tool): a source of fresh water you can build
  anywhere, like a pond: right click it with an empty bucket for a bucket of water. Pipes draw a bucket of water a
  second from it (see "Pipes"). Its model and picture follow
  `icons/buildings/well.png`: a round stone wall, two posts, a pitched roof and a bucket on a rope. Each slope of the
  roof is a row of planks with thin gaps between, held together by two battens pegged across them, under a ridge beam.
- **Pedestal** (workbench: 5 stone): a carved stone pedestal, after `icons/buildings/pedestal.png`: dark slate on a
  flared foot, a slim column and a wide square top. It has one slot, for a stack of anything, and what is on it floats
  over it, bobbing and spinning (drawn as its icon, a flat picture that turns: `item-pictures.ts`).
- **Altar** (workbench: 20 stone, 10 essence, 8 bone and a lich core): after `icons/buildings/altar.png`: a slab of dark
  stone set with bone, an empty stone basin, and two great curved bone horns hooking in over it, streaked with blood. The
  lich core is what the frost lich drops (one), besides the weapon it leaves each who fought it. It has two slots: what
  a ritual makes (floating over it like a pedestal's), and its own slot (`ALTAR_CORE`) for what a ritual takes from the
  altar itself: a ritual's `onAltar` in `machines.json` (every ritual that takes a lich core takes it from there, not
  from the pedestals). Only that goes on the altar by hand, into its own slot; it stays there through the ritual and is used up
  at its end. **Taking it back out stops the ritual** (`stopRitual` in the room's `rituals.ts`): nothing is made,
  each item it took goes back onto its pedestal (onto the ground there if the pedestal is gone or full) and each liquid
  back into its barrel (spilt if that cannot take it), and it does not start again by itself.
  - **Rituals** (`packages/shared/src/altar.ts`; `"altar"` in `data/machines.json`: `inputs`, `liquids` by name and
    buckets, `output`, `count`, `seconds`). The altar draws on the pedestals and barrels in the 5 × 5 square on it
    (`ALTAR_REACH`): its panel lists its rituals, each ingredient counted on the pedestals round it and each liquid in
    the barrels. Pick one with everything there (and room on the altar for what it makes: its slot empty, or holding more of the same) and press **Craft**: the server takes it all
    at once, off the pedestals and out of the barrels, and writes down on the altar what came from where (its
    `offerings`, sent after its numbers, OFFERING_SIZE each); the altar then works through it on its own, with nobody
    at it, and what it makes lands in its slot. While it does, it takes nothing in and gives nothing out (`isClosed`,
    like a sealed barrel), but for what is on the altar itself taken back out, which stops it; and broken, it gives back the items it took (the blood is spilt). The rituals: a **lich
    core**, from 4 fangs, 4 leather, 8 essence, 8 bones, 4 charcoal, 4 breakfast sandwiches, 4 compost, 8 feathers and
    8 buckets of blood, in 15 seconds; a **worker skeleton**, from a lich core, 20 bones, 20 essence, a pickaxe, an axe,
    a knife and 8 buckets of blood, in 15 seconds; **essence**, one from a loaf of bread, in 5 seconds; and a **truesight
    flesh**, from a lich core, 20 essence, 20 bones, 20 raw meat, 20 raw chicken and 16 buckets of blood (two barrels
    full), in 15 seconds (see "The fog"); a **poisonous mushroom**, from a mushroom (on the altar itself) and 2 essence, in 5 seconds; a **skeleton camp**, from 12 leather, a lich core, 30 essence and 20 bones (see
    "Camps"); and the bone armour, each piece from a lich core and bones, leather and blood: a **bone helmet** (15
    bones, 4 leather, 4 buckets of blood), a **bone chestplate** (25, 8, 8) and **bone greaves** (20, 6, 6); all in 15
    seconds.
  - **How it looks** (`ritual-timeline.ts`, `render3d/ritual-effects.ts`): the altar and its pedestals give light round
    them as torches do, drawn with the night's fires and torches: the altar's a deep red, further and brighter, growing
    brighter to the end and fading with the burst after; each pedestal's a torch's colour, dimmer, more while it sends
    its item. Each light eases up and down rather than jumping, so it does not flicker as a ritual starts or ends, and
    between one ritual and the next when the altar does it again it only dims a little (`altarGlow`, `pedestalGlows`, `ritualLights` in `ritual-timeline.ts`). Each pedestal in turn, round the altar clockwise from the north, sends its item to it: a white beam with
    sparks running along it, the item lifted off and drawn along to circle over the altar, spinning (until its turn it
    still floats over its pedestal, though the server has taken it). Then each barrel in turn: a stream of blood drawn
    through the air to the basin (dark, glossy and lit like the liquid, with a faint dark-red haze, not a beam of
    light), drops running down it, the barrel draining as the basin fills. At the end the items circle in faster
    and closer, the blood rises out of the basin in a column into them and a white core swells between them; then a
    flash, a shockwave over the ground, sparks thrown out and a pillar of light (the altar's `glow`, ALTAR_GLOW_TICKS),
    and what it made floats over the altar.
- **Waystone** (workbench: a lich core, 10 stone and 15 essence; `packages/shared/src/waystones.ts`): after
  `icons/buildings/waystone.png`, a squat block of blue-grey stone with a flat top, narrowing a little as it rises, on a
  stepped base, and three marks cut in its face right of its middle: two bars and a small square (the keystone) above them. Right click it for its panel (from within
  `WAYSTONE_REACH`, 3 tiles, of it; it closes once you are further):
  a box to name it (like a chest's), and every other waystone in the world, by name (or where it is, unnamed), how far
  and which way. The server keeps the list and sends it to every page (`waystones` in the log), since a page only
  knows the chunks near it. Click one to go there (the `warp` command; the panel closes): the stone charges for `WARP_SECONDS` (3),
  and you cannot move the while (your page sends no movement and the server plays none). Its marks light up one at a
  time from the bottom, the keystone last (`warpLightAt`), with a chime as each does; motes of light rise round you
  in a tightening spiral, a ring closes in under you, and a column of light swallows you. Then you are put down in front
  of the other stone (or beside it, if that is blocked: `ARRIVAL_SPOTS`), with a flash, a pillar of light and sparks
  where you left and where you arrive. Knocked more than a tile away while it charges (or with either stone broken),
  it is called off (`Warps.step` in the room's `warps.ts`; `warp` and `warpEnd` in the log tell every page, to draw it:
  `render3d/waystone-effects.ts`).
- **Target dummy** (carpenter’s bench: 8 fiber, 4 planks and 2 rope): a sack stuffed with straw on a post, with a crossbar for
  arms and a red target on its chest (`icons/buildings/furniture/target-dummy.png`). Hit it with anything, a swing, a charged
  attack, an arrow or a thrown spear, and it sways, with the damage rising off it: what that hit would do to a creature
  before armour (the server tells every page: `dummy` in the log). It never breaks (it has no hits: not in
  `data/buildings.json`; an axe does nothing to it), so Ctrl + right click picks it back up (the `lift` command).
- **Bee box** (workbench: 15 planks and 2 rope): after `icons/buildings/beebox.png`: a round hive of coiled
  golden straw, wider in the middle and drawn in to a knob on top, with three dark holes in its face for the bees. It stands empty until a queen moves in (see "Bees"), and is then a hive like a wild
  one. Taken down with the building hammer, as anything put down (which angers its bees, and its queen leaves).
- **Worker skeleton** (an altar ritual): a skeleton bound to work, with a heart of essence glowing blue in its ribs and
  in its eyes, a leather apron and a pickaxe on its back, after `icons/monster/worker-skeleton.png`. For now it is
  only put down and stands there (the `worker` building); it will be a worker you program, running on essence.
- **Bucket** (workbench): right click a pond (or a well) with it to fill it with fresh water, or the sea for salt water, and a barrel to pour it in (or, empty, to fill it from
  the barrel); right click bare ground to empty it out. **Ponds** are part of the ground, worked out from the seed (`waterAt` in `world-gen.ts`); nothing grows,
  is built or walks on them.
- **Raft** (stump or workbench: 20 logs and 10 rope): right click water with it to put it down, square to the world: it is 1.5
  tiles a side, its middle on the tile's, and has to be all on water (a pond or the sea), clear of the shore and other
  rafts (`raftFits`; a see-through raft under the mouse shows where it will go, red where it cannot go). It goes down
  **on your rope** (see On a rope), so walk away from the water and it is pulled in after you, right up against the
  shore, to step onto. It is not a
  building: it moves, so the server keeps the rafts (`packages/room/src/rafts.ts`) and tells each page where those near
  its player are with the players' positions (`rafts` in the state message), and pages draw them between, like the other
  players. It is drawn as seven logs lashed together with rope over two beams, half in the water, with a short post
  standing up from its middle for a rope. Rafts are saved. Log off aboard one and you come back aboard it, wherever
  it is by then; if it is gone (or where you were is somewhere nobody can stand), you wake at your bed, or
  the spawn, instead (`join` in `game-room.ts`).
  - **On a rope**: a raft starts on the rope of whoever put it down (taken off, the rope is theirs). Right click a raft
    with a rope to put it on its post, and the raft is pulled along after you (the
    same spring, a raft weighing what a player does, but it does not pull you towards the water; as far as the water
    lets it, sliding along the shore, and it stops drifting away from you: `Rafts.tow`), so you can pull one in to the shore. Right click it again
    to take the rope back; pulled past `LEAD_BREAK`, it snaps and falls at your feet. A raft can be tied to a fence too
    (see Fences).
  - **Boarding and riding**: walk onto a raft from the shore (it has to be up against the land, or all but: your body
    over its edge, or across a gap of a few hundredths of a tile) and you are aboard, just where that step takes you:
    still out over its edge, walking on in from there at your usual pace, so stepping on is one step like any other
    (it used to put you straight onto the deck, half a tile in one tick, which was the jump). Stepping off is a walk
    too: out over the edge a step at a time while there is land just past it, and off once all of you is clear of the
    water (`stepAboard`). Aboard, where you stand is kept on
    the raft (`Aboard`, from its middle along its own axes, in `packages/shared/src/rafts.ts`), so you go where it goes and turn as it turns, facing turning with it; the
    keys still walk you the way they point on the screen, about its deck, as fast as on land. You cannot walk off it
    into the water: you stop at its edge. Where the way you walk off its edge is land (with room for all of you, across
    a gap of up to a quarter of a tile), you step off onto it. Where it is another raft beside it, you step across onto
    that one (as onto a raft from the shore). Your own page
    plays your steps aboard just as the server does, against the raft where it draws it (`LocalPlayer.follow`), so
    riding is smooth.
  - **Rowing**: the **oar** (stump or workbench: 5 planks) is held in the hand like a spear. Its left click is a pull
    stroke and nothing else: the oar starts out the way you click, its blade in the water out there, and is dragged
    back in towards you and on under and behind you, and its streak in the air runs the same way, from its far end in
    to you (`pull` on the swish). It hits like a weak jab (`"row"` in `weapons.json`). Aboard a raft, it pushes the
    raft the way you clicked. It pushes from where you stand: from the
    middle of the raft it only moves it, from near an edge it turns it too, the more the further out and the more
    across the stroke is. The water slows it down, and its turning faster (it has friction), so it drifts to a stop. It
    stops against the shore (bouncing back a little) and other rafts. **Out in the deep sea** (off the shelf, where the
    sea is drawn dark: never on the shallows between two islands) it is much slower: a stroke pushes it less than a third as hard, it tops out
    at about a quarter of its speed, and it slows faster. Every number for how rafts move is at the top of the shared
    `rafts.ts`.
- **Barrel** (stump): holds eight buckets of liquid (water, tannin, milk: what the items in `items.json` with a
  `bucket` hold), and one slot of solids. It starts open: you see what is in it, a liquid in its colour at its level,
  which changes as soon as the liquid does (water to tannin). **Seal** it (a lid goes on) for what needs sealing (a
  sealed barrel takes nothing in and gives nothing out by hand or bucket; its pipes still fill and drain it). What it makes is `"barrel"` in `data/machines.json` (the first
  recipe whose ingredients are in it is the one it works on; each has its own `seconds`, and can say the liquid and how
  many buckets of it, solids, solids `perBucket` or `liquidPerSolid`, a `heat`, what it makes, what the liquid turns
  into, how much of the liquid it uses up, whether it must be `sealed`, and whether it must be `dry`). Its recipe list
  is in two groups, **Sealed** and **Open**, and shows a liquid as itself (a drop of its colour, not a bucket), the heat
  a recipe needs (from a campfire beside it), "No liquid" (a drop struck through) for a recipe that must be dry,
  and an ingredient that can be any of a kind ("any organic") as each of them in turn, one a second; and how it goes,
  in a few words (`barrelHow`): "1 every 30 seconds" (one at a time) or "All every 120 seconds" (the whole lot at once).
  Its progress shows in its arrow. As it comes:
  - **Compost**: every 8 organic things (leaves, crops, seeds, acorns, berries, eggs) rot into one compost in a
    minute, in an open barrel with no liquid in it (a heap with flies over it shows it working).
  - **Tannin**: water with one bark for every bucket of it, boiled (`BOIL_HEAT`, 250°, from a campfire beside it), all turns into
    tannin in a minute and a half. With too little bark it does not start.
  - **Leather**: every dried hide in it is tanned at once, using a bucket of tannin each, in four minutes. Without a
    bucket for every hide it does not start; putting more hides in starts it again.
  - **Milk**: a bucket of milk can be poured into a barrel too, and drawn out again with an empty bucket, like water.
  - **Salt**: salt water (from the sea) boiled in an open barrel (`heat` 250, from a campfire beside it) boils away a
    bucket every 30 seconds, leaving a salt each time. Salt water and fresh water are different liquids: a barrel holds
    one or the other, and only fresh water waters a plot or makes tannin.
  - **Dough**: four flour and a bucket of water mix into a dough every 10 seconds, in an open barrel, no heat needed.
    Bake it in an oven for bread (20 health).
  - **Frostgrass soup**: water with four frostgrass for every bucket of it, boiled (250°, from a campfire beside it), all
    turns into frostgrass soup at once in a minute, in an open barrel (32 frostgrass and 8 buckets make 8 buckets of
    soup; with too little frostgrass it does not start). Drawn off with an empty bucket, it is a **bucket of frostgrass
    soup**. Put a **wooden bowl** in (its solids slot) and it comes out of the output slot a **bowl of frostgrass soup**,
    using a bucket of it (a second each).
  - **Blood**: any raw meat (meat, chicken: `#meat`) in a sealed barrel kept at 200° (a campfire beside it) turns into a
    bucket of blood every 30 seconds, one for each piece of meat. It is a liquid like the rest: draw it off with an empty
    bucket for a bucket of blood. It is made from solids alone (`liquidOut` in the recipe: `count` buckets of it each
    time), so only in a barrel with no other liquid in it (or blood already), and not past full.

### Fighting

What you attack with is what the picked hotbar slot holds, if it is a weapon (`data/weapons.json`), or
your fists: holding anything else (logs, seeds, a hide), or nothing (Q puts away what you hold), you punch. The axe,
pickaxe and knife are weapons too.
Attacking is the **left click** only, towards the mouse, from where you stand; the right click never attacks, whatever
you hold (it is for using things). Every attack puts every weapon on one cooldown, so switching does not get round it.
An attack entered before the cooldown is over, in the second half of the wait since the attack before
(`game/attacks.ts`), is kept and made the moment it can be (the latest one entered, unless another slot is picked
first), aimed the way the mouse pointed when it was entered (moving the mouse after does not turn it); one entered
sooner is let go. A ranged attack (a shot, a cast, a charged throw, shot or blast) is never kept: entered too soon, it
is let go.

| Weapon | Damage | Harvest | Attack | Held down (charged) |
| --- | --- | --- | --- | --- |
| Fists | 6 | 1 | A jab, from the right fist and the left in turn | (keeps jabbing) |
| Knife | 12 | 2 | A short swing, standing still | None: held down, it goes on swinging (for gathering) |
| Axe | 16 | 3 | A swing, standing still | None: held down, it goes on swinging |
| Pickaxe | 16 | 3 | A strike, standing still | None: held down, it goes on striking |
| Bronze axe | 36 | 5 | A swing, standing still (enough over a goblin's armour to tell: 12 to one, where the axe does the least, 1) | None: held down, it goes on swinging |
| Club | 24 | 4 | A swing | A slam: 40, a strip 3.2 tiles long and 0.7 wide |
| Wooden spear | 18 | 3 | A sequence: stab, stab, slash (18, 20, 22) | Thrown: 26, 7 tiles; sticks in the ground |
| Flint spear | 26 | 5 | A sequence: stab, stab, slash (26, 29, 32) | Thrown: 36, 7 tiles; sticks in the ground |
| Bow | 22 | 4 | An arrow, 24 tiles a second, 16 tiles at most, after drawing for 0.3 s | Drawn while held: 36, 38 tiles a second, 22 tiles, at once |
| Sling | 14 | 2 | A stone, 18 tiles a second, 11 tiles at most, after a whirl of 0.4 s | Whirled while held: 24, 30 tiles a second, 15 tiles, at once |
| Fist wraps (10 mummy bandages, at the workbench) | 48 | 1 | A jab, a little longer and wider than a fist's (1.35 tiles, 0.55 wide), stepping in 0.4 tiles; a sequence: right jab, left jab | (keeps jabbing) |
| Oar | 5 | 1 | A stroke pulled in towards you, which pushes the raft you are aboard the way you click (see Raft) | None |
| Bronze sword | 55 | 4 | A sequence: slash, slash, thrust (55, 60, 66) | A rush to the spot aimed at (at most 4 tiles), and a swipe all round where it stops: 42, 1.6 tiles round |
| Bronze crossbow | 34 | 4 | A bolt, 30 tiles a second, 20 tiles at most, after aiming for 0.5 s | Aimed while held: 40, 40 tiles a second, 24 tiles, at once, through everything in its way |
| Bronze hammer | 38 | 5 | A big circle (1.1 tiles round, 1.2 tiles ahead), after a windup of 0.3 s | A leap to the spot aimed at (at most 4 tiles), half a second in the air: 60 to everything within 1.8 tiles of where it lands, knocked 1.6 tiles away |

- **What you see**: your character holds what is picked (a weapon or tool's model; anything else's picture) and wears
  their armour, and every other player sees the same. A weapon or tool is carried raised up and forward in the fist (a
  spear more upright), a bow hangs in the left hand, and a sling's cords hang from the fist with the stone in its
  pouch; walking, the legs stride (knees bending as each foot comes through), the arms swing against them and the body
  leans into it and twists with each step (`stride` in `player-pose.ts`, its numbers at the top of the file). Attacks are animated: a swing sweeps the weapon round through its
  arc, a thrust goes straight out, the pickaxe comes down from overhead, a bow is drawn back, a sling whirled once
  round over the head (its cords straight out from the fist, the stone gone once it is flung); the sling and the staff let fly with a streak of air out from the hand (a bow and the crossbow with none: `isBowWeapon` in `attack-shapes.ts`). Bow strings are thin lit strands (`bowStrands` in `models/people.ts`), as dark as what is round them at night. Behind the weapon the air **swishes**: a pale streak tracing
  exactly what the attack covers (the same numbers the server judges hits by, `attack-shapes.ts`), so there is no
  indicator on the ground. You stand still only until the attack comes out (a shot's or a cast's windup, until it
  flies; a rush or a leap, until you are there: `comesOutMs` in `attack-shapes.ts`); from then on you can move, the
  rest of the swing following you (you are still slowed for `ATTACK_SLOW_TICKS` after it). A melee attack made standing
  (fists, the tools, the knife, the bug net, the oar: no `lunge`) stops you dead: you stand still for its whole swing,
  whatever keys you hold. After a step of an attack sequence with another to come, you stand still until the next step
  can be made (its `chain`), so you cannot back off waiting for it; from then, through its `comboWindow`, you can walk
  away (and so drop the sequence).
- Swings are not stopped by walls: a melee attack hits everything in its shape, whatever is between. What flies
  (arrows, sling stones, thrown spears, a monster's shots) stops at walls and anything solid.
- You only attack bare-handed (an empty slot, or Q) or with a weapon or tool: holding anything else, a click does not
  attack.
- With a weapon or tool held, an attack goes exactly the way the mouse points, whatever is under it: no tile lights up
  under the mouse, and a tree or rock there does not pull the aim to its middle.
- **Melee**, on a short cooldown: fists jab (a short, straight rectangle out in front, not a swing); the knife, axe and
  club swing (the knife short); the pickaxe strikes (a small circle a tile ahead, not a sweep); spears thrust (a long,
  straight rectangle). Every attack slows you to `ATTACK_SPEED_PERCENT` (70%) for `ATTACK_SLOW_TICKS` (0.3 s), so you cannot fight and run at
  full speed. Each hits **everything** in its shape (creatures, plants, rocks and buildings), so lining things up
  clears them faster. Each thing hit shakes, with a spark and a sound.
- **Attack sequences** (off for now: `comboSteps` is 1 at the top of `data/weapons.json`): with `comboSteps` more than 1,
  a weapon with a `comboWindow` (the spears, wooden, flint and the skewer; the bronze sword; fist wraps) makes its one
  plain attack that many times as a sequence, each step a copy of it (fist wraps jab with the right, then the left: a
  punch's fist follows its step, so starting over is the right again). The next step can be made its `chain` (seconds) after the step
  before (0.1 s after a lunging step, as its lunge ends and its end lag starts; if not given, that, or the step's
  cooldown with no lunge), and until the weapon's `comboWindow` (0.4 s) after that (`chainTicks` in `weapons.ts`). Starting over (the window missed, or after the last step) waits out the step before's whole
  `cooldown`, so only going on with the sequence is quick and the first step cannot be spammed. A
  charged attack, or attacking with something else, starts it over too. The page says which step it made and the server lets it through only if it is the next one in
  time (a few ticks' grace), else makes it the first. Charged attacks are as they were.
- A weapon has two numbers: its `damage` is what it does to a creature (before the creature's armour), and its
  `harvest` what it does to the resources it is for: an axe to trees, a pickaxe to rocks; a bush takes anything's
  (`resourceDamage` in `breaking.ts`, by each kind's `breaks` in `buildings.ts`). Resource hp is in harvest (a tree 30, ten hits with an axe), and each building's
  is in `data/buildings.json`. No weapon touches what was built, or a camp: see "Building hammer".
- **The bow and sling**: a click (let go at once) draws the bow back or whirls the sling once round (its `windup`), and
  the arrow or stone flies the way you aimed, from where you are when it goes. With nothing to shoot, they are not drawn back at all. A shot is drawn flying until it reaches what it hit.
  Each flies at most its weapon's `range` (`weapons.json`: an arrow 16 tiles, 22 drawn; a stone 11, 15 whirled), and
  then comes down. Arrows and stones that miss (fall short, or hit a wall) lie where they stop, to be picked up again.
- **Charged attacks** are all timing: with a weapon that has one, nothing happens as the button goes down; it charges
  while held (a bow is drawn, a sling whirled), and the attack goes when you let go. Held its `charge` (seconds, in its
  `charged` in `weapons.json`: 0.9 s for the bow; `CHARGE_TICKS`, half a second, for one that does not say; let go
  before the cooldown is over, it is kept and made then, as an attack entered too soon is, unless it is ranged), it is the weapon's charged attack (`charged` in `weapons.json`, see the
  comment at the top of `weapons.ts`); let go sooner (a click), it is the plain attack. Nothing is drawn to show the
  charge: only a soft, low creak in the background when it is ready (`charge-ready`). While charging you move at `CHARGE_SPEED_PERCENT`
  (45%). The page tells the server when the button went down (the `charge` command), and the server only lets a charged
  attack through that long after. Fists and tools with no charged attack keep attacking while the button is held, as
  before.
- **The frost lich's weapons** (one left for each player who hurt it: see "The dungeon"): the **bone longbow**, a bow
  (arrows) that hits harder and further than the bow, drawn and charged the same way; the **skewer**, a bone spear
  that thrusts like the flint spear, and charged **dashes** you `range` tiles (3) the way you aim, through whatever is
  in the way (you are not stopped by creatures as you go), hurting everything along it: held, you crouch low with it
  levelled at your side (as a skeleton gathers to charge), and you lean hard into the dash; and **Permafrost**, a staff
  (`"cast"` in `weapons.json`) whose attack shoots an **icicle** the way you aim (it uses nothing up, and nothing
  lands), and charged calls an **ice spear** down from high above onto the spot you aim at (`"blast"`: at most 10
  tiles off), which lands a second later (a ring on the ground fills as it comes) and hurts everything within
  `radius` of it, harder.
- **The bronze weapons** (made at the anvil; their attacks are `"rush"`, `"leap"` and a shot that `"pierce"`s in
  `weapons.json`): the **bronze sword** swings; held, you crouch low with it levelled at your side (as for the skewer),
  and let go you **rush** to the spot you aim at (at most its `range`), through whatever is in the way, leaning into it,
  and swipe all the way round where you stop, hitting everything within its `radius` there (not where you started).
  The **bronze hammer** comes down in a big circle ahead of you after a windup (its `"strike"`, drawn back first);
  held, it is raised back, and let go you **leap**: up into the air (your page and everyone's lift you, `liftOf` in
  `game/attacks.ts`, up to `LEAP_HEIGHT`), the hammer high over your head in both hands and your legs tucked up, and down on the
  spot you aim at (at most its `range`) `air` seconds later, bringing it down as you land: everything within its
  `radius` there is hurt and knocked `knockback` tiles away (a monster winding up an attack still stands its ground,
  as for any hit). Nothing hurts you while you rush or leap (or dash, with the skewer), until you are there
  (`invulnerableUntil` in the room's `combat.ts` and `hurtPlayer`). The **bronze crossbow** shoots **bolts** (its `ammo`: it takes no arrows, and with none it has
  nothing to shoot), as the bow shoots arrows; bolts are made at the anvil, ten from a bronze ingot, a stick and a
  feather, and fly short and thick with a bronze head and red vanes, after `icons/tools/weapons/bolt.png`. It is
  raised level to the shoulder in both hands as it aims (the `aim` pose), and kicks as it shoots; charged, its bolt
  goes through every creature and player
  in its way, hurting each once (`pierced` in `combat.ts`), until it hits something solid or comes down, where it
  lies to be picked up. A rush or a leap takes as long however near you aim (`travelTicks`: DASH_TICKS, or its time in
  the air, and never so short that its whole range is more than a tick's push), and its hit all round comes, on the
  server, once you are there, from where you are then.
- **A thrown spear** flies its range and sticks in the ground where it comes down (or in whoever it hits, then the
  ground there), standing there as something to knock loose: hit it with anything and it drops, to be picked up. Where
  it cannot stand (on something, in water) it lies on the ground, or sinks.
- **Melee attacks step you forward** their weapon's `lunge` (tiles, in `weapons.json`: 0 for fists and the tools, which
  you use standing; 0.46 for the club and the spears, 0.84 for a club's charged slam) over `LUNGE_TICKS`, whatever
  keys you hold, so backing off while swinging is cut short; a dash runs you its length over `DASH_TICKS`. A lunge does
  not stop dead: for its `endLag` (seconds, in `weapons.json`, a charged attack's in its `charged`; 0.15 for every weapon
  that lunges, 0 if not given) you slide on, braking from the lunge's speed to a stop, with no say in where you go (end
  lag: the keys do nothing until it is over). The end lag is only movement: it does not set when you can attack
  again. The next step of an attack sequence can be made its `chain` after the step before, in the end lag, and cuts
  the slide short (see "Attack sequences"; the server's push
  allowance refills at least as fast as lunge after lunge pushes, `FASTEST_LUNGING`). A step
  forward stops short of walking you into the reach of anything that hits on contact with no windup (a mummy's blow,
  the bite of a wolf or scarab after you: `lungeRoom` in `game/attacks.ts`, 0.1 tiles short), so a lunge never puts you in
  the way of a free hit; an enemy winding up an attack you hit into is yours to dodge. A dash is not cut short.
- **Every attack has a `windup`** in `weapons.json` (seconds; a charged attack's in its `charged`): how long after the
  button it lands (or flies). The bow's, the sling's and the staff's draw their shot; the melee weapons' are 0 (at once).
  Its `swing` (seconds) is how long the swing takes to finish once it has come out (only drawn: a strike comes down
  over the first `STRIKE_DOWN`, a third, of it; 0.28 s if not given, a slam's or a leap's 0.42, an oar's 0.45), and its
  `knockback` (tiles) how far its hits knock what they hurt back. A charged attack has its own of each. These steps
  go in the movement input itself (a "push", `withPush` in `movement.ts`), so the page and the server move you exactly
  the same; the server only lets a player push so far in a while (`PUSH_ALLOWANCE`, refilling at `PUSH_REFILL` a
  second, in the room's `server-player.ts`), so a page cannot fly about.
- **An attack comes out of where its step takes you.** Movement inputs and commands travel separately (inputs numbered, a
  tick each, played one a tick from a queue; commands sent reliably, run on the first tick after they arrive), so on
  their own an attack could be made before, during or after the lunge it takes. An attack therefore carries `at`, the
  number of an input: the server makes it just after playing that input, and plays none of that player's later inputs
  until it has (`inputReached` and `attackWaiting` in `game-room.ts`). For an attack that steps you forward (not a dash,
  a rush or a leap) `at` is the input `lungeHit` of the way through the lunge (in `weapons.json`: 0 as it starts, 1 at
  its end, the default; in steps of a third, as a lunge is `LUNGE_TICKS`, 3, ticks), so the hit is made from where the
  lunge has taken you by then (and judged
  against the creatures as they are drawn then); for anything else, the last input made, from where you stood. Its cone
  is drawn following you, sliding along as you lunge (a charged attack's too, when it steps you forward), and what it
  hits on your page shows once the lunge is done (`attack` and `drawSwishes` in `game/attacks.ts`). Lunging, the point
  aimed at is sent well out ahead the same way, so a step past the mouse never turns the attack round. One whose input never comes is made
  anyway, `ATTACK_INPUT_WAIT_TICKS` (10) late.
- **A moment's grace after a hit**: once something hurts you, nothing hurts you again for `HURT_GRACE_TICKS` (half a
  second), so you cannot be hit over and over at once; you flicker while it lasts. The cold still bites through it.
- **Hitting a creature** knocks it back (its weapon's `knockback`: `HIT_KNOCKBACK`, 0.45 tiles, if not given; a shot's
  `SHOT_KNOCKBACK`, 0.3) and stuns it for a moment (`HIT_STUN_TICKS`, 0.3 seconds), after taking off its damage less
  its armour. The melee weapons' knockbacks are set so that swinging again and again at something that walks up to hit
  you (a skeleton, the fastest, at 4.4 tiles a second; a mummy) keeps it away: each hit knocks it back further than it
  can walk (and you lunge) before your next swing (axe and pickaxe 1.15 tiles, oar 1.6, club and spears 2, bronze sword
  1.5, hammer 2.1). Fists and the knife reach too short to keep a skeleton off, and only the spears, the skewer and the
  hammer out-reach a goblin's blow. Another player (with PvP on) is only knocked back by a leap among melee attacks, as
  before, and by shots. (`armor` in each
  creature's file in `data/mobs`; always at least 1). Creatures hit flash red, call out, show the damage they took as a rising number,
  and animals run from whoever hit them. One killed shows the killing blow's number too, keels over, and shrinks away
  into its drops (which show once it has fallen).
- Hover over an item for what it is good for: a weapon's damage, food's healing, armour's insulation and defense, and the
  set a piece of armour is part of (its name, its pieces and its bonus). The tooltip stays while keys are held (walking
  with the inventory open), and goes only once what it was over is gone.
- Attacks on creatures are judged against where you **saw** them: the page draws them a little in the past, so each
  attack says which tick it was drawing them at, and the server checks it against where they were then (up to
  `MAX_REWIND_TICKS`, half a second, back; `nearAt` in the room's `creatures.ts`). Arrows and stones
  fly on the server as they are, so they are not judged this way. A creature only flashes once the server says it was
  hurt.
- **Health** (100, `PLAYER_MAX_HEALTH`) is the top edge of the hotbar, with your body's temperature beside it (see "The
  cold"). Eat to get it back (see "Food and potions"). A frostgrass soup's armour adds to what you wear (`armorFromEffects`
  in the room's `effects.ts`). Messages show above the hotbar. A player knocked back by a hit is carried over a few ticks
  (`KNOCKBACK_TICKS` in `game-room.ts`), quick but smooth.
- A **sleeping bag** (3 leather, at the stump) is put down like a building; right-click it to sleep in it, and you
  wake up on top of it whenever you are knocked out, until it is taken away (then the spawn again). Lying down, you
  are moved onto it at once and drawn getting down onto your back along it (your head to its head), lying there while
  the screen dims (`SLEEP_TICKS`, 1.6 s, held still), and getting up again standing on top of it; everyone sees it (the
  `sleep` event; `sleptIn` in `game-room.ts`, `PlayerViews.sleep` and `asleep` in the page). It is kept in the save.
  A **straw mat** (20 straw and 3 rope, by hand) and a **bed** (10 planks and 5 sheets, at the carpenter's bench) are slept
  in just the same (any of the three: `isBedKind` in `buildings.ts`); neither stands in the way. Broken with the building hammer, a
  bed (and a sleeping bag) is given back, but a straw mat comes apart: nothing comes back (`givesBack` in
  `buildings.ts`). The straw mat follows `icons/buildings/furniture/straw-mat.png`: a thick golden pad of straw in
  lighter and darker strands, bound across with two cords; the bed `icons/buildings/furniture/bed.png`: a dark wooden
  frame, a tall headboard with knobbed posts and a low footboard, a mattress in a pale sheet, a white blanket over its
  foot with its top turned back, and a pillow. Both lie along the tile, head to the north, until turned (R).
- **Respawn** (Esc → Respawn), for when you are stuck (a raft lost out at sea): back at the world spawn, or at your
  bed (refused if you have none still there). You keep your health and your things, and you are taken off
  any raft; a rope you were holding snaps once you are far enough from what is on it (the `respawn` command;
  `moveTo` in `game-room.ts`).
- A hostile creature (a wolf, a skeleton) that is after a player has a red **!** over it and a red ring under it.
- **PvP**: players hurt each other with every attack (melee and shots), judged where the attacker saw them, as for
  creatures. A player hit flashes red with the damage rising off them, and one knocked out (no health left) wakes up
  at the spawn with all their health. The **host** (the player who made the game: the first to join it, kept in its
  save) can turn it off or on in **Esc → Settings → Game**; it is on to start with.
- **Flying** (for testing): the host can fly, in **Esc → Settings → Game** (**Fly**), over and through anything (walls,
  water, the fog), nothing pushing them about, at **Fly speed** (×0.5 to ×10 of walking speed, `FLY_PERCENT_MIN` and
  `FLY_PERCENT_MAX`; ×3 to start with), which can be changed while flying. The `fly` command, which the server turns
  down from anyone else; the server tells the page (`fly` in the log) and both play it alike (`PlayerMoves.move` on the server,
  `LocalPlayer.flying`). Not saved.
- **Item spawning** (for testing): the host can turn it on in **Esc → Settings → Game** (off to start with; kept in the
  save). While it is on, every player's inventory has a **Spawn items** panel at its left: every item in the game, by
  kind, with a search box; a click takes as many as the amount box says (Shift + click, a whole stack), as many as fit
  (the `give` command, refused while it is off). The `build` command, which makes the factory's buildings out of
  nothing (no item puts a belt down yet), is refused while it is off too.
- **Day and night** (`daylight.ts`): a day is 24 minutes, the last 8 of them night (`DAY_SECONDS`, `NIGHT_SECONDS`).
  The day starts at sunrise, its light rising slowly to its fullest at noon and falling as slowly to sunset
  (`daylightAt`: `SUNRISE_LIGHT` at each end); the light fades on over the first minute of the night (dusk) and comes
  back over its last (dawn); a new game starts in the morning. The sun goes round the sky (`lightFromAt`): rising in
  the east, round through the south (behind the camera) to the highest it gets at noon, setting in the west, warm when
  it is low, never right down on the horizon (`SUN_LOWEST`, `SUN_HIGHEST`), and the shadows go round with it, long in
  the morning and the evening and short at noon; by night the moon goes back the other way, lower, its shadows faint,
  so the light never jumps. (The shadows are drawn afresh every frame anyway, so the sun moving costs nothing more.) The server keeps the clock and sends it in the `room` message (the
  time of day at a tick, and how fast it runs), only when it is set, and every page works the time out from the
  server's tick; it is kept in the save. Over dusk the sun and the sky fade away to nothing: the night is **pitch
  black** outside the light of fires and torches. Every lit campfire, oven and kiln, and every torch, put down or
  carried (a player holding one in their hand: any player), lights the tiles round it, warm and flickering, however many
  there are; and **light does not go through walls**: see "The light of fires" below. There is no other light round a
  player: without a torch in hand, out of the light, you are in the dark. (The colours and brightnesses are to tune in
  `lighting.ts`.) Items lying on the ground, and what floats over a pedestal or an altar, are given just the light the
  ground has where they are, colour and all (each its own picture, tinted: `lightAt` in `lighting.ts`: the sky's and
  the sun's, and the fires'), so they are lit with it and gone in the dark; what you hold, by the light where you are;
  the surf's foam and the fog over the far islands dim with the sky. **Sleeping** in any bed
  (a sleeping bag, a straw mat, a bed) at night brings the morning, for everyone; by day it only sets where you wake.
  Underground, in the dungeons, there is no day or night: they are lit as they always were. The host can turn day and
  night off in **Esc → Settings → Game** (on to start with; off, it is always day, and
  sleeping changes nothing), and, for testing, set the time of day (**Time of day**, a slider showing it as a clock
  would, the 24 minutes as 24 hours from sunrise at 06:00: the `setTime` command) and how fast the clock runs (**Clock
  speed**, 1 to 100 times: `clockSpeed`, `MAX_CLOCK_SPEED`; not kept in the save). The settings there are listed bare,
  with no notes on what each does.
- **The light of fires** (`packages/shared/src/light.ts`): each light (each kind's `light` in `buildings.ts`: a torch always, a campfire, an oven
  or a kiln while lit) spreads from its tile out to its reach (6 to 7.5 tiles), the shortest way round whatever stops
  light (walls of every kind, the dungeon's ice door, a wooden door while it is shut, as it is for the players where
  they are: `stopsLight`), falling off with the distance it has come (a diagonal step about 1.4, so it spreads round;
  never slipping between two blockers meeting at a corner); where lights overlap they add up, to full. A wall's own
  tile has none. It is worked out over a square of tiles (`LightMap`) and only again when something it depends on
  changes: a light put down or taken away, a fire lit or gone out, a wall or a door, a door opening or shutting (the
  page keeps a key of all that, `LightTracker` in `light-tracker.ts`, over 128 tiles round you, moved in steps of 8 as you go). Being
  shared, the server can work out the same, for anything in the game that comes to depend on light. The page draws it
  as one texture, a texel a tile, that every lit surface looks up in its shader (`tile-light.ts`, added to every
  MeshStandardMaterial): the light between tiles smoothed between the four tiles round a point, leaving out any that
  stops light (so none leaks through a wall); a wall's tile has the light falling on it (its brightest side's), which
  lights what faces up on top of it (above `WALL_TOP`: not the ground or a floor beside the wall in its tile) and what
  faces back across its top, smoothed between the wall tiles round a point (so it fades along a wall with no seams, and takes nothing from the ground beside it); everything else, a parapet's outer faces too,
  looking half a tile out the way it faces (so a wall's face takes the light of its own side: lit inside a room, dark
  outside); flickering a little in slow waves. However many fires there are, each pixel only looks up four tiles. A
  torch carried (`HELD_LIGHTS`, `heldLightOf`) is a light as one put down is, but from just where its player is (`at`:
  its distance to each tile is from there, so it moves smoothly, not a tile at a time), laid over the lights that stay
  put (`LightMap.fill` over a base) whenever a player carrying one has moved a sixteenth of a tile.
- **Torch** (2 sticks and 2 fiber, by hand): put down like a building, a stick in the ground with charcoal bound on
  top and a flame, after `icons/buildings/torch.png` (drawn at `TORCH_SIZE`, 0.8 of how it is made); it always burns
  and lights the night round it. The building hammer takes it up, and gives it back. Held in the hand, it lights the night
  round whoever holds it.

### Monsters

The skeletons, the skeleton archers, the frost lich and its wisps are **monsters**, not animals (their files in `data/mobs` have an `attack`;
`packages/room/src/monsters.ts`): they have no hunger, sex, stats or breeding, only their hp, armour, speed and size, how
far off they notice a player (`aggroRadius`) and how far from home they chase one (`leash`), their attack, and what they
drop. They reach the pages by their own events (`monster` / `monster-`) and positions (`monsters` in the state message).
Chasing and finding a way round walls is shared with the animals (`packages/room/src/steering.ts`).

- A monster keeps where it is put (a camp's skeletons patrol round their fire; a dungeon's stand in their room) until
  it sees a player within its `aggroRadius` (walls hide you), and then goes for them, calling every other monster
  within `ALERT_RADIUS` (10 tiles) that can see it (a camp's skeleton calls its whole camp); hurt, it goes for whoever
  hurt it, and calls the others the same way. It gives up once the player is
  more than its `leash` from where it keeps, or has been out of its sight for `LOST_TICKS`, and goes back.
- **Skeletons** (80 hp, armour 5) carry a rusty sword, and have two attacks (`"blade"` in `data/mobs/skeleton.json`), each with
  its own pose and sound as it comes (nothing is drawn on the ground), so you can tell them apart at a glance:
  - Close in, a **swing**: it raises its sword up and back over its shoulder (with a creak of bones and a scrape) for
    `swing.windup` (0.7 s), then cuts round it (15 damage and a knockback), leaving a red swish where it cut.
  - From further off (2.5 to 5 tiles), at most every 4 s, and only half the times it could (`charge.chance`, 0.5:
    otherwise it closes in to swing, and thinks of charging again after `charge.cooldown`, so a fight does not open
    the same way every time), a **charge**: it crouches low with its sword drawn back, its
    eyes blazing red and trembling, with a rising rattle, for a second (`charge.windup`). It aims where you were
    `charge.lead` (0.2 s) before, so if you keep moving it ends up a little behind you. Then it **dashes** 5.5 tiles at
    18 tiles a second, straight through anyone in its way (22 damage, knocked on the way it goes), leaning in, a red
    streak and a trail of dust behind it.
  After either it stands a moment (`recover`) before it can attack again. Winding up, swinging or dashing, a skeleton is
  not knocked back or stunned by your hits: get out of the way. They drop bones and essence.
- **Skeleton archers** (60 hp, armour 3) come within 7.5 tiles of you where they have a clear shot and shoot, with no
  line to warn you: a short aim (0.7 s, then 1.15 s before the next) and arrows (14 tiles a second, 20 damage) that fly
  through other monsters and animals. They aim where you were a moment before (`lead`, 0.2 s), so one who keeps moving
  is shot behind; standing still, you are hit. They drop bones and a few arrows.
- The **frost lich** and its **frozen wisps**: see "The dungeon". The **golem**: see "The pyramid".
- **Mummies** (110 hp, armour 4: `data/mobs/mummy.json`) keep tombs in the desert (see "Mummies' tombs"):
  tall, wrapped in yellowed linen, eyes glowing dimly, arms held out in front. Their attack is the goblins' plain one
  (`"melee"`), but they are slow (2.6 tiles a second, well under a player's 6) and tough, and hit harder (20, a little
  more knockback, every 1.5 seconds). They drop nothing yet.
- **Goblin archers** (40 hp, armour 1) and **goblin shamans** (45 hp, armour 1) keep the goblins' camps with them: an
  archer shoots arrows as a skeleton archer does (a bow held out, an arrow nocked while it aims). A shaman (in a ragged
  hood and a bone mask, a crooked staff topped with a green stone that blazes while it aims) lobs a **hex** (`"lob"`):
  a glowing green ball thrown up and over at where you stand, which bursts where it lands (poison billowing out over
  the ground as far as it hurts: 18 to everyone within 1.1 tiles). It comes down `base` (0.6 s) plus a second for every `speed` (7) tiles away it is,
  so even close by there is time to step out of the way. It is heard cast (a rising warble) and bursting (a thump and a
  crackle).
- **Goblins** (50 hp, armour 2: `data/mobs/goblin.json`) keep camps on the meadow (see "Goblins' camps"): small
  and green, big-eared, red-eyed, a crude stone-tipped spear in the fist. Quick on their feet (`speed` 4.8 tiles a
  second, a little under a player's), they **run right up and hit** you (`"melee"`, as a mummy does): once within
  `reach` (0.4 tiles) of you, a plain blow, quick and with little to warn of it (its `windup`, 0.12 s, the spear drawn
  back a touch, then swung across in front of it as it lurches in), for `damage` (44), every `cooldown` (0.9 s). It is a
  plain melee windup (see below): a hit during it stops the blow, and it shows no red mark. Or they **throw** their
  spear (`throw`): each time a goblin is ready to attack it picks which, a throw `chance` of the time (0.3: 30% throws,
  70% blows) and sticks to it until done. A throw is from anywhere within `range` (7 tiles)
  where it can see you: it draws back (`windup`) and throws at where you were a moment before (14), keeping its own,
  then waits its throw's `cooldown` (1.5 s) before its next attack. They drop nothing yet.
- **Plain melee windups**: a mummy's or a goblin's plain blow, a bee's sting, and a wolf's or a scarab's bite each come after a small
  windup (`windup`: 0.3 s in the mummy's `"melee"` and the bee's `"sting"`, and in the scarab's
  `hunt`, each in its file in `data/mobs`; the wolf's is almost none, 0.05 s, so its bite comes almost at once; 0 for none). Unlike a
  weapon's or an ability's windup (a skeleton's swing, a slam), it is not committed to: a hit during it
  stops the attack, and knocks the enemy back and stuns it as any hit does (`damage` in the room's `monsters.ts` and
  `animals.ts`). Getting out of reach does not: begun once you are in reach, it goes through at the end of its windup
  even if you have stepped away since (within `BLOW_GOES_THROUGH`, 3 tiles past its reach, so not on someone taken far
  off meanwhile; in the room's `hunting.ts`); a wolf, a scarab or a bee keeps after you through it, a mummy or a
  goblin stands. All of them go by one rule, `stepBlow` in `hunting.ts` (each creature keeps its `readyAt` and the
  `windup` it is in): a new creature with a walk-up blow uses it too.
  A mummy raises its arms a little as it winds up (`poseMummyArms`); a wolf or scarab draws back with its head up (an
  animal's `windup` act, `poseBite`); a bee shows nothing.
- **Mummies** hit with no mark drawn for it (a walk-up blow has none), but seen: its arms flick up and chop down as it lurches into it. Now and then they **slam** (`slam` in their attack): every `cooldown`
  (6 s; the first that long into a fight), with you within `ahead` + `radius` (0.9 + 1 tiles), a mummy raises both
  arms over its head (`windup`, 0.7 s, the way to you fixed as it starts; nothing stops it), then brings them down on
  the ground `ahead` in front of it: everyone within `radius` of there takes `damage` (65) and is knocked back
  `knockback` (1.2 tiles), with a thud and a red ring on the ground where it came down.
- **Food and potions** (`data/food.json`; the `eat` command in the room's `food.ts`, `effects.ts`): food is eaten
  by holding it and pressing the attack button (it does not attack while you hold it). Most food heals over a while:
  berries 1 a second for 15 s, cooked meat and cooked chicken 2 a second for a minute, bread and fried eggs 1.5 a
  second for 30 s, a breakfast sandwich 4 a second for 5 minutes (`regen` and `seconds`); only one at a time: eating
  another (the same, or any other food that heals) while one works takes its place, from the start; and eaten at full
  health too. Raw meat, raw chicken and raw eggs are not eaten. A **bowl of frostgrass soup** gives 3 more armour for 5
  minutes (`armor`), one at a time (another starts it over), beside any food that heals. A **poisonous mushroom** poisons you (`poison`: 2 health a second, through any armour, for 10 s; it can knock
  you out). A **mushroom** is a **potion**: it heals 25 at once (`heals`), and goes in the **potion slot** (which takes
  nothing else), drunk with F, or eaten held; potions share a cooldown (`POTION_COOLDOWN_TICKS`). A **health potion**
  is one too (20 at once). A **defense potion** is eaten held, as food: 8 more armour for 5 minutes (`armor`; it and a
  bowl of frostgrass soup take each other's place, being of one kind). A truesight flesh is
  eaten held. What you ate that is still working on you shows in the **buff bar** over the left end of the hotbar: the
  food's picture, greying out clockwise from 12 o'clock as it wears off (three quarters gone: grey from 12 round to 9;
  `cooldownPicture` in `ui/buff-bar-view.ts`), with what it does and how long is left in its tip. The server tells the
  page (`effects` in the log); none of it is saved, and a knock-out ends it all.
- **Red marks**: an enemy's attack that lands shows in red what it covered, for a moment: a skeleton's swing and
  dash, a mummy's slam, a scarab's roll (not a mummy's or a goblin's plain blow, a scarab's bite, or any of the golem's attacks) (`enemySwishes` in `game/effects.ts`; the server tells the pages of
  each blow, `struck` in `MonsterInfo`). A `lead` of 0 in any attack aims at where you are, not where you were; and any
  `windup`, `aim` or `recover` (a lob's `base`, a roll's `windup`) can be 0, for an attack made at once.
- **Dust elementals** (70 hp, armour 2: `"dust-elemental"`) keep the mummies' tombs with them: a whirling column of
  sand and grit with two amber eyes, floating, whirling faster as it gathers a **twister** (`"twister"`). Within 8
  tiles it looses one at where you were a moment before: a funnel of dust 0.8 tiles across that blows through
  everything (it is wind) and through you, on to `past` (1.5 tiles) beyond where it was aimed, and sits there spinning
  for `linger` (6 s) before it dies away, hurting each player it passes through or who walks into it, once. They drop
  essence (1 or 2); mummies drop **mummy bandages** (1 or 2), which are a **potion** too (`heals` 15 in `food.json`: in
  the potion slot, drunk with F, healing 15).
- **Bees** (`"bee"` and `"queen-bee"`) are monsters too, so they are drawn, hit and sting like one, but what they do is
  their colonies' (see "Bees", `packages/room/src/bees.ts`): they fly, over anything, and are not bodies.

### Bees

Every beehive, a wild one on the meadow or a bee box, can keep a **colony**: its queen and its worker bees,
counted on the hive itself (its `queen` and `bees`, so a colony is saved with its hive). A bee in its hive is only that
count; one out of it is a monster, and goes back to being a count when it flies home (`packages/room/src/bees.ts`; the
numbers in `data/bees.json`). All of it goes on only where something is going on, as for the animals (near a player,
or in a chunk a player has built in: a bee box keeps working while you are away).

- **Honey**: every `forageEverySeconds` (20) a hive sends a worker out to a sunflower within `forageRadius` tiles of it (one
  picked at random; with none near, none goes out, and the hive makes no honey). It gathers there for `gatherSeconds`,
  hovering, and flies home: the hive has one more honey, to at most `honeyMost` (5).
- **Honeycomb**: **punch a hive** (bare-handed) and a honeycomb comes out of it, one a punch, while it has honey (each
  is one of its honey); the punch does not hurt the hive. A bucket does nothing at a hive. **Honey** is cooked out of
  honeycomb in an open barrel kept at 150° (a campfire beside it): a bucket of honey from each honeycomb, every 20
  seconds (`"barrel"` in `machines.json`). It is a liquid like the rest: drawn off with an empty bucket, poured back in.
- **Anger**: a hive hit (with anything but a fist) or punched sends its workers after whoever did it, a few at a
  time: those out come back for them, and `comeOut` (2) more of those in it come out with each hit or punch (a hive
  destroyed: all of them). An angry bee flies straight at them and stings (`"sting"` in `data/mobs/bee.json`: 4, armour
  counting, every 1.2 s), until they are more than its `leash` (22 tiles) from where it was angered, or gone, or it
  comes into **smoke**: within `smokeRadius` (1) tiles, across or diagonally, of a fire cooking leaves. Then it calms
  down and flies home.
- **A smoked hive**: with a fire cooking leaves within `smokeRadius` tiles of a hive, hitting or punching it angers
  none of its bees (none come out; a punch still knocks out a honeycomb), and destroyed, its workers come out calm and
  follow their queen.
- **The queen leaves** when the last of her workers is killed, or her hive is destroyed (a wild one broken to 0 hp with
  a weapon or tool, a bee box with an axe; its workers come out angry). She looks for the nearest hive with no queen
  in it within `searchRadius` tiles (not the one she left): a wild one left empty, or a bee box. While there is
  none she drifts where she is and looks again every second; once there is, she flies there and moves in. Her workers,
  once they calm down, follow her, and move in after her, each one more in that hive. So the way to move a colony is to
  put a bee box near a wild one and break the wild one. A queen killed leaves her workers drifting where they are.
- A worker is a small striped bee with see-through wings (a blur as it flies); a queen is bigger and richer gold. A
  wild hive is a heap of papery comb in tiers with a dark hole at its foot.
- Saved: a colony with its hive (workers out when the world is saved are back in it on loading); a queen without a home
  with how many follow her (`swarms` in the save).

### Building hammer

The **building hammer** (5 sticks, 1 rope and 5 stone, at the stump; a tool of its own kind, `building-hammer`) is
the only thing that takes down what was built (anything `breakable` in `buildings.ts`: walls, doors, floors, fences,
stations, chests, beds, torches, farmland...) and the camps (`isHammered` in `breaking.ts`). No axe, pickaxe or
other weapon touches them any more ("Only a building hammer takes down what was built."); trees, rocks and the
pyramid's sandstone walls are as they were. Like the spade it works on one tile at a time: holding it, the tile under
the mouse lights up when it is in reach and has something built on it, and the attack button swings at it (the
`hammer` command, `hammerAt` in the room's `hits.ts`): what stands on the tile first, and once that is gone,
the floor under it. Each swing takes one hit, so a building's `hp` in `data/buildings.json` is how many swings it
takes (all 1 for now); one put down before keeps no more hits than that. What comes down gives back its item and what
was in it, as before (`breakStructure`).

### Spades and bugs

`packages/shared/src/bugs.ts` (the rules and `data/bugs.json`), `packages/room/src/bugs.ts` (the bugs), the `dig` and
`release` commands in the room's `commands.ts`, and the page's `game/bugs.ts`.

- **Digging**: holding the **bronze spade** (a tool of the `spade` kind), the tile under the mouse lights up when it is
  within `spadeReach` (3 tiles, to its middle) and can be dug: grass or the desert's sand (not a beach) with nothing
  on it. The attack button digs it up (it does not attack): grass shows the dirt under it, sand a firmer, darker sand.
  Digging it again puts it back as it was. A tile turned (dug or put back) is not turned again for
  `spadeCooldownSeconds` (3: "That ground was only just turned"). It is only how the ground looks: nothing else about the tile changes, and putting it
  back turns nothing up. The room keeps the tiles dug (`dug` in the save) and tells every page (`dug` in the log: all
  of them on joining). The page paints them over each chunk's ground picture (`paintDug` in `render3d/ground-colors.ts`,
  `Ground.paintDugOn` in `ground.ts`, from the picture as it was made, so a tile put back is as it was): dug all over
  but a thin rim, its edge wandering in soft bumps and fading pixel by pixel into the ground round it, so there is no
  hard line; tiles dug side by side run together, and the fade stops at the water.
- **Bugs**: digging a tile up may turn up a bug, by its ground (`digs` in `bugs.json`, each bug's `chance` tried in
  turn): **sand worms** in the desert's sand; **earthworms** and **beetles** on the starter island (the forest's grass); **earthworms**
  on the meadow. A bug is a creature of its own (`Bugs`, a `CreatureSet`): it crawls a short way at a time where it can
  (not into water or anything solid), and goes away `despawnSeconds` (2 minutes) after it turned up. Nothing hurts it:
  every attack but a bug net's goes through it (`catchOnly`). Bugs are not saved. Each has a `bait` value (shown in its
  tooltip), how good a bait it is for fishing (see "Fishing"). Drawn small on the ground: an earthworm a pink worm of beads, a sand worm a thicker,
  sandy one, a beetle a domed dark green shell on six legs (`bug` in `models/animals.ts`).
- **The bug net** (held: a short handle into the rim of a bronze hoop, a pale net hanging under it) swings in a small
  arc (1 tile, 90°), with no step in, and does no damage and breaks nothing
  (`"bug-net"` in `weapons.json`, `"catches": true`). A bug or a bee (a worker or a queen) its swing covers is
  **caught**: gone, and into your inventory as its item (on the ground, with no room); nothing else is touched. A bee
  caught is gone from its colony as if killed (see "Bees").
- **Letting go**: holding a bug, the attack button lets one go where the mouse is, within reach: a bug crawls off from
  there (not onto water or anything solid), and goes away in time as any other. A bee let go flies again: a worker,
  with no home, drifts there; a queen looks for a hive to move into, as one whose hive is gone does.

### Fishing

`packages/shared/src/fishing.ts` (the rules, the pure parts, and `data/fishing.json`, where every number is), the room's
`fishing.ts` (each player's line, run on the server), the `cast` and `reel` commands, and on the page `game/use.ts`
(the click), `game/reeling.ts` (pulling with the mouse), `game/players.ts` (the pose), `game/fishing-sounds.ts` and the
3D view's `updateFishing` (the line and its float).

- **Casting**: holding a **fishing rod**, the attack button casts the line toward the mouse, the rod's `castDistance`
  (4 tiles for the fishing rod). It needs a **bug for bait**, and uses up the best one carried (`bait` in `bugs.json`:
  an earthworm 1, a beetle 2, a sand worm 3). A cast that would land on land is refused, and so is one from further
  than `shoreReach` (2 tiles) from the water the way it is cast ("Too far from the water": `waterAhead`): neither costs
  bait. Every page sees it cast: the rod swung back over the shoulder and whipped out (`CAST_WIND` of the way through,
  `CAST_MS` in all), the bobber flying from the rod's tip in an arc to where it lands. With no fish on, a click reels
  the bobber all the way back in, at the rod's `reelSpeed` (8 tiles a second), nothing biting it on the way; once it is
  within `landReach` of the player the line is gone (no fish, the bait gone).
- **The bite**: after `biteSeconds` (3 to 10 with an earthworm), sooner with better bait, a fish bites: one of the fish
  of the water the line landed in, each by its `chance`, a `better` one more often with better bait: the **shallow
  sea** (on the shelf) an **anchovy** (or a **goldfish**), a **river** a **catfish** (or a **rainbow trout**), the **deep
  sea** a **bass** (or a **surgeonfish**). The water is `fishingWaterAt`.
- **The fight**: the fish starts where the line landed, and swims in bursts: every `waitSeconds` or so it swims off for
  `burstSeconds` with a `strength` picked at random, within `cone` (120°) of the way the line was cast (away from the
  player; that never changes), and only while it is in water; the water slows it (`friction`). The player is
  **rooted** while fishing (on the page too, so the two agree). **Holding the attack button** pulls the fish straight
  toward them; dragging the mouse across the line while holding it turns the pull that way, the further the more (fully
  sideways at `FULL_SIDE_TILES`, 3 tiles on the ground; a drag along the line does nothing: `reelSide`). The pull is
  always as strong (the rod's `pull`); it moves the fish less the heavier it is (`mass`). The page sends the `reel`
  command as it changes (the side, in steps of 0.05, or let go). Pulling strains the line (`tensionPerSecond`), which eases off when not pulling
  (`easePerSecond`); both the pull and the strain are more the faster the fish swims against the pull (one more for
  every `against` tiles a second of it). **Mirroring its runs pays**: pulled against the way the fish is running (its
  run, not where it drifts), the pull alone is more, not the strain, by up to the rod's `counter` (0.4: 40% more
  pulled straight against it, 20% at 60 degrees off, nothing side-on or between runs), so a fish running off to the
  right is best pulled with the rod to the left. The line **snaps** at the rod's `snapTension`, or once the fish is further
  than its `lineLength`; the fish is **landed** within `landReach` (2.5 tiles) of the player, into their things (at their feet, with
  no room). A fish never goes onto land: it is stopped at the water's edge and slides along it (one way at a time, in
  `stepFight`), so `landReach` is more than `shoreReach`, for a fish pulled to the edge to be landed from wherever a
  player can cast. It ends too if they hold another slot, the rod leaves its slot, or they are moved at once (a respawn,
  knocked out, the dungeon's stairs). It runs on the server: online, a pull takes a round trip to tell on the fish (the
  player's own rod shows it at once).
- **What is drawn and heard**: every line out goes in the state message (`fishing`: where its bobber or fish is, its
  tension, whether a fish is on it, and the side it is pulled to). The player holds the rod out over the water
  (`fishing-rod` in `heldModel`: 1.25 tiles, jointed in sections; the `fish` pose), tipped up and back and bent toward
  the line the more the tension (`ROD_BEND`, more toward the tip), and turned with the arms to the side it is pulled to
  (`SIDE_TURN`); the line runs from the rod's tip (`rod-tip`) to a red and white bobber, or, once a fish is on, a dark
  fish shape (`fishingFloat` in `models/effects.ts`), facing the way it is running, a pale wake behind it while it runs
  (the state message carries each run's way), and between runs the way it last ran. A fish taking the bobber makes a small splash there
  (`fish/splash`), and the rod creaks once the tension is past 70%, more and more often to breaking point (`fish/creak`,
  `creakEvery`), heard by others near too. The player is told when the line snaps; a fish landed shows coming into their
  things.

### Animals

Animals wander in herds, keeping near others of their kind, and graze. **Each island keeps its own population** of each
kind that lives there (`biomes` in each animal's file: chickens and deer in the forest, wolves in the mountains, cows on
the meadow, spiders and scarabs in the desert): `population`, so many for every 10,000 tiles of the biome
(chickens 4, deer 3, wolves 3.5: on a large world about 15 chickens, 11 deer and 12 wolves). A new world is stocked
to that from the start (`Animals.populate`). Then every 30 seconds (`POPULATE_EVERY`), each biome a player is on is
counted, and each kind with fewer wild ones there than it should have gets a herd half the time (`POPULATE_CHANCE`),
the kind furthest short first, somewhere on the biome's open ground at least 40 tiles (`SPAWN_AWAY`) from every
player, so herds are never seen turning up. Only wild ones count (your own, ones you have led, fed or bred, do not),
and none is ever let go.

**Animals are only run where something is going on** (`isActive` in the room's `animals.ts`): within
`ACTIVE_RADIUS` chunks of a player (one more than the chunks a page is shown, so none is seen standing still), or in a
chunk with something built in it (anything not `natural`: a fence, a feed trough, a chest, a campfire; worked out every
2 seconds, `builtChunks` in `game-room.ts`), so a farm goes on while its players are away. Everywhere else they wait
as they are (they do not get hungry, grow up or wander) until someone comes back. One on a rope is always run. How fast they get hungry, grow, breed and so on is each kind's `life` and `stats` in
its file in `data/mobs`; the rest is at the top of the room's `herd-life.ts` (eating, breeding, running), `animal-hunting.ts`
(hunting) and `animals.ts` (spawning). Animals have armour too (`armor`):
chickens and deer none, cows 1, wolves 3, scarabs 4.

- **Deer** are skittish (`temper`): one runs from any player within `fleeRadius` tiles, or that hurts it, at
  `fleePace` times its speed (faster than a player runs), and its herd runs with it. Hunt them with a bow or sling. They eat berries from a feed trough, which is how they are bred. They drop meat (raw meat) and hides.
  A deer is heavy on a rope (`mass`): it keeps running from you, and drags you along rather than being led.
  Running, it looks ahead for where the land runs out (`fleeTo`): straight away from you if it can, else turned aside
  a sixteenth of a turn at a time either way, taking the way that leaves it furthest from you, so it runs along the
  shore and out of a corner rather than into the water. Only the shore and ponds are looked for: fences are not, so a
  herd can still be penned in.
- **Cows** live on the meadow (`population` 6), wandering in herds and grazing like the rest. Their **bulls** stand up
  for the herd (`guard` in its file): a cow (or a bull) hurt by a player angers every grown bull within `radius`
  (12) tiles of it, and they go for that player (marked angry), at `pace` (4.5) times their speed, faster than a player
  runs, for `fastSeconds` (5), then at `slowPace` (2), butting them for `damage` (15) when they catch up (a `windup` of
  0.3 s, which a hit stops; every `cooldown`, 1.5 s). A bull hurt itself goes for them rather than running; a cow runs
  as before. Once the player is more than `leash` (10) tiles from a bull, it calms down and walks back to where it was
  when it was angered. A bull on a rope is left out of it. Farm bulls too, not only wild ones.
- **Spiders** (30 hp) live in the desert, each **alone** (`solitary`: one turns up at a time, its sex by chance, and it
  never goes back to others of its kind). Skittish like deer: one runs from any player within `fleeRadius` (4) tiles at
  `fleePace` (7) times its speed, turning aside along shores rather than into a corner. Each keeps to a **home**
  (`home`): the spot it turned up on, which it walks back to whenever it is not running or eating, and only wanders a
  little way (1.5 tiles) round; saved with it. Led on a rope (or tied to a fence) once, it has none from then on. Now and then (`webs`: about every 40 seconds) a spider spins a **cobweb** on a
  free tile within 3 tiles of it, while fewer than 5 (`most`) of the cobwebs it has spun still stand, wherever it has
  wandered since (it keeps them, in the save too): only once one is broken does it spin another. Cartoonish, like the
  rest: a huge striped abdomen, a small head with two dark eyes (and four little ones) and fangs, and thick legs arched high, knobbed at the
  knee. It walks on its eight
  legs, every other one stepping together (`gaitCrawler` in `creature-poses.ts`, which a scarab's six use too). They eat **meat** (`#meat`) from a feed trough, which
  tames them (no longer wild) and, as for any animal, two well-fed adults of each sex breed. They drop nothing yet.
- **Wolves** (70 hp, armour 3, a bite of 12; each bite seen as a lunge, the head dipped, `poseBite` in `creature-poses.ts`, with no mark) are hostile and territorial (`hunt` in `data/mobs/wolf.json`): a wolf leaves a player alone until they come
  within `aggroRadius` tiles or hurt it, and then it goes for them, and so does every wolf of its pack within
  `packRadius` tiles. They chase at `pace` times their speed (faster than a player: you cannot outrun them), bite for `damage`
  every `cooldown` seconds from close up (their size and yours, and `reach` between), and **never give up** once they
  have gone for you, however far you get (they stop only if you leave the game; or are killed), so long as they can get
  at you: a wolf that has come no nearer you (by half a tile) and not bitten you for 8 seconds (`UNREACHABLE_TICKS`:
  you are over a fence or water) gives up, and leaves you alone for 30 seconds (`IGNORE_TICKS`) unless you hurt it. So
  penned wolves go back to eating from their feed trough and breeding while you stand by. With `flank`, a pack does not run straight in: they spread round you
  `FLANK_RING` tiles out, at least `FLANK_SPREAD` apart, and dart in to bite from their side, falling back between bites
  (`flankPlace` in the room's `animal-hunting.ts`). Fences keep them out. **Hit one and it backs off**: out to that ring round you, on
  its own side, and it does not bite again for its `recoil` (1.2 s, in its `hunt`; counted from the end of the hit's
  stun), so you are not bitten straight back. They drop hides and fangs. Wolves have **no home**: they
  wander where they like, but each belongs to a **pack** (`pack`, saved; a pup is its mother's), keeps together with
  its own, and **keeps away from other packs**: with a wolf of another pack within half of `territory` (18 tiles), it
  walks off away from it. No new pack turns up within `territory` (36 tiles) of another pack's wolves. So penned with a
  feed trough of meat, they eat and breed like any animal.
- **Scarabs** (45 hp, armour 4) live in the desert in **packs** (3 to 5), hostile like wolves (`hunt` in
  its file): one gets mad at a player who comes within `aggroRadius` (5 tiles), or hurts it, and its whole pack
  within `packRadius` comes with it. They chase you and **bite** like wolves (`damage` 8 within `reach`, every
  `cooldown`, 1.2 s; a lunge with its head dipped, nothing drawn for it) for a while: `chaseMin` to `chaseMax` (1 to
  3.5 s), picked by chance at the start of a chase and after each roll, so a pack does not all roll at once. Then, from
  wherever it is, a scarab **rolls** (`roll` in their `hunt`; killed, a scarab drops 1 or 2 **scarab shells**): it curls up (`windup`, a quarter of a second: its legs
  drawn in, rearing back and shaking, with a dry clicking), the way to you fixed as it starts, then rolls that way in a
  straight line, tumbling over and over, at `speed` (13 tiles a second), on to where you were and `past` (3 tiles)
  beyond, never more than `distance` (9 tiles), or until something stops it: straight through whoever is on its line
  (`width`, 0.6 tiles; the roll's `damage`, 16, each once, knocked on the way it rolls), a rumble and a red streak
  along it. Then it chases and bites again. They chase at `pace`, a little slower than you run. Hit, it stops curling
  up or rolling and does not bite for its `recoil`, but keeps coming at you (it does not back off as a wolf does;
  its roll then comes as soon as the recoil is over, if it was due). They eat **cactus** from a feed trough, which tames them (no longer wild) and, as for any animal, a
  well-fed pair breeds; like wolves, penned ones still go for you. A cartoonish beetle with a huge, high, shining dome of
  a back split down the middle and swelling round and full behind, a small head with a toothed scoop and dark eyes,
  clubbed feelers and six stout legs knobbed at the knee: a male dark green-black with a horn curving up off
  his head (a great one) and a short one on his thorax, a female bronze-brown and hornless. They drop nothing yet.
- **Noticing.** A hostile animal only notices a player it can see (a dungeon's walls hide you), within its
  `aggroRadius`.
- **Unclumping.** Animals and monsters of the same kind that come closer together than a body's length (their
  `size`) push each other apart a little, harder the closer they are, so a pack or a camp spreads out rather than
  standing in one heap (`unclump` in each creature's file: tiles a second, right on top of each other;
  0 for none; `unclump` in the room's `creatures.ts`). Different kinds do not push each other this way. Not while
  a skeleton dashes or a scarab rolls; and one just hit (stunned) is not pushed, the other moving off it instead, so
  one knocked back into another is not shoved back onto you. The frost lich and its wisps have 0 (wisps keep apart their own way).
- **Pathfinding.** A hunter whose straight way to you is blocked (a wall, a fence, a tree) finds a way round over the
  tiles near it (`findPath` in `steering.ts`, shared with the monsters), never cutting corners; wolves only flank in
  the open.
- **Male and female** look different at a glance: a bull is dark, with long horns sweeping out and then forward and
  up (smooth, tapering, pale and darkening to their points: `cowHorn` in `models/animals.ts`), a cow pied with an udder and
  shorter horns curving up; a rooster
  has a tall comb and a dark sweeping tail, a hen is brown with a small comb; a buck has antlers; a male wolf is bigger
  and darker with a heavy black mane; a male scarab is horned.
- **Hunger.** It fills from 0 to 100% over `hungerMinutes`. At `hungryAt` or more an animal goes for the nearest tuft
  of grass within `grassRadius` tiles and eats it (taking `grassFills` off its hunger); at half of `hungryAt` it only
  nibbles grass right beside it. Not well fed and at half of `hungryAt`, it goes to a feed trough with food it likes
  first, however near the grass is (a chicken goes to its seed box, not the grass through the fence); with such a box
  in reach (`FEEDER_RADIUS`, 10 tiles) it never grazes, and while well fed it does not eat at all, so a farm's
  planted grass is left to grow. On its way to
  food it looks again every second or two, and goes for what it would pick now (a box filled meanwhile); food it could
  not get to (it got stuck: grass through a fence) it lets be for 20 s (`SHUN_TICKS`, `foodGoal` in `animals.ts`). Grass never makes it well fed; a feed trough does, for `wellFedMinutes`.

- **Stats and genetics.** Every animal is male or female and has stats: a cow its meat, milk and growth time; a
  chicken its meat, egg lay time and growth time. A wild one gets each stat's base give or take its spread
  (`stats` in its file).
- **Breeding.** Two adults of a kind, one of each sex, both well fed (from a feed trough), not bred in the last
  `breedCooldownMinutes`, and within 8 tiles of each other, go to each other and have a baby, however many of the kind
  are about already (a farm grows as big as you keep it fed). Breeding uses up being well fed. The baby's stats are the average of its parents', give or take a little.
  It is drawn small and grows up over its growth time.
- **Products.** A hen lays an egg on the ground every egg lay time. A cow builds up milk (one every `milkMinutes`, up to
  her milk stat); right click her holding an empty bucket to milk her: it becomes a bucket of milk, one bucket
  a click, and she keeps the rest of her milk for the next.
- **Food and gates.** A hungry animal goes for a feed trough with something it eats over grass it can see. It only goes through an open gate to get to food, or on a rope; wandering, it stays on its side.
- **Killing.** A grown animal drops about its meat stat in meat (meat or raw chicken) and its hide or feathers; a
  baby drops nothing.
- **Debug view (F3):** hover over an animal to see what it is doing, its sex, age, hp, hunger (and where it counts as
  hungry), whether it is well fed, who leads it, and its stats against its kind's wild range.
- **Sapling**: planted from an acorn with a right click. It grows a stage on each of its random ticks (see below) and
  becomes a tree after four, about 45 seconds on average. Punching it digs the acorn back up.
- **Berry sprout**: planted from berries. It grows a stage on each of nine random ticks (`SPROUT_STAGES`, about 100 seconds in all),
  drawn as a young clump of light green leaves with no berries that gets bigger each stage, then becomes a full bush
  with berries; punching it before then gives the berries back.

What a punch knocks loose lands on the ground round the plant, between half a tile and a tile from its middle. Walk
within a tile of an item to pick it up (once it has lain there `PICKUP_DELAY_TICKS`, so it is seen landing; what does
not fit stays on the ground); what you pick up is listed over the hotbar on the right. Items left lying are gone after
two minutes (`DROP_LIFETIME_TICKS`). A health bar shows over a plant that has been punched. You reach 10 tiles from where you stand.

The inventory is 27 slots and, under them, the 9 slots of the hotbar. The **Gear** panel, at the left of every other
panel whenever the inventory is open (`gearPanel` in `ui/inventory-view.ts`), has the rest: the three armour slots in a
column, beside a picture of your character (in what you wear, holding what is in the hotbar slot picked) and your pet,
standing slightly in front of you and to the side (`render3d/gear-preview.ts`: a small renderer of its own, drawn only
when what it shows changes, in a midday light of its own). Click and drag sideways on either to turn it round. Under
them is a row of four **accessory** slots, empty boxes for now (accessories are not in the game yet: nothing goes in
them), and along the bottom the ammunition, potion and pet slots and the trash. The **ammunition** slot
takes only arrows and sling stones (items tagged `ammo`), which go there first when picked up, and are shot from it
first. Beside it is the **potion slot**, which takes only potions (a mushroom): F drinks from it (more of what is in it
goes there by itself when picked up). While the potion cooldown runs, the potion last taken (a health potion, a mushroom:
from the slot, held, or out of a lunchbox) shows over the potion slot, grey when taken and its colour coming back clockwise from
the top as the cooldown runs (brighter and brighter) until another can be taken, how long is left in its tip (`potionCooldown` in `game/use.ts` and `ui/hotbar-view.ts`). Then the **pet slot** (`PET_SLOT`), which takes only a pet: the pet in it is out, at your side (see "Pets").
Last is the **trash** (`TRASH_SLOT`, with a red bin in it). There are no words on these slots: each
has a faint picture of what goes in it while it is empty (a helmet, a tunic and a boot for the armour, an arrow, a
flask, a paw; `SLOT_MARKS` in `inventory-view.ts`), and a tip on hovering. The trash: it holds one stack, which nothing goes
into by itself and which does not count as yours for crafting; put another kind of item there and what was in it is
thrown away for good; put more of its kind there than it has room for and the oldest of it goes, so stack after stack
of one thing can be thrown away. Drag a stack onto any slot, of your inventory or of what is open: onto a stack of its kind it
fills it up to a stack and the rest stays where it came from; onto another kind they swap. Drag with the right button
to move half a stack; drag with the middle button to leave one on each slot it passes over. Drag a stack off the panels, out over the world, to drop it on the ground there (a tile and a half off, towards where
you let go; it never lands past a fence or a wall); let go over the hotbar, the map or anything else on the page and
nothing is dropped. With a building open, click a stack to move it across, right click to move
half of it, middle click to move one (hold the middle button still and, after a moment, one after another, faster and
faster); Shift-click to move every one of that kind. Put into a building, it comes from the stack clicked first, then
your ordinary slots: never your potion, ammunition, armour or trash slots (unless that is the one clicked), and Store all
leaves them too (`transferItems`); taken out of one, the stack clicked comes out first, from that slot (a kiln's fuel clicked is its fuel, not the logs in it to burn
into charcoal: `takeFromBuilding`). With only your inventory open, click a stack in the hotbar to move it up into the inventory (as
high as it goes), or one in the inventory to move it down into the hotbar. Over a stack, 1–9 swaps it with that hotbar
slot. Moving items makes a soft tick. An open chest or station closes as soon as you walk out of reach.

**Chests** have a name (type it in the box at the top of the chest; it shows over the chest when you hover it), **Sort**
(stacks merged, in item order) and **Top up** (each stack the chest has is filled to a full stack from your inventory,
not the hotbar, and no further: nothing new goes in), on the left under its slots, nearest the inventory; **Store all**
and **Take all** are kept apart from them, on the right (as on any building's panel). A chest, or anything else opened
that is not a machine, goes at the right of the inventory (a machine's panel goes over the inventory, its recipes at
the right).

Solid things stand in the way with their own shape, not their whole tile (each kind's `bounds` in `buildings.ts`): a
tree's trunk, a barrel's round, a drying rack's frame from post to post (nobody walks through it). Each is one of a few
standard sizes (`FOOTPRINT`: `block` for the stations, fires, chests, feed troughs, wells and rocks; `small` for a
barrel; `trunk`; `frame`), never a size of its own, so two things side by side line up exactly and leave no small lip
to catch on; a new building picks the nearest one and its model is fitted to it. And a player walking straight into
the very edge of something (within `CORNER_SLIP`, a quarter of a tile, of its corner) slips round it instead of
stopping dead (`slipAround` in `movement.ts`).

**Crafting** by hand (the first tools, and the stump) is to the right of the inventory (with no chest open): a grid
of pictures that scrolls, in the groups every recipe book has (the `"player"` station in `data/stations.json`; see the workbench),
what you cannot make yet greyed out. Click one to see what it takes (green where you have enough,
red where not) and craft it. Fiber makes rope (three to one), and sticks, rope and flint make a makeshift pickaxe or axe (2 rope each) or
knife (1 rope) (the knife cuts grass for
straw and kills animals faster). Hover over any item for its name. The recipes are `"player"` in `data/stations.json` (a recipe's `number`, which a `craft` command names it by, is its place in that list, from 1, as every recipe's is: a
station's, the loom's, the altar's, which a `work` command names); tools do not stack (`"stack": 1` in
`data/items.json`). What each weapon and tool does to what it hits is in `data/weapons.json` (see "Fighting").

The world grows trees (scattered, and thicker where a forest is), bushes (in patches of 1–5), rocks (in groups of 2–5) and flint, from the
seed: every chunk with land in it, both islands whole, when the world is made (`islandChunks` in `terrain.ts`;
`growIslands` in `game-room.ts`, a fraction of a second; a world saved before that gets the rest when it is loaded),
and any other chunk the first time a player comes near it. How much grows is `DEFAULT_PLANT_GENERATION` in `world-gen.ts`
(trees in the open and in forest, how much is forest, how often a bush patch or a group of rocks appears and how many
it has, flint per 1000 tiles, and the clearing round the spawn); a game can be given its own with the room's
`plantGeneration` option. Nothing grows within five tiles of the spawn. A player inside something solid (a tree
that has just grown where they stand) is pushed out to the nearest place they fit.

**Put away for later:** no item puts down the factory's belts and extractors yet. The simulation runs them, whatever
`place` puts down is linked to the factory round it (`putDown` in the room's `commands.ts`, by `linkSpecsFor`), and
the `build` command makes the factory's buildings out of nothing while item spawning is on (as `give`; refused
otherwise), for trying it out and for its tests.

### Pets

A **pet** (`data/pets.json`; `packages/shared/src/pets.ts`, the room's `pets.ts`, `game/pets.ts` and
`ui/pet-menu-view.ts`) is an item: put it in the **pet slot** (beside the potion slot in the Gear panel) and it is out, at your side, for as
long as it is there (it is kept in the save with the rest of your things); take it out and it is gone. There are two, after
`icons/pets/`: a **straw golem** (5 essence, 20 straw, at the stump), and at the altar a **wolf** (10 fangs, 10 hide, a
lich core).
- **It keeps near you**: within its `wander` range of you (4 tiles) it is left be, standing where it is; once it is
  further off (you having walked on), it comes back towards you until it is within its `settle` (2 tiles) of you, and
  stops there: as fast as you walk at its `catchUp` (1 tile) past its `settle`, slower nearer and faster further in
  proportion, up to `fastest` (1.6) times as fast and never slower than a quarter (`followSpeed` in the server's
  `pets.ts`), so when you run in a line it catches up, then keeps pace behind you rather than stopping and starting. It walks round what is in its way (as a monster does) or, if it `flies` (none
  does now), straight over everything, hovering. Fallen more than its `teleport` (14
  tiles) behind, or stuck (no nearer for its `stuck`, 2 s), it jumps to you; and when you are knocked out, or go back to
  the spawn or your bed, it jumps to you where you wake. Nothing hurts it, and it is no body: it goes through creatures
  and players.
- **Hold right click on it** (your own; a ring shows under it when the mouse is over it) for its **menu**: a ring round
  where you pressed, cut into four wedges, each with a picture and a name; the one you move towards is lit and picked as
  you let go (let go in the hole in the middle for none). **Aggressive**:
  it goes for any monster (bees only once they are angry) or hunting animal within its `range` (7 tiles) of you; never
  cows, deer and the like. **Defensive** (how it starts): anything after you. **Neutral**: anything you have hurt, or that
  has gone for you, in the last `NEUTRAL_MEMORY` (10 s). It gives up whatever gets further than its `leash` (12
  tiles) from you, and leaves alone for a while what it cannot get at. Its mode marks its choice in the menu; it goes
  back to Defensive when you join again. **Pet** brings it up to you, and you pet it: you bend down and stroke it, and
  it is glad (the golem waves its arms, the wolf sits wagging hard), for 2 s.
- **It fights** for you as long as you are up, its hits yours as far as what it hits is concerned (it goes for you):
  `damage` (less the target's armour) every `cooldown`, from `reach` beyond its edge, knocking it back `knockback`;
  what it kills drops what it drops on the ground. Its `style`: the straw golem **rushes**, straight at it, hitting
  whenever near enough (punching with both arms; in reach after its step on a tick counts, so it lands its hits on
  something walking away rather than always finding it a step off again); the wolf **stalks**: it waits `stalk.distance` (2.5 tiles) off, crouched low, for `stalk.wait` (0.8 s), darts in at
  `stalk.dash` times its speed, bites once and backs off again. A pet's hits can **poison** (`poison`: so much health a
  second for so long, a new hit starting it over), though none's do now.
- **Poison** (on creatures and on players) hurts twice a second (`POISON_EVERY` in the room's `effects.ts`), all
  that has come due since at once, and its damage numbers rise in green (`POISON_NUMBER` in the page's
  `game/effects.ts`; `pz` in `MonsterInfo` and `AnimalInfo`, `poison` on `hurt` and on a creature's going), with no
  spark or cry.
- **Creatures have effects too** (`afflict` and `stepEffects` in the room's `creatures.ts`, the same `effects.ts` as
  players'): poison hurts them through any armour (true damage), whoever's pet it came from being who they go for, and
  a poisoned one is drawn green (`fx` in `MonsterInfo` and `AnimalInfo`). Armour and healing effects work on them
  as on players, though nothing gives them any yet.
- Walking, the straw golem waddles on its stubby legs, rocking side to side and swinging its arms; the wolf pup trots, wagging its tail (`posePet` in `creature-poses.ts`). It jumps in in an
  arc, growing as it comes.

## Art

The world's models are built in code (`apps/client/src/render3d/models/`; there are no model files yet). The pictures
under `res/` are the items' icons, shown in the inventory, the hotbar and the recipe lists, and for items lying on the
ground: each item's is its `icon` in `data/items.json` (or `icons/items/<key>.png`). What only flies (an icicle, a hex:
category `projectile`) is never had, and is not in the item spawner.
**To replace one, save a PNG at its path.** The game uses the file wherever there is one and draws a stand-in where
there is not (a gem in the item's colour, or a little picture for a few); no code changes (`apps/client/src/ui/icons.ts`).
The dev server picks a new file up on reload (a hosted build needs `npm run build`). Square pixel art at 32 or 64 pixels
looks best.

## Sound

The sounds are in `apps/client/src/audio/sounds.ts`: punching a tree (`punch-wood`), punching a bush or sapling
(`punch-leaves`), hitting a rock (`punch-stone`), a tree falling (`break-tree`), a bush cleared (`break-bush`), a rock
broken (`break-rock`), the attacks (`attack-jab`, `attack-swing`, `attack-thrust`, `attack-shoot`, and `attack-draw` as
a bow is drawn or a sling whirled), a charged attack ready to let go (`charge-ready`) and let go (`attack-spin`,
`attack-slam`, `attack-dash`), a skeleton raising its sword (`monster-raise`) and crouching to charge
(`monster-charge`), a creature hurt (`animal-cow`, `animal-chicken`, `animal-deer`, `animal-wolf`,
`animal-skeleton`, `animal-spider` (a hiss), `animal-scarab` (a knock on its shell), `animal-goblin` (a squeal), `animal-mummy` (a groan), `animal-bee` (a buzz), `hit-animal`), a scarab curling up
(`animal-curl`) and rolling (`animal-roll`), being hurt yourself (`hurt`), the lich casting (`cast`) and its blizzard
(`blizzard`), a spike trap set off (`trap-click`) and its spikes coming up (`trap-spikes`), planting (`plant`), picking
an item up (`pickup`), pushing through a bush (`rustle`), eating (`eat`), sleeping (`sleep`), crafting (`craft-one` for
a click, `craft-some` for shift, `craft-all` for ctrl, and `craft-fail` when it cannot be done: nothing to make it from,
or the output slot full of something else), and footsteps (on a raft's logs, a hollow wooden knock: `step-wood`; only
walking about its deck makes them, not the raft drifting). Each is made up with Web Audio until there is a file for it.
**To replace one, save a file under `res/sounds/`** named after it, with any number of numbered variants picked at
random: `punch-wood.ogg`, `break-tree.ogg`, `step-grass.ogg` or `step-grass-1.ogg`, `step-grass-2.ogg`, ... (`.ogg`,
`.mp3` or `.wav`).

**Where a sound comes from.** What happens in the world (hits, attacks, creatures, traps, spells, other players) is heard
from where it happens: quieter the further off it is, panned to its side, and not heard at all beyond `HEAR_RADIUS` (26
tiles). What the other players do (their footsteps, their attacks, their being hurt) is heard too, under a volume of its
own.

**Esc → Settings → Audio** has a master volume, and under it one for effects (punching, falling, planting, picking up),
one for footsteps (steps and rustling) and one for **other players** (half to start), and a mute. They are kept in the
browser.

**Each sound's own volume** is `SOUND_VOLUME` at the top of `sounds.ts` (1 as made, 0.5 half as loud, 2 twice as
loud), on top of the settings: tweak it to balance the sounds against each other. Footsteps are at 0.45, the rustle
of a bush at 0.6, everything else at 1.

**A new sound** is a recipe in `RECIPES` in `sounds.ts` (its key there is its name, which is all the names there are:
`SoundId`) and its volume in `SOUND_VOLUME`; the compiler asks for the volume if it is left out.

Footsteps sound like the ground underfoot: `surfaceAt` says what surface a tile is (`grass` in the forest and on the
meadow, `sand` by the sea and all over the desert, `stone` on the mountains' bare rock, `snow` exactly where the ground is drawn white (`snowOnTile` in
`packages/shared/src/terrain.ts`, which the ground and the map use too), `ice` in the ice crypt, `stone` in the pyramid), and each surface has its own
`step-<surface>` sound. A new surface is a name in `Surface`, a case in `surfaceAt`, and a recipe in `FOOTSTEPS` (with
its `step/<surface>` entry in `RECIPES` and `SOUND_VOLUME`) or files of its own.

## Networking

The server is the authority. For the factory it sends the **inputs**, not the state: every client runs the same
deterministic simulation of the chunks near it, a few ticks behind the server, driven only by the server's log. Players'
positions are ordinary state replication.

**The mobs** (the animals and the monsters) are not part of that simulation: they cross chunk edges freely, so the
server alone runs them (`packages/room/src/mobs.ts`). Where the ones in a player's chunks are goes with the players'
positions in each state message (`mobs`), and pages draw them a little in the past like other players; what each one
is (`MobInfo`: kind, hp, what it is doing; an animal's sex, stats, growth, hunger, who leads it) goes on the log, whole
when it comes near (`mob`), then only what has changed of it, whenever something has (`mobChange`: an `InfoChange`, in `packages/shared/src/info-change.ts`, each
changed field's new value, or null for one it no longer has; the page's `FactoryMirror` puts it together again and hands
the rest of the page the whole info), and when it goes (`mobGone`). The server works each creature's news out once a
tick for everyone near it, and keeps it from one tick to the next to compare with (`CreatureNews` in
`chunk-sync.ts`, one for each kind of creature). A creature's position goes in full (`[ID, x, y]`) only while it moves, and for a few ticks after
(`POSITION_REPEAT`, 4: the state messages are not sent again if lost), and once a second besides
(`POSITION_REFRESH`); otherwise as only its ID (a `Sighting`), and the page draws it where it was last sent. One
shoved about by a unit or two (a crowd in a pen) is not moving: it is sent again only once it is more than
`POSITION_BAND` (2 units, a 128th of a tile) from where its page was last told it is (see `CreatureNews.sightings`). What they do
to the world (grazing a tuft, eating from a feed trough, laying an egg) is logged as world events like a command's.
Pets are the same, with their own events (`pet` / `petChange` / `petGone`) and positions (`pets`), and so are bugs
(`bugs`): every kind of creature is one of `CREATURE_KINDS` in `protocol.ts`, with its info in
`CreatureInfos`, its events made from its name (`CreatureEvent`: what it is in `info`) and its state message field in
`SIGHTINGS`. A rope
pulls the player on the server (the spring: `ropeForce`, `ropeStep`); the page pulls its own predicted player the same
way, towards where it reckons the animal is now (`TETHER_AHEAD` ticks past the newest position sent, going on as it
was going: `RemotePlayers.ahead`), not where it is drawn (a little in the past), so being dragged feels immediate. The
player's rope speed is part of what the page replays its inputs from: the server sends it with the player's position
(the state message's `rope`). A spring is forgiving of the page's guess being a little off (a little off makes a little
difference), so the reconcile only has to tidy up.

### The factory is deterministic

- Everything in the simulation is a whole number: positions are fixed-point units (`SUB` = 256 to a tile), times are
  ticks (`TPS` = 30). No floats are read or written by the simulation.
- Random numbers come from seeded integer hashes and generators (`rng.ts`); world generation (`world-gen.ts`) is a pure
  function of the seed and the tile, so the ground is never sent: every client works it out.
- Everything is walked in a stable order: chunks by chunk ID, buildings by entity ID, links by link ID. Never in the
  order of a hash map.
- **Random ticks** (`Chunk.step`): each tick, after its buildings have moved, every chunk gives `RANDOM_TICKS_PER_CHUNK`
  of its tiles a random tick, picked by a hash of the seed, the tick and the chunk. Every copy of the chunk picks the
  same tiles, so growth is random to a player and identical everywhere. A sapling grows a stage on each.
- Plants are generated by the server, not by each client: when the world is made for the islands (and the first time
  a player comes near any other chunk), the server grows its trees and bushes (`plantsInChunk`) as ordinary buildings, and clients get them in the chunk's snapshot. After
  that they change like anything else: a punch is an `hp` world event, a fallen tree a `remove`.
- **Items on the ground** (`sim/drops.ts`) belong to the chunk they lie in (with what each carries), are part of its snapshot and its hash, and
  change only by world events from the server (`dropAdd` when one lands, `dropRemove` / `dropCount` when it is picked up or
  expires). Any number can share a tile. The server decides pickups each tick, after movement.

### Chunks, ports and links

The world is split into chunks of 32 × 32 tiles (`sim/chunk.ts`). Anything that crosses from one building to another
goes through a **port**: a building's output port offers an item (the item waiting at the end of a belt, or the first item
in an inventory) and its input port takes items in (`sim/ports.ts`). A **link** joins an output port to an input port by
the two buildings' IDs (`sim/links.ts`). The server works out the links when a building is placed (a belt facing into
something, an extractor with an inventory behind it) and sends them to every client that simulates either end, so a
client never has to look into a chunk it does not have. A chunk never reads another chunk's memory.

Each server tick (`GameRoom.step`) is `TICK_STEPS` in `game-room.ts`, in order, each a method of the room's (machines,
movement, rafts, hand crafting, bodies, dungeons, knockbacks, pickups, commands, creatures, combat, wild, buildings, warps,
phase A, phase B, phase C). What must come before what, and why, is `TICK_ORDER` beside it, checked as the module loads:
a step moved to where it breaks one of those fails at once. Each part of the game is handed a context made once (see
`makeContexts`), always on the tick being worked on. In short:

1. The buildings the server alone runs do what they do (see "Where a building runs").
2. Movement inputs are played.
3. The commands due on this tick run, in order of (tick, player ID, sequence). What they change is written as world
   events (`sim/world-events.ts`) that the server applies to its own world with the same function the clients use.
4. **Phase A** (`FactoryWorld.stepInterior`): each chunk moves its own buildings on (belts move items, the machines that
   run in lockstep work) and leaves what is to go elsewhere in output ports.
5. **Phase B** (`FactoryWorld.exchange`): the links, in ID order, each move at most one item from an output port to an
   input port if the receiving end takes it. This is where global networks (power, item teleporters) will resolve too.
6. **Phase C**: each client is sent its part of the log for the tick. For a link whose ends a client both simulates, it
   works the link out itself. For a link where it simulates **exactly one** end, it is sent the result: `accepted`
   with the item each time one crosses, and `blocked` / `unblocked` only when that changes. Then chunk hashes, chunks
   to start or stop simulating, and everyone's positions.

### Where a building runs

A building that does something every tick by itself runs one of two ways, as its record in `sim/entity.ts` says:

- **In lockstep** (a `step`): phase A, which the server and every page that has its chunk run alike, tick by tick, so
  nothing it does is ever sent, and every page sees it change smoothly. These are belts, extractors and chests, the fires
  (the campfire, the oven, the kiln, the bronze heater), the barrel, the drying rack, stacks of bricks, the ingot mold,
  the boiler and the loom, and farmland drying out. A step reads only the building itself, and the heat of a fire beside
  it in its chunk (`Chunk.spreadHeat`); what reaches it from anywhere else comes as an event the server logs: a link's
  result, a pipe's (`pipe`), the heat of a fire over a chunk's edge (`border`). So it must come out the same on every
  machine: the shared code reads no clock and no `Math.random` (`npm run lint` turns them down there; random numbers
  come from a seed, as which logs leave charcoal), and `tests/lockstep.test.ts` runs every kind that runs in lockstep at
  work on the server and on a page side by side, failing for a kind it has not been shown how to set to work.
- **On the server alone** (`server`): what hangs on more than that, on who is at it or what is round it. These are the
  work stations, which only work while a player who has them open is in reach, and the altar, whose ritual takes what it
  does from the pedestals and barrels round it and starts again by itself. Each tick, first, the server does what each
  does (`ServerMachines` in `packages/room/src/server-machines.ts`), and every change that makes is sent as a `set`,
  as a command's. Only its running numbers (`running`: a station's progress; an altar's progress and glow) go on by
  themselves between those, each by so much a tick worked out from what the last `set` sent: the server moves them on
  a tick at a time, and a page draws them on from when it was last sent the building whole (`FactoryMirror.drawn`),
  exactly where the server has them, so its bar fills smoothly with nothing sent. A page never runs one. The chunk hash
  (and the console's desync diff) leaves its running numbers out; everything else about it is hashed and checked as
  any other building's.

Moving a kind from one to the other is its record (a `step`; or `server`, and its step in `server-machines.ts`) and
its setup in `tests/lockstep.test.ts`. A kind with both, or that the server runs with no step in `server-machines.ts`,
stops the game starting.

### The log

The state message (every tick to every player) and the log are nearly all a page is sent, so over the network they go
as bytes, not JSON (Geckos' raw message: `packages/shared/src/wire-codec.ts`, each with a first byte saying which it is):
every number a varint, whole numbers zigzagged, lists counted, and every name the game uses (the messages' fields, the
events', the creatures' infos, every building's) a byte or two, its place in `KEYS`; a name it does not have still goes,
written out. So every field has a name that says what it is, at no cost. The singleplayer worker hands them on as they
are; the tests put every one through the codec.

The log is a reliable, ordered stream (`reliable-stream.ts`) built on Geckos' unreliable channel: messages are numbered,
the receiver holds back any that arrive early and answers with the last number it has everything up to, and the sender
resends what is not answered in time. A tick with nothing logged sends no log message at all: each state message says
which log message was the last sent before it (`logSeq`), so a client with that message knows the log is complete up to the
state's tick (a log message says the same itself: `throughTick`). Big batches are split under `MAX_PACKET_CHARS` (as JSON
would be: `jsonLength`).

A client (`FactoryMirror`) simulates a tick only once the log is complete for it, applying in order the commands' world
events, phase A, phase B with the server's results for its one-sided links, and then the end-of-tick events. Its
simulation never guesses, so it never rolls back.

**Joining a chunk** is a snapshot of the chunk as it is at the end of tick T, then the log from T + 1. The server
subscribes a client to the chunks within two of its player's chunk and lets go of those more than three away (so walking
back and forth over an edge does not reload chunks). The switch happens at the end of a tick on both sides, so the server
and the client always agree which links are one-sided.

**Desyncs.** Every 30 ticks (each chunk on its own tick, to spread the work) the server sends each chunk's hash to the
clients simulating it. A client whose copy hashes differently, or that is told an item left one of its buildings when the
building was not offering it, reports it and is sent the chunk again. In development the server keeps a copy of each
chunk at its hash ticks and sends it back, and the page prints what differs (`desync-diff.ts`) in the console. Press F9 to
try it.

### Commands

The page sends **intents** (`commands.ts`: build, remove, take from, put into, attack, work a station...) stamped with a tick the server
has already run: the tick of the state message that would be arriving now (`TickClock.commandTick`). So the server runs
each on the very next tick after it arrives, and a command is never held back waiting for a tick of its own: what the
player does takes effect a one-way trip after they do it, and they see it a round trip after. They go over the same kind
of reliable stream the other way. The server runs each against the world as it is then: it does it, does as much as it
can ("take up to 50"), or turns it down, and logs the result. One stamped more than five seconds ahead is turned down.

Each command is written down once, as a schema in `protocol-schemas.ts` (with what it does), which the server checks every
request against; its type (`Command`) is worked out from that, by a type-only import, so the page carries no zod. A save is
the same: `WorldSave` and its parts are worked out from the schema in the room's `save-schema.ts` (its own entry,
`@factory/room/save-schema`, written with `zod/mini` so the page's worker carries little of it), which checks a save through and through before it is loaded (`checkSave`: a file from the
saves folder, an import, a world kept in the browser). The data files are checked by `data-check.ts`'s helpers, which run
on the page too, where zod is kept out. An item a command names must be an item in the game (or 0, "every kind",
where the command means that): looking up one that is not would throw in the middle of the tick, and take every other
command on it down too. (`punch`, a single hit on one plant, is only sent by the tests now: the page attacks with
`attack`, which hits everything in the weapon's shape.)

What a room changes between ticks (a player leaving gives back the tools Craft lent from their things, and the ropes
they held) is logged for the next tick, as a command's is: the pages may already have simulated the last one.

The stream is strictly in order, so a request the server cannot read (it fails the checks in `protocol-schemas.ts`)
must not be dropped: everything after it would wait for it forever, and the player could still walk about but nothing
they did would take effect, and what they did would undo itself when its prediction ran out. Instead it is logged
(`unreadable request`) and answered as a refused command (`invalid`), and the stream goes on. The page also refuses to
send a command with a number in it that is not a number (NaN goes over the wire as null), and tells the player when
commands have gone unanswered for a while (`STALL_WARN_MS`).

What the player sees at once is a cosmetic **prediction** drawn over the factory (`prediction.ts`): a ghost of a building
asked for, a red cross on one being removed, and items already moved between the inventory and a chest. Each is
dropped when the command's result is simulated, by which time the real thing has taken its place.

### Player movement

The player's own character is predicted: each tick's keys are an input, played at once and sent (with the last few
again, in case one is lost). The server plays them on its own copy, one a tick, and two (`MAX_INPUTS_PER_TICK`) to
catch up when more than three are waiting, or two or more have been waiting for `INPUT_BACKLOG_TICKS` ticks in a row, so
a hiccup on the way does not leave the server a tick or more behind the player for good. When the server says where the
player is and which input it has played up to, the page replays the inputs it has not played on top of that
(`LocalPlayer.reconcile`): rollback for one entity. Movement is whole numbers, so this lands exactly where the page had
the player unless something was lost. Players stop against solid buildings (`stepPlayer` with `solidIn(world)`);
the page checks against its copy of the factory, which is a few ticks behind, so next to a building that has just gone
up or come down the server can disagree for a moment and the reconcile puts it right. The player is not drawn jumping
to where it was put right: drawn where it was, it is eased there, the difference shrinking to a third every
`SMOOTHING_MS` (110 ms), unless it is more than `SMOOTHING_SNAP` (3 tiles: a teleport), drawn at once
(`LocalPlayer.smoothing`). Aboard a raft, only how far their place on its deck was put right is eased (the raft moving
on between the server's word and the page's is not a correction); stepping aboard, off, or across to another raft is
not eased at all. A player only collides with tiles
it is not already over, so one caught under a new chest walks out. Other players are drawn three ticks in the past, between two positions the
server sent.

### Timing

The page works out the server's tick from when its state messages arrive (`TickClock`). It simulates the factory as
soon as the log is complete for a tick (there is no playout delay: nothing is held back), stepping it at the server's
rate and drawing items between their last two positions so they glide at any frame rate; a long way behind, after a
stall, it catches up a slice at a time so no frame is held up for long. Other players and creatures are drawn a few
ticks in the past, between two positions the server sent.

### Leaving

A page that closes, or goes back to the menu, tells the server it is leaving (`leave`, reliable) before it lets go of
the connection, and the server takes its player out of the game at once: everyone else sees them go (and is told), and
nothing more is sent to that connection. A page that just goes quiet (a lost connection, a crashed tab) is taken out
once Geckos notices, or after `SILENT_MS` (12 seconds) without a word from it, whichever is first.

### The pipes' networks

The pipes' networks are the first of the global systems: virtual objects the server alone keeps and runs
(`packages/room/src/pipes.ts`), which no page simulates (a network can run on into chunks a page does not have). The
pipes themselves are buildings like any other, in their chunks: each keeps its four ends (`ends`, two bits each by
Direction: not there, joined, an input or an export; see `packages/shared/src/pipes.ts`), sent, saved and hashed with
it, so every page draws them. The server sets them with ordinary `set` events, before phase A, as things are put down
and taken away beside a pipe (`Pipes.arrived` and `left`, called from `logWorldEvent`) and as a wrench turns them
(`useWrench`). It works the networks out again whenever a pipe comes, goes or has its ends set
(`world.changesOf('pipe')`), following the joints over chunk edges, and runs them in phase B, after the links: what a
network does to a building (a bucket of water into a boiler, of its steam out, of steam into a loom: only ever into a
tank pipes fill or out of one they drain, `tanks` in its record: `tanksOf` in `sim/entity.ts`) is done to the server's copy and logged, as a
result for that phase (`pipe`), to every page that simulates the building's chunk, which does the same in its own phase
B, after the links (`pipeFlow` in `tanks.ts`): so a page stays in step with a boiler whose well is in a chunk it has
never seen. A well keeps no water (its bucket a second is the server's to give), so piping from it changes nothing a
page simulates. What a network holds is only shown, a display-only value: sent to whoever has one of its pipes open
(`net`, every `PIPE_INFO_EVERY` ticks while it changes, and at once when it is opened; the page says which pipe it has
open with `open`). What the pipes hold is saved (`pipes` in the save: the ID of each pipe that holds any, its liquid by
name, and how many buckets).

### Not built yet

Other global systems such as power grids and logistics networks, which are virtual server-only objects that clients
never simulate and only receive logged results for (`grid 12 satisfaction=0.83 from T`), and display-only values sent
throttled to the clients viewing them, as the pipes' networks do. Their place is phase B and the log.

## Adding a building or an item

- **An item**: add it anywhere in `data/items.json` (its number is its place there, worked out alike by the server and
  every page; saves keep items by key, so the order can change); its `key` is how recipes, saves and the code name it. Its picture is its `icon` under `res/` (until there is one, it is drawn as a stand-in;
  see "Art"). An item with `places` is put down as that building with a right click.
- **A recipe, crop or station recipe**: add it to its file in `data/`. A crop needs its seed item to say `"crop"`, and
  a model of its stages in `render3d/models/plants.ts`.
- **An animal**: add its file to `data/mobs` and its line to `mob-files.ts` (it needs `life` and a `growth` stat;
  `milk` needs a `milk` stat and `lays` an `eggTime` one), and its model in `render3d/models/animals.ts` (one line in `ANIMAL_MODELS`, `render3d/creature-looks.ts`: a test checks every animal has one).
- **A monster**: add its file to `data/mobs` and its line to `mob-files.ts` (its `attack` is one of the kinds in
  `packages/shared/src/monsters.ts`),
  and its model in `render3d/models/monsters.ts` (one line in `MONSTER_MODELS`, `render3d/creature-looks.ts`: a test checks every monster has one). How it behaves is in
  `packages/room/src/monsters.ts`; what every creature does alike (being hit, pushed, remembered for judging attacks) is
  `CreatureSet` in `creatures.ts`, and the page keeps track of it with `CreatureTracks` (`creature-tracks.ts`). A
  mob's file has `life` (an animal) or `attack` (a monster), not both: a test checks.
- **A building** is three entries, one on each side, and its data:
  - **What it is**: its entry in `BUILDINGS` (and its name in `BuildingKind`) in `packages/shared/src/buildings.ts`: its
    name and what it does in a line, its flags (`rotatable`, `solid`, `natural`, `breakable` and the rest), and, as it
    needs them, what part of its tile it stands in the way with (`bounds`, one of FOOTPRINT's), the light it gives
    (`light`) or stops (`stopsLight`), how it comes apart under a hit (`breaks`: see below), how many hits it takes
    (`hits`: from `data/buildings.json` unless `'one'` or `'never'`), whether the factory's `build` makes it (`factory`),
    and how long it takes to grow back where the world grew it (`regrows`). Its `code`, for chunk hashes, is a hash of
    its name.
  - **What it keeps and does**: its entity type and its record in `RECORDS` in `sim/entity.ts`: its numbers by name, any
    lists of numbers, its slots, whether it can be named, which of its numbers name something in the data (`refs`: see
    "A change to what a building keeps"), what it does by itself every tick, in lockstep (`step`) or on the server alone
    (`server`, and its step in the room's `server-machines.ts`: see "Where a building runs"), and the liquid it keeps
    (`tanks`: each the liquid it keeps, one of its own or `ANY_LIQUID` (whichever one a bucket holds, in the building's
    `liquid`), the field its buckets are kept in, how many it holds, and which ways liquid goes in and out: `pipeIn`,
    `pipeOut`, and by the bucket `pourIn`, `drawOut`; a sealed building is shut to the bucket ones, never to pipes; see
    Tank in `machines.ts`). That record is how it is made, sent, saved, loaded, hashed and stepped (one that is only its
    hits is just a name in `PLAIN_KINDS`; how it is sent, `EntityState`, follows from its entity type; a `set` event
    changing some of its numbers is `withNumbers`). Everything liquid goes through its tanks: the pipes (`pipeTakes`,
    `pipeGives`, `pipeFlow`), a bucket in the hand (`pourInto`, `drawFrom`, and the page's right click by
    `takesBuckets`), and the panels' gauges (`tankGauges` in `game/machine-views.ts`); what a pipe's end against it can
    be follows from them (`endModesFor` in `pipes.ts`).
  - **How it looks**: its entry in `LOOKS` in `apps/client/src/render3d/building-looks.ts` (one for every kind): its model
    (`make`, from `render3d/models/`, in the file of its kind), what the model depends on (`key`: when that changes, the
    model is made again), what a hit on it sounds like and sparks (`hit`: stone or soft, else wood; `sparks`), and, a bed,
    how high one lies on it (`bedTop`). A part of a model the view moves, as smoke rises, has a `name`, which also keeps it
    out of baking; flames are named `flame`, and baked into one mesh that flickers by itself. Its picture on the map
    (`glyph`: or `'none'`; without one, a block of wood), and how far a pipe's end reaches over to meet its side
    (`pipedReach`) are in the same entry. What it is drawn from besides where it is, its view's fields, is its kind's
    `BuildingDetails` (`render3d/frame.ts`), made in `game/building-views.ts`.
  - **What a right click on it does**: marked `use` in its definition (`buildings.ts`), it is the `use` command, and
    what that does is its rule in the room's `building-rules.ts` (the room checks every kind marked has one, and only
    those); the page only says why not at once (`useOn` in `game/use.ts`).
  - Besides, as it needs them: its hits in `data/buildings.json`; the item that puts it down (`places` in
    `data/items.json`); a panel (its entry in `PANELS` in `game/machine-views.ts`, with how far along what it does it
    is: a machine works on what is in its slots with the slot helpers in `inventory.ts`, and its `MachineEntity` type
    includes it); and, one of the factory's, what its ports offer and take (`sim/ports.ts`) and what it links to
    (`sim/links.ts`). A new station is a
    kind in `STATION_KINDS` with its layout in `STATION_LAYOUT` (`stations.ts`) and its recipes in `stations.json`.
    The compiler points at every `switch` that needs a case.
- **A plant, a rock** (anything that comes apart under a hit): a building, with `natural: true`, its hits in
  `data/buildings.json` (or `hits: 'one'`, if any hit takes it), and how it comes apart in its `breaks` (a BreakRule):
  what wears it down (any weapon, a kind of tool, one weapon, the building hammer), what a hit with anything else is
  told, whether it goes at once, and its list in `data/drops.json` (add the list to `drops-data.ts`'s tables); `hit` in
  the room's `hits.ts` only handles what does more than come apart. What a random tick does is `randomTick` in
  `sim/entity.ts`.
- **A kind of creature** (as the pets and the bugs were added): its info and its name in `CreatureInfos` and
  `CREATURE_KINDS` (`protocol.ts`), and where its positions go in the state message (a field in `StateMessage`, in
  `SIGHTINGS`, and in `STATE_KEYS` in `state-codec.ts`); on the server a `CreatureSet` of them (`creatures.ts`), what each
  one's info is, and its `CreatureNews` in the room's list (`game-room.ts`, which a new player's `sent` must have room
  for: `server-player.ts`); on the page, its part in `creatureParts` (`game.ts`: what it does with what it is told, and
  where they are), with a `CreatureTracks` of them if they are drawn as the others are. The compiler points at each place
  but the room's list.
- **A change to what a building keeps** (its saved fields): a number added to its `RECORDS` loads from a save made
  before as its hits whole (`hp`) or 0, a list empty, and slots added come empty (see `entityFromSave` in the room's
  save.ts). A change to how a building is sent (`entityToState`) changes nothing in the saves. A number that names something
  in the data (an item, a liquid, a crop, a recipe) goes in its `refs` too, with the list it names it in (see
  data-keys.ts), so a save puts it right by key; a new such list goes in `KEYED_LISTS` and `dataKeys`. Any other change to what a
  save holds raises `SAVE_VERSION` (`packages/room/src/save.ts`), and the worlds saved before are moved over once, by a
  script run on them, not by code in the game that reads the old form.

## Testing the netcode

- Open the page with `?lag=120&jitter=40&loss=0.05` to simulate a bad network in both directions (change it live with
  `window.lag` in the console).
- F3 shows the server's tick, how far behind the factory is drawn, the round trip, the chunks simulated, how many links
  take the server's word, and desyncs; and how long a frame takes on this computer (see "Performance"). On the map it draws the simulated chunks' edges and the links: green worked out
  here, blue taken from the server, red blocked.
- `npm test` runs the simulation and netcode tests, including clients that see only one side of a chunk edge and a
  client on a lossy, shuffling network, checked against the server tick by tick.

## Performance

The aim is a game that runs on nearly any computer, the server too, with room for much more in it. The budget is a
server tick every 33 ms (TPS 30) for every world it runs, and a frame every 16 ms on the page; a slow computer takes
several times longer than a fast one, so every number should be a small fraction of that.

### Measuring

- `npm run bench` runs scenarios that each stress something different, and prints each one's time (mean, 95th
  percentile, worst): making a world (`worldgen`), a player standing about (`idle`), four players on the four islands
  (`explore`) and on those of a huge world (`huge`, with its many more animals, camps and monsters), 200 penned cows (`farm`), eight players together (`crowd`), saving (`save`), the terrain's lookups
  (`terrain`), painting the ground of a chunk (`ground`) and a factory of 3,300 buildings (`factory`). Name some to
  run only those (`npm run bench -- farm ground`); `--json` prints JSON. It runs bundled, as the server does (`tsx`,
  which the tests use, makes some code several times slower and would hide what is really slow).
- `npm run bench:profile -- farm` writes a CPU profile of a scenario to `bench/profiles`, and
  `npx tsx bench/profile-summary.ts bench/profiles/<file>.cpuprofile` lists where the time went.
- `npm run bench:render` opens the render benchmark (`apps/client/render-bench.html`) in a headless Chrome: the game's
  own 3D view drawing each island's ground with what grows on it, a player's base, and the far islands' fog (from in
  it, `fog`, and from the sea at its edge, `fog-wall`), timed over many frames. An error on the page is printed, and
  one nothing caught ends the run. It
  prints frames a second, the page's work a frame (working out the scene, and drawing it) and the draw calls and
  triangles. `--software` draws without the graphics card (about the slowest computer there is), `--zoom=1.5` zooms
  out (`ZOOM_MIN` shows the most), `--scene=base` runs one scene, `--shot=base.png` saves a picture of the last.
  To measure a particular computer, run `npm run dev` and open `/render-bench.html` there in its own browser.
- F3 in the game shows how long each part of a frame takes on this computer (`frame-timer.ts`): the player's input,
  simulating the world, working out what to draw, handing it to the view, the page's own elements, and the drawing
  itself; with the frames a second, the slowest frame, and the draw calls and triangles.

### What keeps it light

- **Only what works is stepped.** A chunk steps only the buildings that do something every tick on their own (those
  with a `step` in its record in `sim/entity.ts`, and farmland); trees, rocks and fences, nearly all of a world, only
  change when something is done to them or on a random tick. Animals and monsters are run only in chunks near a
  player or where something has been built.
- **Find things by kind, not by looking at everything.** `world.ofKind('altar')` gives every altar in ID order, and
  `world.changesOf(kind)` says when to work out again what was worked out from them. Going through every chunk's
  buildings to find a few of a kind costs as much as the whole world.
- **What never changes about a tile is kept.** `biomeSiteAt`, `waterAt`, `groundBlocks` (water, the dungeons'
  walls, the pyramid, the mausoleum) and whether a graveyard's pieces stand on a tile are worked out a chunk at a time
  and kept (`TileFacts`, which keeps the last chunk asked about to hand: whatever walks asks about the tiles round it one
  after another); a new fact of the ground that is asked about often (every step anything takes looks at the tiles round
  it) goes the same way. Likewise what stands on a tile (`FactoryWorld.entityAt` keeps the last chunk looked in), and
  anything looked up by a tile or a square of a grid many times a tick is looked up by a number, not text (a number a
  Map finds quickest: a small whole one, as `unclump`'s squares and `separateBodies`' columns and rows are).
- **Creatures by chunk.** `CreatureSet` keeps its creatures by the chunk they are in, so what is near a player is found
  from the chunks round them; each one's news is worked out once a tick, however many players are near it.
- **Shadows over what is in view.** The sun's shadows are drawn afresh every frame, and cost as much as drawing what
  casts them again, so they are worked out over what is in view and no more (`fitShadows` in `three-view.ts`: the
  view's corners on the ground and `SHADOW_TOP` tiles over it, as the sun sees them), the shadow map as many pixels a
  tile as ever (so they look the same), and not at all in the depth of the night, when the sun gives no light.
- **Only what is near is in the scene.** Every object in the scene costs every frame, in view or not (three.js works
  out where each is and whether it is in view, for the picture and again for the shadows): the landmarks (every camp's
  graveyard, the mausoleum, the pyramids, every copy of the dungeons' stairs: hundreds of models) are put in the scene
  only within `LANDMARK_MARGIN` of what is in view (`showLandmarks`), baked as buildings are.
- **Little sent, and small.** A creature's info goes whole once and then only what changes of it, its position only while
  it moves, and the state message as bytes (see "Networking"): a player standing by the spawn is sent about 8 KB a
  second, not 21.
- **Few draw calls.** Every mesh is a draw call, and another for the shadows, and draw calls are what holds a slow
  computer back. Each building's model is baked (`render3d/bake.ts`): its parts that never move on their own become one
  mesh with their colours on its corners, so a tree is one draw call, not four, and a workbench one, not thirty-two. A
  part the view moves must have a `name`; baking leaves named parts, see-through parts and pictures as they were. A
  fire's flames (parts named `flame`) are baked into one mesh of their own, which flickers in its shader as each flame
  did (`flickerFlames`), so a lit campfire is three draw calls, not ten. Animals and monsters are baked too
  (`bakeMoving`), inside each named part as well (a leg, a head, an arm), so the part still moves all it carries: a cow
  is two meshes, not twenty, a spider nine, not forty-four. Each kind's model is made and baked once and copied for
  each one drawn (`creatureModel` in `creature-poses.ts`); a baked creature lit up red when hurt is reddened corner by
  corner, as a part of one colour is.
- **Nothing big in one frame.** The ground of chunks coming into view is made for at most a few milliseconds a frame
  (`BUILD_BUDGET_MS` in `ground.ts`), the nearest first; the page catches the world up a slice at a time after a stall.
- **Nothing made every frame that can be kept.** Shared materials and shapes (`material`, `glowing` and `geometry` in
  `models/parts.ts`), the tiles in view until the camera moves, models kept by ID (`reuse.ts`).

## Settings

The camera's zoom levels (`ZOOM_MIN`, `ZOOM_MAX`, `DEFAULT_ZOOM`, `ZOOM_PER_NOTCH`, `ZOOM_SMOOTHING_MS`) are at the
top of `apps/client/src/camera.ts`, with the rest of the camera's tuning.

Environment variables for the server and the dev server:

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOST` | every address | The address the server listens on |
| `PORT` | `9300` | The server's one web port: the page (once built), `/health`, the API and Geckos' signalling (the dev server forwards `/api` and `/.wrtc` to it) |
| `UDP_PORT` | `10000` | The one UDP port all the game traffic (WebRTC) goes over |
| `CLIENT_PORT` | `5173` | The dev server's port (`npm run dev`) |
| `DATA_DIR` | none | A folder to save in: the worlds go in `saves` in it |
| `SAVES_DIR` | `saves` in `DATA_DIR`, else your user data folder (`%APPDATA%\FactoryGame\saves` on Windows) | Where the worlds are saved, a file each |
| `CLIENT_DIR` | `apps/client/dist` | Where the built page is |
| `WEBRTC_ICE_SERVERS` | Google STUN | Comma-separated STUN/TURN URLs; empty for none |
| `DESYNC_DUMPS` | on unless `NODE_ENV=production` | Keep chunk copies for desync diffs |

To host it on a machine of your own, `npm run build`, `npm start`, and open TCP `9300` (`PORT`) and UDP `10000`
(`UDP_PORT`). Running worlds are saved every minute, and close (saved) ten minutes after the last player leaves.

## Hosting

It runs as it is on the game host (https://github.com/RyanKerstetter/Host: see its `docs/how-to-add.md`), which checks
this repo's `main` branch, runs `npm ci`, `npm run build` and `npm start`, and gives it `HOST`, `PORT`, `UDP_PORT`
and `DATA_DIR`:

- **One web port.** The server (`apps/server/src/index.ts`) serves everything on `PORT`: the page as built
  (`static-files.ts`: `index.html` asked for afresh each time, the hashed `assets/` kept by the browser), `GET /health`
  (`ok`, for the host to see it is up), the API under `/api/`, and Geckos' signalling under `/.wrtc/` (Geckos takes
  those itself: `io.addServer`). The page talks only to its own address (`/api/...`, and Geckos at its own port: 443 on
  HTTPS).
- **One UDP port.** Every game connection goes over `UDP_PORT` (Geckos' `multiplex`).
- **Saves** in `DATA_DIR/saves`, written as worlds change (every minute, and on closing), and all of them when the host
  stops the server for an update (SIGTERM). New versions must load the saves already there: the host keeps them across
  updates, and if an update fails the old version starts again on the same files.
- **Install scripts.** npm blocks dependencies' install scripts unless `allowScripts` in `package.json` allows them:
  `node-datachannel` (Geckos' WebRTC, whose script fetches its ready-made build) and `esbuild`.
- **Limits.** Building stays under the host's 700 MB (Vite, the most, about 480 MB with its heap held to 256 MB), and
  the server runs in about 100 MB with a world and two players (the host allows 400 MB).

To try it as the host runs it (Git Bash): `npm ci`, `npm run build`, then
`HOST=127.0.0.1 PORT=3000 UDP_PORT=10001 NODE_ENV=production DATA_DIR="$(mktemp -d)" node --run start`, and open
http://127.0.0.1:3000 (`/health` answers `ok`).
