# Code layout and layering: design

## Why

The code feels all over the place. The overall architecture is sound (four packages with clear jobs, a room that never touches the disk or the network, the lockstep/server split, a 3D view cut off from the game), but the files are not organised to match it:

- **Flat folders**: `packages/shared/src` has 60 files in one folder, `packages/room/src` 45, and the page's `game/` 35.
- **Two top-level code folders**: `apps/` and `packages/`, a split that means little in a project this size.
- **Tangled imports**: counting type imports, 32 shared modules form one cycle, including the simulation core, and 16 room modules form another. At runtime there is one real cycle (`commands.ts` and `building-rules.ts` in room). The big tangles come from about 45 imports that point "up" a sensible layer order.
- **Files doing several jobs**: `game-room.ts` (1,394 lines) holds the tick order, the network session, the players' lifecycle and save glue. `room/monsters.ts` holds monster behaviour and camp upkeep.
- **Each building spread over many files**: the 71 building types each have entries in five tables organised by concern (definitions, records, looks, panels, rules), plus a 36-case switch in the page's building views. One kind, such as the kiln, appears in 16 files.

Ryan approved the whole set: one `app/` folder, grouping, untangling the imports, splitting the multi-job files, and grouping buildings into modules.

## Goals

1. **One `app/` folder.** `app/shared`, `app/room`, `app/server` and `app/client` replace `apps/` and `packages/`. Each stays its own npm workspace package, so the package-name imports (`@factory/shared`, `@factory/room`) don't change.
2. **Topic folders** inside each package, as approved:
   - **shared:** `core/`, `sim/`, `net/`, `items/`, `buildings/`, `crafting/`, `world/`, `creatures/`, `player/`;
   - **room:** `players/`, `commands/`, `buildings/`, `combat/`, `creatures/` (with `animals/` and `monsters/`), `world/`, `save/`;
   - **page:** `game/combat/`, `game/creatures/`, `game/buildings/`, `game/player/`.

   The page's `audio/`, `net/`, `render3d/` and `ui/` stay as they are.

3. **No import cycles anywhere,** type imports included, in shared, room and the page, and a test that fails if one comes back.
4. **A written layer order for shared and room,** checked by the same test:
   - **shared:** core → items → content definitions → simulation → world rules → network;
   - **room:** creature and body basics → the room's parts → creatures → commands → the room itself.
5. **Smaller jobs:**
   - `game-room.ts` keeps the tick order and wiring;
   - the players' lifecycle (joining, leaving, beds, waking, being hurt, being moved), the network session (requests, inputs, acknowledgements, resending, what each page is sent) and the save glue each move to a module of their own;
   - camp upkeep moves out of `monsters.ts`.
6. **Buildings by family.** Each family of building types (walls and fences, fires, stations, storage, liquids and steam, clay and metal, farming, wild plants and rocks, camps and landmarks, furniture, the factory) gets one module in each package where it has code:
   - **shared:** what it is, what it keeps, what it does each tick;
   - **room:** what using it does, and its server-side step;
   - **page:** its look, its view and its panel.

   The per-concern tables are assembled from the family modules, still checked by the compiler for every kind. The building-views switch becomes per-family functions.

7. **The docs follow:** paths in README.md and docs/, a "Layers" section in architecture.md, and the building section of adding-content.md rewritten for families.

## Non-goals

- **No change to how the game behaves,** to the data files, or to the save format.
- **No change to the networking design,** the lockstep/server split, or the four packages' jobs.
- **The page's `Game` object stays as it is.** It is the page's composition root; reining it in is a separate question.
- **The page's `render3d/` and `ui/` folders aren't reorganised,** beyond import updates.
- **The old dated plans and specs in `docs/superpowers/` aren't updated.**

## Anti-goals

- **Any behaviour change.** A refactor that changes a hash, a test or a browser check has broken something.
- **Wrapper or re-export modules** kept only so old paths keep working. Every import points at the real module.
- **Replacing a cycle with a hidden one,** such as a dependency injected only to get round the test, where a plain module move would do.

## Constraints

- **The proof of "no behaviour change":**
  - the fuzzer prints the same hash for the same seed before and after every phase, with and without `--creatures`;
  - all tests pass (currently 471, with 2 skipped);
  - typecheck, lint and Prettier are clean;
  - the six browser checks pass;
  - a fresh copy installs (`npm ci`), builds and runs as the Host runs it.
- **Order-sensitive things keep their order:** each building's field order (it sets the wire and hash order), and anything listed to the player in data order. The order of `BUILDINGS`' keys feeds the wire codec's name list, which both sides build from the same code, so it may change; but if the fuzz hash moves, the order is the first suspect.
- **Hosting must still work:** the Host runs `npm ci`, `npm run build` and `npm start`. `package-lock.json` is updated by `npm install` after the move.
- **Editing rules:** files stay LF; edits are made with scripts, never `sed -i`. File moves are done by a script that rewrites every relative import, including JSON imports of `data/` and `res/`, whose depth changes.

## Approaches considered

**Where the code lives:**

- **One `app/` folder with four packages inside (chosen).** The 244 package-name imports stay; only around 25 config, test and benchmark files with hard-coded paths change.
- **One folder as a single package.** Rejected: it means rewriting all 244 imports and mixing every package's dependencies (three.js and the Geckos client would sit beside the Geckos server), for one less concept.

**Untangling:**

- **A layer order with misplaced modules and types moved to the right layer (chosen).** The import analysis shows nearly every upward import is a type or helper living in the wrong module: `Refusal` in `commands.ts`, `Box` and `PlayerPosition` in `movement.ts`, `data-keys` filed as "core" though it registers content, light, tanks, pipes and weapons acting on the world, and `isBuildingKind` needed by items.
- **Making the simulation a bottom layer that content registers into.** Rejected: in this code the simulation's records are the table of every building type, so inverting it would be a large redesign. Putting the simulation above the content definitions matches how the code already works, and needs only the moves above.

**Buildings:**

- **One module per family (chosen).** It brings a building's pieces together, and adding one in an existing family touches one file per package plus data.
- **One module per type.** Rejected: 71 types, many of them only a hit count, would give 200 tiny files.
- **Leave the per-concern tables as they are.** Rejected by Ryan's "everything".

## Phases

Each phase leaves the game working and passing every check, so it can stop or be reviewed after any phase.

0. **Baseline:** record the fuzz hashes (several seeds, with and without `--creatures`) and the test counts.
1. **Move to `app/`:** move the folders; update the workspaces, scripts, tsconfig includes, the Vite and ESLint configs, `.gitignore`, and the tests' and benchmarks' paths; refresh `package-lock.json`.
2. **Topic folders:** move the files and rewrite the imports with a script.
3. **Layers and cycles:** fix the upward imports and the runtime cycle; add `tests/layers.test.ts` (no cycles in shared, room or the page; no upward imports against the written layer order).
4. **Split the multi-job files:** `game-room.ts`, and camps out of `monsters.ts`.
5. **Buildings by family:** shared, room and page family modules; the tables assembled from them.
6. **Docs:** paths, the layer section, the building section; run the docs checker.

## Left to the builder (Claude's calls)

- **The exact family each building type joins,** and the names of the new modules split out of `game-room.ts`.
- **Where a misplaced type moves** (for example `Refusal` to `core/refusals.ts`).
- **How the room's command context stops importing its implementations:** small interfaces declared beside it, which the implementations satisfy.
- **Re-checking the layer map against the code** once the files are in their folders. A module can move layer if its imports show the map was wrong, with the reason noted.
