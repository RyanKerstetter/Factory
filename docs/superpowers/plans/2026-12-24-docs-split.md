# Splitting INFO.md Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 46,000-word INFO.md with a README.md for Ryan and nine short topic files in `docs/` for Claude, about a quarter of the length in all.

**Architecture:** First, read INFO.md whole into a topic map that sends every topic to one destination file. Then write each file from the map, shorter, following the writing rules. A checker script makes sure every code name and path the docs mention exists. Last, a coverage pass ticks off every topic in the map, then INFO.md is deleted.

**Tech Stack:** Markdown, Prettier (printWidth 160), and a Node checker script kept in the plan's workspace.

**Spec:** `docs/superpowers/specs/2026-12-24-docs-split-design.md`

## Global Constraints

- The writing rules (from the spec):
  - give the rules and the reasons, in the present tense;
  - copy no values from `data/*.json`: name the file and the field instead;
  - give code names only for entry points and for what's hard to find by searching, and every one must exist;
  - include no history of fixes;
  - write each paragraph as one line, not hard-wrapped.
- README.md is for Ryan. docs/ is for Claude, when designing the game.
- No changes to the game's behaviour or to code, beyond the two comments that name INFO.md and `.prettierignore`.
- `docs/superpowers/` stays untouched.
- No commits and no branch: Ryan commits the work themselves (a standing instruction). The skills' commit steps are left out.
- All files are LF. Edit with the scratchpad `lib.cjs` `edit()`, or Write for whole new files. No `sed -i` on project files.
- Word caps, checked by the checker:

  | File               | Cap (words) |
  | ------------------ | ----------- |
  | README.md          | 1,500       |
  | architecture.md    | 2,500       |
  | adding-content.md  | 1,300       |
  | world.md           | 1,600       |
  | playing.md         | 1,100       |
  | crafting.md        | 1,900       |
  | building.md        | 900         |
  | combat.md          | 1,400       |
  | creatures.md       | 1,200       |
  | farming-fishing.md | 900         |
  | **Total**          | **13,000**  |

## Review Focus

1. **A rule that lived only in INFO.md gets dropped.** For example: the station speed maths, "Put out" letting the fire burn on, or animals only running near players. The coverage pass in Task 12 ticks every topic in the map against the file it went to.
2. **A code name or path that doesn't exist**, whether misspelt, renamed or invented. The checker fails on it, in every file task.
3. **A value copied from the data files.** Every line with a digit is read in each file task. Only structural constants (`SUB`, `TPS`, ports) and examples that name their field may stay.
4. **One topic described differently in two files.** A topic lives in one file, and any other file gives only a one-line pointer to it. Task 12 greps for the shared topics (chests, the bee box, armour, the cold, the altar) and checks this.
5. **README instructions that don't work.** Every command in README.md must be in `package.json`'s scripts, and every setting in `apps/server/src/index.ts` or `save-folder.ts`. Task 4 checks both.

---

## Steps every file task uses

For a file task (Tasks 2–11), with **F** the file, **cap** its word cap, and **topics** its rows in the topic map:

- [ ] **Read** the INFO.md passages for F's topics (their line ranges are in the map), and the code or data each names, wherever it's unclear what is still true.
- [ ] **Write F** with the Write tool, following the writing rules. Each topic gets its rules, its reasons, and one "Code:" or "Data:" line naming its entry points.
- [ ] **Run** `node .superpowers/sdd/2026-12-24-docs-split/check-docs.cjs`. Expected: `missing: 0`, and F's word count is at or under its cap.
- [ ] **Run** `grep -n '[0-9]' F` and read every line. Expected: no value copied from `data/*.json`. Rewrite any line that has one.
- [ ] **Run** `npx prettier --write F` and then `npx prettier --check F`. Expected: `All matched files use Prettier code style!`
- [ ] **Mark** F's topics `done` in the topic map.

---

### Task 1: Topic map and checker

**Files:**

- Create: `.superpowers/sdd/2026-12-24-docs-split/topics.md` (the topic map)
- Create: `.superpowers/sdd/2026-12-24-docs-split/check-docs.cjs`

**Interfaces:**

- Produces:
  - `topics.md`: one row per topic, as `| INFO.md lines | topic | destination file | status |`;
  - `check-docs.cjs`: run from the repo root with no arguments; exits 1 if anything is missing or a cap is exceeded.

- [ ] **Step 1: Read INFO.md whole, in parts, and write `topics.md`.** Each bold label, table and loose paragraph is a topic. Give each one exactly one destination from the spec's file list, decided by what it is about, not by the heading it sits under. A topic about a fix with no lasting rule gets the destination `drop`, with a reason.
- [ ] **Step 2: Write `check-docs.cjs`.** It reads `README.md` and `docs/*.md` (not `docs/superpowers/`) and checks:
  - every backticked token with a `/` or a file extension (`.ts .json .mjs .cjs .md .png .css .ogg`) exists, from the repo root, or else as a basename under `apps/ packages/ bench/ tests/ data/ res/`;
  - every backticked identifier (no spaces, with an inner capital or an underscore, such as `topUp`, `SaveFolder`, `DATA_DIR`, `Ground.paintDugOn`) appears in a file under `apps/ packages/ bench/ tests/ data/` (not `node_modules` or `dist`). Quotes are stripped first;
  - every relative markdown link resolves.

  It prints each miss, `missing: N`, each file's word count against its cap, and the total against 13,000.

- [ ] **Step 3: Run it.** Expected: with no docs yet, `missing: 0` and every count 0.
- [ ] **Step 4: Plant a fake name to prove it catches one.** Put `` `notARealThing` `` and `` `apps/nope.ts` `` in a throwaway `docs/zz-check.md` and run the checker. Expected: both are reported, it exits 1, and then the file is deleted.

### Task 2: docs/architecture.md (cap 2,500)

**Topics:**

- project structure (packages, apps, what runs where);
- how data is loaded and checked;
- networking: the factory is deterministic, random ticks, items on the ground, the mobs, chunks, ports and links, where a building runs (lockstep or on the server), the log (joining a chunk, desyncs), commands, player movement, timing, leaving, the pipes' networks, not built yet;
- the save format (seed plus what differs);
- testing the netcode;
- performance (measuring, what keeps it light).

**Must keep:** the lockstep rule and the rule for what runs on the server alone (stations, the altar). The world grows from the seed, and only what differs is saved.

### Task 3: docs/adding-content.md (cap 1,300)

**Topics:**

- adding an item, a recipe, a crop, a station recipe, an animal, a monster, a building, a plant or rock, a kind of creature, or a change to what a building keeps;
- what each data file holds (the `data/` list in "Project structure", including `data/mobs/<kind>.json`);
- metal icons from base pictures and palettes;
- models built in code;
- sounds from the code's side (where a sound comes from, adding a new one).

**Must keep:** data is checked on load and a bad entry stops with a message naming it. Changing what a building keeps means bumping `SAVE_VERSION` and converting worlds with a scratch script (no compatibility code).

### Task 4: README.md (cap 1,500), `.prettierignore`, code comments

**Files:**

- Create: `README.md`
- Modify:
  - `.prettierignore`: remove `INFO.md`, and reword the comment's "and the docs";
  - `apps/server/src/index.ts:25`: "Hosting" in README.md;
  - `packages/shared/src/pipes.ts:21`: "Networking" in docs/architecture.md.

**Topics:**

- what the game is;
- run it: create, load, join and play offline;
- where saves are kept;
- the commands table;
- the settings (env vars);
- hosting;
- replacing icons and sounds (the user's side of "Art" and "Sound");
- a short folder map;
- a list of the docs with one line each.

- [ ] **Extra step:** run `node -e "console.log(Object.keys(require('./package.json').scripts).join(' '))"` and check every `npm run X` in the README against it. Grep each env var in the README in `apps/server/src/index.ts` and `apps/server/src/save-folder.ts`. Expected: all found.

### Task 5: docs/world.md (cap 1,600)

**Topics:**

- the islands and biomes (the forest, mountains, meadow and desert), terrain, deep ocean, water and surf, the fog and truesight;
- what grows wild: trees, palms, bushes, rocks, mushrooms, frostgrass, flint, grass, where plants take root, berry bushes, saplings and sprouts;
- day and night, the light of fires, the torch;
- the cold;
- camps: goblins, mummies, skeletons, how many and where;
- the dungeon: the way through, spike traps, the lich's rooms and fight, what it leaves;
- the pyramid (outside, inside, the golem).

### Task 6: docs/playing.md (cap 1,100)

**Topics:**

- the controls table;
- the inventory, the hotbar and the gear panel;
- health and respawn;
- food and potions;
- sleeping;
- armour, armour sets and insulation (the cold's rules stay in world.md, with a pointer here);
- PvP;
- bodies blocking each other;
- the dev tools: item spawning, flying, the F3 debug view.

### Task 7: docs/crafting.md (cap 1,900)

**Topics:**

- the workbench and how stations include each other (the speed maths);
- hand crafting;
- the stump, the alchemy table, the glass blowpipe, the carpenter's bench, the pottery station;
- the campfire and fuel, "Put out", the makeshift oven;
- the kiln, charcoal and firing, bricks and grog;
- the crucible, the ingot mold, the anvil, the hammer, the wrench;
- the pipes, the bronze heater and boiler, the mechanical loom, the drying rack, the well;
- the pedestal, the altar, the waystone, the target dummy;
- the bucket and items that carry something, the lunchbox, the barrel, the raft;
- the worker skeleton and automation.

### Task 8: docs/building.md (cap 900)

**Topics:**

- stone floors;
- wooden walls, doors and floors;
- stone and brick walls;
- fences and gates;
- the chest and chests;
- the armour stand, the feed trough, rope;
- the building hammer;
- breaking what you put down.

### Task 9: docs/combat.md (cap 1,400)

**Topics:**

- what you see;
- melee, attack sequences, stepping forward, windups and committed windups, where an attack comes out;
- the bow and sling, charged attacks, the frost lich's weapons, the bronze weapons, a thrown spear;
- a moment's grace, hitting a creature;
- red marks and creatures' effects, poison;
- each monster: skeletons and archers, mummies, goblins and goblin archers, dust elementals, plain melee windups.

### Task 10: docs/creatures.md (cap 1,200)

**Topics:**

- animals only run where something is going on;
- deer, cows, spiders, wolves, scarabs;
- noticing, unclumping, pathfinding;
- male and female, hunger, stats and genetics, breeding, products, food and gates, killing;
- pets (keeping near, holding right click, fighting);
- bees (honey, honeycomb, anger, a smoked hive, the queen leaving, the bee box);
- what's put away for later.

### Task 11: docs/farming-fishing.md (cap 900)

**Topics:**

- farmland, watering and compost (one bonus at a time);
- crops and growing;
- fishing (casting, the bite, the fight and the counter-pull, what is drawn and heard);
- the bronze spade, digging, bugs, the bug net, letting go.

### Task 12: Coverage, removing INFO.md, memory

**Files:**

- Delete: `INFO.md`
- Create: memory note `docs-layout.md`, plus its line in `MEMORY.md`

- [ ] **Step 1: Check the map.** Every row of `topics.md` should be `done` or `drop`, with a reason. Expected: no rows still open.
- [ ] **Step 2: Check the shared topics.** Grep `README.md docs/*.md` for chests, bee box, armour, cold, altar and insulation. Expected: each is explained in one file, and any other file only points to it.
- [ ] **Step 3: Look for leftover references.** Run `grep -rn "INFO.md" --exclude-dir=node_modules --exclude-dir=superpowers --exclude-dir=.superpowers .`. Expected: no matches once INFO.md is deleted.
- [ ] **Step 4: Run the final checks.** Run the checker, then `npm run format:check`, then `npm run typecheck`. Expected:
  - the checker gives `missing: 0`, every file is at or under its cap, and the total is at most 13,000;
  - Prettier is clean;
  - the typecheck exits 0.
- [ ] **Step 5: Write the memory note.** It covers:
  - README.md is for Ryan, and `docs/*.md` is for Claude;
  - read the topic's file before designing in it;
  - when a change alters a rule, rewrite that sentence where it is, without adding a note;
  - no data values and no history of fixes;
  - keep under the caps;
  - the checker's path.
