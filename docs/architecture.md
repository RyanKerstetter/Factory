# Architecture

How the game is put together, and the rules every change has to keep. Read this before adding a system, a self-running building, or anything sent over the network.

## The pieces

All the code is in `app/`, as four packages:

- **The shared package** holds everything the server and the page must agree on: the factory simulation, items and buildings, inventories, recipes and machines, weapons, the cold, world generation, movement, the commands a page can send, and the messages it is sent. Both sides import it, so a rule written there is the same rule everywhere.
- **The room package** is one game: the authoritative world, and what each player is sent. The hosted server runs a room for each world, and the page runs one itself (in a Web Worker) for an offline world. So a room never touches the disk or the network directly: it is handed a connection for each player, and gives and takes a save as plain data. The room decides the order things happen in each tick and wires its parts together; the parts each keep their own state. Beside the room itself sit the players (joining, leaving, moving, bodies, being hurt, waking), the session with each page (what comes in, and what each page is sent), the commands, saving, and the room settings, all sharing one small state object.
- **The server** is a small web server around the rooms. It serves the page, offers an API to create, load, export and import worlds, carries the game connections (Geckos, over WebRTC), ticks every room on a timer, and saves running worlds to disk.
- **The page** is the browser game. A game ties together the connection, the page's own copy of the factory, and the parts of the game: attacks, using things, crafting, creatures, the panels and so on. Each part keeps its own state, takes in the news meant for it, and works out its share of each frame. The 3D view (three.js) is handed a plain description of the frame and knows nothing about the network or the simulation. Every model is built in code; there are no model files.

Tests drive a real room with real page-side clients over a pretend, lossy network. They read their numbers from the data files, so tuning never breaks a test, and they play by the game's rules (a dropped item must be picked up as a player would).

Code: `app/shared/src`, `app/room/src/game-room/game-room.ts` (`GameRoom`), beside it in `game-room/` `room-players.ts`, `session.ts`, `room-commands.ts`, `room-save.ts`, `room-settings.ts` and `room-state.ts`, `app/server/src/index.ts`, `app/client/src/game.ts` and `app/client/src/game`, `app/client/src/render3d`, `tests/helpers.ts`.

## Layers

Each package's code sits in topic folders, and in the shared package and the room those topics form layers. **A module may import from its own layer or any layer below it, never above**, and no module may import itself back through others, even for a type. A test (`tests/layers.test.ts`) checks both, and names any import that breaks them.

- **The shared package**, bottom to top:
  - core: numbers, geometry, random numbers, data checking, an item's number, why a command is refused;
  - items: items, inventories, tools, building kind and pet names, the crucible's setup and the machines' data entries (filed in `crafting/`);
  - content: what buildings, recipes, machines, crops, plants and creatures are;
  - sim: the simulation of chunks, buildings, links and items on the ground;
  - rules: the world and the rules that work on it (terrain, world generation, the cold, light, pipes, weapons, movement, boats, sailing, fishing, bugs);
  - net: the protocol, the commands and the wire codec;
  - and the package's index on top.
- **The room**, bottom to top: what every creature shares (bodies, steering, hunting, effects, drops); its parts (the players' pieces, combat, buildings, the world's growth, saving, the command context); the creatures (animals, monsters, pets, bees, bugs, the dungeons); the commands; and the room itself (`game-room/`).

When a new module needs something from a layer above, the thing it needs usually belongs lower down: move it, or declare the little it needs as an interface beside it (as the command context does for animals and combat).

Code: `tests/layers.test.ts` (the layer of each folder, and the few modules that sit in another).

## Data

The numbers worth tuning are in `data/*.json`. Each file has its own reader in the shared package, and all of them check their entries the same way. A wrong entry, a misspelt field included, stops the game at start-up with a message naming it. The game server reads the data once, so it needs restarting after a change. [adding-content.md](adding-content.md) covers what each file holds and how to add things.

## Networking

The server is the authority, but it does not send the state of the factory. It sends the **inputs**: every page runs the same simulation of the chunks near its player, a few ticks behind the server, driven only by what the server logs. If both sides start from the same state and apply the same inputs in the same order, they stay identical without the state ever being sent. Players' positions, and everything that isn't the factory, are sent the ordinary way.

### Keeping the simulation the same everywhere

That only works if the simulation is deterministic, so it follows these rules:

- **Whole numbers only.** Positions are fixed-point units (256 to a tile) and time is counted in ticks (30 a second). No floats.
- **Seeded randomness.** Random numbers come from hashes of the seed, so every copy rolls the same. The world's ground is a pure function of the seed and the tile, so it is never sent.
- **A stable order.** Chunks, buildings and links are always visited in ID order, never in a hash map's order.
- **No clocks.** The shared code never reads the time or `Math.random`; the linter refuses them there.
- **Random ticks.** Each tick, every chunk gives a few of its tiles a "random tick" (this is how crops and saplings grow). Which tiles is decided by a hash of the seed, the tick and the chunk, so growth looks random to a player but is identical on every copy.
- **Growth by the server.** The server grows a chunk's trees and bushes the first time it is needed, and pages receive them in the chunk's snapshot. After that, plants change only through logged events, like anything else.
- **Items on the ground** belong to the chunk they lie in, and change only through logged events. The server decides pickups.

Code: `rng.ts`, `world-gen.ts`, `Chunk.step` (random ticks), `sim/drops.ts`.

### Chunks, ports and links

The world is split into chunks of 32 × 32 tiles, and a chunk never reads another chunk's memory. When something crosses from one building to another (an item off the end of a belt into a chest), it goes through a **port**, and a **link** joins one building's output port to another's input port. The server works out the links when a building is placed, and sends them to every page that simulates either end.

Code: `sim/chunk.ts`, `sim/ports.ts`, `sim/links.ts`.

### One tick

Each server tick runs the same steps in a fixed order. The order is written down in one list, beside the reasons each step must come where it does, and is checked when the code loads. In short:

1. The buildings only the server runs do their work (see the next section).
2. Players' movement is played.
3. The commands due this tick run, in a fixed order. What they change is written as world events, which the server applies with the same function the pages use.
4. **Phase A**: each chunk steps its own buildings, leaving anything bound elsewhere in its output ports.
5. **Phase B**: each link moves at most one item, then the pipes' networks run. Global systems belong here.
6. **Phase C**: each page is sent its share of the log. Where a page simulates only one end of a link, it is sent the result (an item crossed, or the link is now blocked), since it can't work that out itself. Then come the chunk checksums, chunk subscriptions, and everyone's positions.

Code: `TICK_STEPS` and `TICK_ORDER` in `game-room.ts`, `sim/world-events.ts`, `FactoryWorld.stepInterior` (phase A), `FactoryWorld.exchange` (phase B).

### Where a building runs

A building that does something by itself every tick runs in one of two ways:

- **In lockstep.** It steps in phase A, on the server and on every page that has its chunk. Nothing it does is ever sent, and it changes smoothly everywhere. The work stations, the fires, the barrel, the drying rack, brick stacks, the ingot mold, the boiler, the loom and the factory's belts work this way. A lockstep building may read only itself and the heat of a fire beside it in the same chunk. Anything from further away (a link's result, a pipe's flow, a fire's heat across a chunk edge) has to arrive as a logged event. A test runs every lockstep building on the server and on a page side by side, and fails for a new kind until it is shown how to set that kind to work.
- **On the server alone.** For what depends on who is using it or what is round it: the altar, which takes its ingredients from the pedestals and barrels round it. The server runs these first each tick and sends every change. Only their progress moves on between those messages; the page draws it forward from the last message, so a progress bar fills smoothly with nothing sent. Progress is left out of the chunk checksum.

**A new machine runs in lockstep unless it depends on players or its surroundings.** A building marked for both, or marked server-only with no server step, stops the game from starting.

Code: each kind's record in `RECORDS` (`sim/entity.ts`: a `step` for lockstep, `server` for server-only), `ServerMachines` in `app/room/src/buildings/server-machines.ts`, `FactoryMirror.drawn`, `tests/lockstep.test.ts`.

### The log

The state message (sent every tick) and the log are nearly all a page receives. Both are packed as bytes, with every field name sent as a small index, so readable names cost nothing on the wire. The log is a reliable, ordered stream on top of Geckos' unreliable channel. A page simulates a tick only once it has the whole log up to that tick, so it never guesses and never rolls back.

- **Joining a chunk:** a page gets a snapshot of the chunk as of one tick, then the log from the next. It drops chunks only once they're further away than it picks them up, so walking back and forth over an edge doesn't reload anything.
- **Desyncs:** now and then the server sends each chunk's checksum. A page whose copy differs is sent the chunk again. In development the console shows what differed, and F9 breaks a chunk on purpose to try it.

Code: `wire-codec.ts` (names in `KEYS`), `reliable-stream.ts`, `desync-diff.ts`.

### Commands

The page sends **intents** ("put this here", "take from that chest", "attack this way"), each stamped with a tick the server has already run. Each one therefore runs on the first tick after it arrives: it takes effect a one-way trip after the player acts, and they see the result a round trip after. The server does all of it, part of it ("take up to 50"), or none of it, and logs what happened.

Every command is defined once, as a schema the server checks each request against. The rules that follow from that:

- **Items must exist.** An item a command names must be in the game, or looking it up would throw mid-tick and take every other command down with it.
- **Unreadable requests aren't dropped.** The stream is strictly ordered, so dropping one would stall everything after it. It is answered as refused instead.
- **Changes between ticks** (a player leaving gives back lent tools and drops ropes) are logged for the next tick like a command, because pages may already have simulated the last one.
- **Prediction is cosmetic.** What the player sees at once (a ghost of the building, items already moved) is dropped once the real result has been simulated.

Saves are checked against a schema of their own before they load.

Code: `commands.ts` and `protocol-schemas.ts` in the shared package, `TickClock.commandTick`, `prediction.ts`, `checkSave` in the room's `save-schema.ts`.

### Movement and timing

The player's own character is predicted: each tick's keys are an input, played at once on the page and sent to the server. The server plays them one a tick, catching up if they pile up. When the server reports where the player is, the page replays the inputs the server hasn't reached yet on top of that. Movement uses whole numbers, so this lands exactly where the page had the player unless something was lost. Small corrections are eased in rather than jumped to.

Other players and creatures are drawn a few ticks in the past, between two positions the server sent. How attacks fit into movement is in [combat.md](combat.md).

Code: `LocalPlayer.reconcile`, `TickClock`, `remote-players.ts`.

### Creatures on the wire

The server alone runs every creature (animals, monsters, pets and bugs), because creatures cross chunk edges freely. Each state message carries the positions of the creatures near a player: in full while one moves, and otherwise just its ID, so a herd standing in a pen costs almost nothing. What a creature is (its kind, health, what it's doing) goes on the log: whole when it comes near, then only what changed, and a note when it goes. This news is worked out once a tick for each creature, however many players are near.

Attacks on creatures are judged against where the attacker saw them. The page draws creatures slightly in the past, so the server rewinds to that moment before checking.

Code: `CREATURE_KINDS` and `CreatureEvent` in `protocol.ts`, `CreatureNews` in `chunk-sync.ts`, `CreatureSet` and `PositionHistory` in the room's `creatures.ts`.

### Global systems

The pipes' networks are the first global system. A network can run into chunks a page doesn't have, so the server alone works out and runs the networks; no page simulates them. The pipes themselves are ordinary buildings, which every page draws. Each pipe's ends are saved and sent with it.

The networks run in phase B. Whatever a network does to a building (water into a boiler, steam out of it) is logged as a result, which pages apply in their own phase B, so a page stays in step with a boiler whose well is in a chunk it has never seen. How full a network is goes only to someone looking at one of its pipes.

Power grids and logistics networks should work the same way: run by the server, with results logged in phase B, and display values sent only to whoever is viewing them.

Code: `app/room/src/buildings/pipes.ts`, `app/shared/src/buildings/pipes.ts`, `pipeFlow` in `tanks.ts`.

## Saves

A save holds the seed, and for each chunk only what differs from what the seed grows: what was built, changed or grown since, and which of the seed's things are gone. Everything else is grown again on loading, so a world nobody has changed much is a few KB. It also holds the animals and every player who has played there, by name (so two players in one world can't share a name), and, for each dungeon whose boss still stands, which rooms are cleared and which walls are down.

The data names items, liquids, crops and recipes by number, so a save keeps each number's key and puts them right on loading, which makes reordering the data safe. An item taken out of the game is dropped, and a recipe taken out is let go. Changing how the world grows changes the untouched parts of old saves, and the server logs each chunk that grows differently. A world's size is saved as a radius, not a preset, so changing the presets never changes an existing world. A save's shape is separate from what pages are sent. Dungeons are never saved.

Any other change to what a save holds raises the save version. For now, a save from an older version is brought up to this one as it is read, wherever it is read from: one upgrade a version, each in its own file in `save/upgrades/`, so the host's worlds, kept across updates, come up to date by themselves. The server writes an upgraded world straight back, keeping the file as it was beside it (`<code>.json.gz.v<version>-backup`). A save from a newer version, or one older than the oldest upgrade, is refused. The upgrades go once the host's worlds are all up to date.

An offline world runs the room in a Web Worker, through the same messages as online play, and is kept in the browser's IndexedDB.

Code: `app/room/src/save/save.ts` (with `SAVE_VERSION` and `checkSave` in `save/save-schema.ts`), the upgrades in `save/upgrades/`, `SaveFolder.read` in the server's `save-folder.ts`, `room-save.ts`, `data-keys.ts`, a building's `refs` in `sim/entity.ts`, `chunk-growth.ts`, `local-server.worker.ts`, `net/offline-worlds.ts`.

## The factory, put away

Belts and extractors are simulated, but no item places them yet; with item spawning on, the `build` command makes them.

## Testing the netcode

- **A bad network:** open the page with `?lag=120&jitter=40&loss=0.05` to simulate one. F3 shows the server's tick, how far behind the page is, the round trip, the chunks being simulated and any desyncs.
- **The tests** include pages that see only one side of a chunk edge, and a page on a lossy, shuffling network, all checked against the server tick by tick.
- **The fuzzer** (`npm run fuzz`) plays scripted players over a lossy network and prints a hash of the result. For a change meant to change nothing, compare the hash before and after. For a change to how creatures behave, compare its `--stats` over a few seeds.

## Performance

The aim is a game that runs on nearly any computer, server included. The budget is a server tick every 33 ms for every world, and a page frame every 16 ms. A slow computer takes several times longer than a fast one, so everything should use a small fraction of that.

**Measuring:** `npm run bench` times scenarios that each stress one thing (bundled, as the server runs), `npm run bench:profile -- <name>` records a CPU profile, `npm run bench:render` times the real 3D view in a headless Chrome, and F3 in the game times each part of a frame.

**What keeps it light:**

- **Only what works is stepped.** Trees, rocks and walls (nearly all of a world) cost nothing until something happens to them. Creatures run only near players or where something is built.
- **Things are found by kind**, never by scanning every building, and what never changes about a tile is worked out once and kept.
- **Few draw calls.** Each building's model is baked into one mesh, and each creature's into one mesh per moving part. A part the game animates must be named, so baking leaves it free to move.
- **No big jobs in one frame.** New ground is built a few milliseconds a frame, shadows cover only what's in view, and lighting is worked out again only when a light or a wall changes.

Code: `bench/`, `frame-timer.ts`, `world.ofKind`, `TileFacts`, `bake.ts`, `fitShadows` in `three-view.ts`, `LightMap` and `LightTracker`.
