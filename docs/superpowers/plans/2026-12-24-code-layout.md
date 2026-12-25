# Code Layout and Layering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put all code in one `app/` folder with topic folders inside each package, remove every import cycle under a written layer order, split the multi-job files, and group buildings into family modules, with no change to how the game behaves.

**Architecture:** Each phase is a mechanical or structural move, checked by the same proof: the same fuzz hashes, the same tests passing, typecheck and lint clean, the browser checks passing. File moves go through one script that rewrites every relative import. A new `tests/layers.test.ts` holds the layer order and fails on any cycle or upward import.

**Tech Stack:** TypeScript (`verbatimModuleSyntax`), npm workspaces, Vite, tsx/node:test, esbuild for the benchmarks.

**Spec:** `docs/superpowers/specs/2026-12-24-code-layout-design.md`

## Global Constraints

- **No behaviour change.** After every task:
  - `npm run fuzz` prints the same hashes as the baseline (seeds 1, 2 and 3, each with and without `--creatures`);
  - `npm test` reports the same number of passing and skipped tests (plus any new layer tests);
  - `npm run typecheck`, `npm run lint` and `npm run format:check` exit 0.
- **The packages stay** `@factory/shared`, `@factory/room`, `@factory/server` and `@factory/client`, and their subpath exports (`./protocol-schemas`, `./save-schema`) keep their names.
- **No re-export or wrapper modules** kept for old paths. No data or save-format changes.
- **Order is kept** for each building's record `fields`, and for anything listed to the player in data order.
- **Editing rules:** LF only; edit with scripts or the Edit tool, never `sed -i`. Moves go only through `move-files.cjs` (Task 2).
- **Commits:** as Ryan decides at the handoff (see the end of this plan). Without his go-ahead, nothing is committed.

## Review Focus

1. **Module evaluation order changes an iteration order** (the `BUILDINGS` keys, registries filled at import time), which would change the hash or a list the player sees. Covered by the fuzz hashes, plus Task 5's snapshot of every kind table.
2. **Hosting paths.** `npm start`'s path, the server's default `CLIENT_DIR` (worked out from `import.meta.url`), and a fresh `npm ci` with the new lockfile. Task 6 runs a fresh copy as the Host does.
3. **Paths the compiler doesn't see.** The offline worker loaded by `new URL(..., import.meta.url)`, the Vite config and proxy, and the paths in `bench/browser/*.mjs`. The browser checks in Tasks 1, 2 and 5 cover them.
4. **JSON imports of `data/` and `res/`** get deeper as files move into folders. Covered by the typecheck and the tests in Task 2.
5. **Docs naming old paths.** Task 6 runs the docs checker.

---

### Task 0: Baseline and tools

**Files:**

- Create (in the plan's workspace): `baseline.md`, `move-files.cjs`, `check-docs.cjs` (copied from the scratchpad) and `imports.cjs`.

**Interfaces:**

- Produces: `baseline.md` holding the six fuzz hashes and the test counts. Every later task compares against it.

- [ ] **Step 1:** run `npm test` and note the pass and skip counts. Expected: 471 pass, 2 skipped, 0 fail.
- [ ] **Step 2:** run `npm run fuzz -- <seed> 2000 0.1` and `npm run fuzz -- <seed> 2000 0.1 --creatures` for seeds 1, 2 and 3, and write the six hashes to `baseline.md`. Run one of them twice. Expected: the same hash both times.
- [ ] **Step 3:** write `move-files.cjs`. It takes a JSON map `{ "old/path.ts": "new/path.ts", ... }` (files or whole folders) and:
  - reads every `.ts`, `.mjs` and `.cjs` file under `app/` (or `apps/` and `packages/` before Task 1), `tests/`, `bench/` and the configs;
  - finds every relative specifier (`from '…'`, `import('…')`, `new URL('…', import.meta.url)`, `export … from '…'`);
  - resolves each against the importing file's old location, maps the target through the map, and rewrites it relative to the importing file's new location;
  - then moves the files.

  It writes LF, refuses to overwrite an existing file, and prints how many specifiers it rewrote.

- [ ] **Step 4:** dry-run it on a two-file temporary folder that imports a JSON file. Expected: the imports are rewritten to the new depth.

### Task 1: One `app/` folder

**Files:**

- Move: `apps/client`, `apps/server`, `packages/shared` and `packages/room` to `app/client`, `app/server`, `app/shared` and `app/room`.
- Modify:
  - the root `package.json` (`workspaces`, `start`, `build`);
  - `app/client/tsconfig.json` and `app/server/tsconfig.json` (`include`);
  - `app/client/vite.config.ts`;
  - `eslint.config.js`;
  - `.gitignore`;
  - the hard-coded paths in `tests/*.ts`, `bench/*.ts` and `bench/browser/browser.mjs`.
- Regenerate: `package-lock.json` (with `npm install`).

- [ ] **Step 1:** move the four folders with `move-files.cjs`, using a folder map. Then fix the non-import paths it doesn't touch: the workspace globs, the script paths, the tsconfig includes, the ESLint and gitignore globs, and the tests' `../apps/…` and `../packages/…` file paths.
- [ ] **Step 2:** run `npm install`. Expected: exit 0, with `package-lock.json`'s workspace paths now under `app/`.
- [ ] **Step 3:** run `grep -rn "apps/\|packages/" --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=superpowers --exclude-dir=.git .` Expected: no hits outside `README.md` and `docs/` (those change in Task 6).
- [ ] **Step 4:** run the Global Constraints checks and `npm run build`. Expected: everything matches the baseline, and the build exits 0.
- [ ] **Step 5:** run the six `npm run browser:*` checks. Expected: all pass.

### Task 2: Topic folders

**Files:** moves only, as in the spec's goal 2 and this map (module names without `.ts`):

- **`app/shared/src`** (`index.ts` stays at the top):
  - `core/`: constants, geometry, rng, noise, data-check, json-length, info-change, refusals (created in Task 3)
  - `sim/`: as now
  - `net/`: protocol, protocol-schemas, commands, wire-codec, reliable-stream
  - `items/`: items, item-data, inventory, tools, metals, armor-sets
  - `buildings/`: buildings, breaking, fences, light, tanks, pipes, waystones
  - `crafting/`: recipes, stations, machines, machine-data, crucible, crucible-setup, steam, altar, lunchbox
  - `world/`: terrain, coast, world-gen, world-gen-data, tile-facts, dungeon, camps, daylight, cold, plants, crops, drops-data, data-keys
  - `creatures/`: mobs, mob-files, mob-attacks, monsters, animals, pets, bees, bugs
  - `player/`: movement, weapons, rafts, fishing
- **`app/room/src`** (game-room, room-contexts, tick-loop, chunk-sync and index stay at the top):
  - `players/`: server-player, player-moves, rafts, warps, food, fishing, digging
  - `commands/`: commands, command-context, building-rules
  - `buildings/`: server-machines, upkeep, pipes, rituals, metalwork
  - `combat/`: combat, hits, drops, effects
  - `creatures/`: creatures, mob, mobs, bodies, hunting, steering, pets, bees, bugs
  - `creatures/animals/`: animals, herd-life, animal-hunting, animal-ropes
  - `creatures/monsters/`: monsters, frost-lich, golem
  - `world/`: chunk-growth, wild-growth, dungeons
  - `save/`: save, save-schema
- **`app/client/src/game`** (context, parts, news, frame-loop, controls, page-ui, panel-actions and debug stay at the top):
  - `combat/`: attacks, attack-shapes, attack-feedback, shots, effects, ground-marks, clouds, traps
  - `creatures/`: mobs, animals, monsters, pets, bugs, ropes
  - `buildings/`: building-views, machine-views, crafting, crucible, lunchbox, waystones
  - `player/`: players, use, overlay, footsteps, reeling, fishing-sounds, light-tracker
- **Modify:** `app/shared/package.json` and `app/room/package.json` `exports` (the subpaths keep their names, pointing at `net/protocol-schemas.ts` and `save/save-schema.ts`).

Steps:

- [ ] **Step 1:** write the map as JSON and run `move-files.cjs`. Expected: every file moved, and a rewrite count printed.
- [ ] **Step 2:** update the two `exports` blocks.
- [ ] **Step 3:** run the Global Constraints checks, and `ls app/shared/src app/room/src app/client/src/game`. Expected: everything matches the baseline, and only the files named above are left at each top level.
- [ ] **Step 4:** run the six browser checks. Expected: all pass.

### Task 3: Layers and cycles

**Files:**

- Create:
  - `app/shared/src/core/refusals.ts` (the `Refusal` type and its codes, moved out of `net/commands.ts`);
  - `tests/layers.test.ts`.
- Modify: the modules behind the upward imports found by `imports.cjs` and the layer analysis.

**Interfaces:**

- Produces: `tests/layers.test.ts` with two tests:
  - "no import cycles" (type imports included) over `app/shared/src`, `app/room/src` and `app/client/src`;
  - "imports point down the layers", for shared and room, from an explicit module-to-layer map.

  On failure, each names the offending modules.

The layer order:

- **shared:** `core` → `items` → `content` (buildings' definitions, crafting, crops, plants, creatures' definitions, camps' data) → `sim` (with `world/data-keys`) → `rules` (light, tanks, pipes, weapons, movement, rafts, cold, terrain, coast, world-gen, tile-facts, dungeon, bugs, fishing, camps) → `net` → `index`.
- **room:** `base` (mob, creatures, effects, drops, bodies, steering, hunting, command-context) → `parts` → `creatures` (with world/dungeons and players/digging) → `commands` → `room`.

Steps:

- [ ] **Step 1: Write the failing test.** Write `tests/layers.test.ts`, run `npx tsx --test tests/layers.test.ts`, and check that it fails for the right reasons. Expected: FAIL, listing the shared, room and page cycles, the upward imports, and the runtime cycle between commands and building rules.
- [ ] **Step 2: Fix the shared upward imports.**
  - **Move down:** `Refusal` to `core/refusals.ts`; `Box` and `PlayerPosition` to `core/geometry.ts`; `isBuildingKind` and `BuildingKind` to a building-kinds module below `items`.
  - **Move layer:** `crucible-setup` and `machine-data` go to the `items` layer.
  - **Inventory and pets:** inventory's `isPet` check takes the pet keys from a module in the `items` layer.
  - **Re-file in the map:** `data-keys`, light, tanks, pipes, weapons, bugs, fishing and camps, as above.

  Run the test after each fix. Expected: shared failures shrink to none.

- [ ] **Step 3: Fix room and the page.**
  - **Room context interfaces:** the command context declares small interfaces for what it needs from animals and combat, and those classes satisfy them; the context no longer imports their modules.
  - **Room types moving down:** `CommandOutcome` into the context's module; `BeeState`, `Told`, `Bugs` and `Monsters` into base-layer modules.
  - **Room modules moving up:** dungeons and digging go to the creatures layer.
  - **The runtime cycle:** break `commands`↔`building-rules` by moving the helper they share into its own module.
  - **The page:** break `game/context`↔`game/creatures/pets` the same way.

  Expected: `tests/layers.test.ts` passes.

- [ ] **Step 4:** run the Global Constraints checks. Expected: they match the baseline, with the new layer tests passing.

### Task 4: Split the multi-job files

**Files:**

- Create:
  - `app/room/src/players/player-life.ts`: joining, leaving, beds, waking, being hurt, being moved;
  - `app/room/src/session.ts`: receiving requests, inputs and acknowledgements, resending, and phase C sending;
  - `app/room/src/save/room-save.ts`: `exportSave` and loading;
  - `app/room/src/world/camps.ts`: `tendCamps`, `makeCamp`, `campRoll`, `rollPlaces` and `refillRocks`, out of `monsters.ts`.
- Modify: `game-room.ts` (it keeps the tick order, `TICK_STEPS`/`TICK_ORDER`, and the wiring), `creatures/monsters/monsters.ts`, `room-contexts.ts`, and the layer map.

**Interfaces:**

- `GameRoom`'s public methods keep their names and signatures, because the server, the worker, tests and benchmarks call them.

Steps:

- [ ] **Step 1:** move the members, one module at a time; running the checks after each. Each new module is a class or functions handed what it needs, in the same style as the room's other parts.
- [ ] **Step 2:** run the Global Constraints checks. Expected: they match the baseline, and `game-room.ts` is under 700 lines.

### Task 5: Buildings by family

**Files:**

- Create, one per family where that package has code for it (walls, fires, stations, storage, liquids, clay-metal, farming, wild, camps, furniture, factory):
  - `app/shared/src/buildings/families/<family>.ts`: the definitions, the records and the steps;
  - `app/room/src/buildings/families/<family>.ts`: the use rules and the server steps;
  - `app/client/src/game/buildings/families/<family>.ts`: the looks, the views and the panels.
- Modify: `buildings.ts` (`DEFS` assembled from the families), `sim/entity.ts` (`RECORDS`), `building-rules.ts` (`RULES`), `building-looks.ts` (`LOOKS`), `machine-views.ts` (`PANELS`), and `building-views.ts`, whose switch becomes a per-family lookup.

**Interfaces:**

- Each family module exports a typed partial table for each concern, for example `WALL_DEFS: { [K in WallKind]: … }`. The assembled table is `{ ...A, ...B }` with `satisfies` the full `Record<BuildingKind, …>`, so the compiler still checks that every kind is present.

Steps:

- [ ] **Step 1: Snapshot.** Write a scratch script that dumps `Object.keys(BUILDINGS)`, each kind's record `fields`, `lists` and `slots`, and the keys of `LOOKS`, `PANELS` and `RULES` to JSON, and save it as `tables-before.json`.
- [ ] **Step 2: Shared families.** Move the definitions and records into the shared family modules, and assemble the tables in the same key order as the snapshot. Then dump again. Expected: identical to `tables-before.json`.
- [ ] **Step 3: Room families.** Move the use rules and server steps the same way. Expected: the dump is still identical, and the Global Constraints checks pass.
- [ ] **Step 4: Page families.** Move the looks, views and panels the same way, replacing the building-views switch. Expected: the Global Constraints checks pass, and the six browser checks pass.

### Task 6: Docs, hosting and the final check

**Files:**

- Modify: `README.md` and every `docs/*.md` that names a path; the "Layers" section in `docs/architecture.md`; the "A building" section in `docs/adding-content.md`.

- [ ] **Step 1:** update the paths, add the layer order to architecture.md (written in plain words, as the docs' style asks), and rewrite "A building" for family modules.
- [ ] **Step 2:** run `node <workspace>/check-docs.cjs`. Expected: `missing: 0`, with every file within its cap.
- [ ] **Step 3:** make a fresh copy of the tracked and untracked files, then run `npm ci`, `npm run build`, and `HOST=127.0.0.1 PORT=3000 UDP_PORT=10001 NODE_ENV=production DATA_DIR=<tmp> node --run start`. Curl `/health` and `/`. Expected: `ok` and `text/html`.
- [ ] **Step 4:** run the Global Constraints checks and the six browser checks one last time. Expected: all match the baseline and pass.
