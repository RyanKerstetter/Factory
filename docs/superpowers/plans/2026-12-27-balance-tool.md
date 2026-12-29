# Balance Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A separate page (`npm run balance`) to compare every weapon attack with every creature's health and armour, and every creature attack with a player's loadout. Its numbers can be edited live and the changed data files exported with their hand layout kept.

**Architecture:** A new workspace, `app/balance`, with its own Vite setup. It reads the data files' text through Vite (`?raw`), so edits can be written back into that text, number by number. Two pure modules, tested under `tests/`, hold the maths and the text edits: `rules.ts` (the game's rules, checked against the game's own functions) and `json-numbers.ts`. A small edit store sits on top of them. The views are plain DOM, all on one page: the grid, the duel (where the gear is picked, on the player's card) and the export. The pictures are the client's own creature models rendered once by three.js.

**Tech Stack:** TypeScript, Vite 6, three.js 0.180 (already in the repo), node:test via tsx, the repo's ESLint and Prettier.

**Spec:** `docs/superpowers/specs/2026-12-27-balance-tool-design.md`

## Global Constraints

- The game itself does not change. The only edits outside `app/balance` are the root `package.json` scripts, `tests/layers.test.ts`'s package list, `package-lock.json` (from `npm install`), `docs/adding-content.md`, and the new tests.
- No git: never stage, commit or push (the user's rule). Leave everything uncommitted.
- All files LF. Comments in plain words, hand-wrapped at 120 characters; Prettier `printWidth` 160.
- Tests never copy a number from `data/*.json` and never list what a recipe or attack is made of: read it from the data, or set up the test's own numbers.
- Never write into `data/`. Export is copy and download only.
- Damage rules as the game has them: `damageAfterArmor` from `@factory/shared` for every armour hit; the blizzard (`frost-lich`, `attack.blizzard`) goes through armour; poison goes through armour, builds up every tick and lands every half second (`POISON_EVERY` = TPS / 2, as in `app/room/src/combat/effects.ts`), and a new hit starts it again.
- Look: flat and minimal, the Gray pack's colours (panel `#2b2a32`, deep `#1c1b21`, line `#585764`, highlight `#8b8a9c`, text near-white), one system sans-serif font (`system-ui`). No pixel art and no pixel fonts in the interface itself; the only pixel art is the item icons (`res/icons/`), drawn sharp (`image-rendering: pixelated`) at a whole multiple of their size.
- Port 5174 for the tool's dev server, so it never clashes with the game's 5173.

## Review Focus

- **A data file edited by hand while the tool is open** (Vite reloads the page). Edits still at a path that exists are kept; any whose path no longer exists are dropped, without an error. Test in Task 3.
- **Typing something that isn't a number** (empty, `-`, `abc`, `1e`) into a field. The last good value stays and the field is marked, never NaN in the maths. Test in Task 3 (`parseEdit`).
- **An edit set back to the file's own value.** It is no longer an edit, and the file drops out of the export list. Test in Task 3.
- **Enormous hit counts and attacks with no damage** (1-damage hits on a 2,000-health golem; the bug net's 0). The simulation stops at a cap and shows `999+`; 0 damage shows `—`, never Infinity. Test in Task 2.
- **A new weapon, creature or attack added to the data.** It shows up with nothing else changed; a creature with no model gets a plain placeholder picture. Test in Task 2 (attacks found by walking the file); the placeholder in Task 5.

---

### Task 1: Number edits that keep a file's layout

**Files:**

- Create: `app/balance/src/json-numbers.ts`
- Test: `tests/balance-json.test.ts`

**Interfaces:**

- Produces:
  - `type Span = { start: number; end: number }`
  - `numberSpans(text: string): Map<string, Span>` maps every number's path to where it is in the text. Paths are keys and array indexes joined by `/`, e.g. `attack/throw/damage` or `goblin/attacks/0/damage`.
  - `withNumbers(text: string, edits: ReadonlyMap<string, number>): string` throws on a path that has no number.
  - `formatNumber(value: number): string`.

- [ ] **Step 1: Write the failing tests**
  - `'a number changed in a file changes only its own characters'`: the test's own hand-laid-out text, two attacks on one line plus nested objects, arrays and decimals. Changing one path leaves the rest of the text byte for byte. `JSON.parse` of the result equals the parsed original with that one value set.
  - `'every number in every data file is found, and putting each back as it was gives the file unchanged'`: covers every `data/**/*.json`. The span count equals an independent walk's count of numbers. `withNumbers(text, every path → its own value)` equals `text`.
  - `'a path with no number is refused'`: `assert.throws`.
  - `'numbers are written as short as they read'`: `formatNumber(3)` is `'3'`, `0.45` is `'0.45'`, `-2` is `'-2'`, and `0.1 + 0.2` gives `'0.3'` (rounded to 6 places).
- [ ] **Step 2: Run them, expect failures** with `npx tsx --test tests/balance-json.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `json-numbers.ts`** as a recursive-descent scan of JSON that keeps the path and the offsets of every number token (strings scanned with their escapes). `withNumbers` replaces spans from the end backwards. `formatNumber` rounds to 6 decimal places, then `String()`.
- [ ] **Step 4: Run them, expect passes.** Same command, expected PASS.

### Task 2: The rules

**Files:**

- Create: `app/balance/src/rules.ts`
- Test: `tests/balance-rules.test.ts`

**Interfaces:**

- Consumes: `damageAfterArmor`, `PLAYER_MAX_HEALTH`, `CHARGE_TICKS` and `TPS` from `@factory/shared`.
- Produces:
  - `type Data = { weapons; items; ammo; mobs: Record<string, object>; armor; sets; accessories; food }`, the parsed JSON of those files as the edit store gives them.
  - `type WeaponAttack = { id: string; weapon: string; name: string; charged: boolean; ammo?: string; damage: number; paceTicks: number; poison?: { perSecond: number; ticks: number }; path: string }`. `path` is the attack object's path in `weapons.json`, e.g. `bow/charged`.
  - `weaponAttacks(data: Data): WeaponAttack[]`, in `weapons.json` order.
  - `type CreatureAttack = { name: string; path: string; damage: number; throughArmor: boolean }`
  - `creatureAttacks(key: string, mob: object): CreatureAttack[]`
  - `type Loadout = { head?: string; body?: string; feet?: string; accessories: string[]; effects: string[] }`: `effects` are `food.json` keys, truesight's included. `withEffect(loadout, key, data)` adds one, taking the place of one of its kind, as the game does.
  - `type PlayerStats = { armor: number; health: number; attack: number; regen: number; healOnHit: number; sets: string[] }`
  - `playerStats(data: Data, loadout: Loadout): PlayerStats`, where `PlayerStats` also has `armorParts: { worn: number; set: number; accessories: number; effect: number }` and `healthParts: { base: number; truesight: number; set: number }`.
  - `hitOnCreature(damage: number, attack: number, armor: number): number`
  - `hitOnPlayer(attack: CreatureAttack, armor: number): number`
  - `type Kill = { perHit: number; hits: number; seconds: number; poisonDealt: number; capped: boolean }`
  - `killCreature(attack: WeaponAttack, bonus: number, creature: { hp: number; armor: number }): Kill | undefined` gives undefined for 0 damage, and `KILL_CAP = 999` hits.
  - `hitsToDown(perHit: number, health: number): number`
  - `type EffectChoice = { key: string; kind: 'armor' | 'regen' | 'poison' | 'truesight'; amount: number; path: string }` (`path` is the amount's path in `food.json`) and `effectChoices(data: Data): EffectChoice[]`: every `food.json` entry with an effect, and truesight.

- [ ] **Step 1: Write the failing tests**, reading every number from the data files or setting up the test's own:
  - `'every weapon has a row for its plain attack and its charged one, and one for each kind it shoots'`: for each weapon in `weapons.json`, the rows equal (1 + has charged) × (number of ammo kinds, or 1).
  - `'every damage in a creature file is one of its attacks, found once'`: an independent walk counts objects with `damage` per mob file. Their paths equal `creatureAttacks(...)`'s, and the blizzard alone is marked through armour.
  - `'a player's armour, health and attack match the game's own reckoning, whole sets included'`: covers every set worn whole, each set one piece short, two of the same accessory, each armour effect, two effects of one kind (the later counts alone), and truesight. Build a game `Inventory` with `playerInventory()` and the same items. Compare `armor` with `wornArmor(inv).defense + setBonus(inv).armor + wornAccessories(inv).armor + the effect's amount`. Compare `health` with `playerMaxHealth(inv, truesight)`, and `attack` with `setBonus(inv).attack`.
  - `'a hit is the game's damage after armour'`: `hitOnCreature(d, b, a) === damageAfterArmor(d + b, a)` over a grid of the test's own numbers. `hitOnPlayer` ignores armour for an attack through armour.
  - `'hits and seconds to kill: hits come at the attack's pace; poison lands between them and can finish it off'`: the test's own attacks and creature. Without poison: hits = ceil(hp / perHit), seconds = (hits − 1) × pace / TPS. With poison: one hit plus the poison kills a creature that one hit alone doesn't, and `poisonDealt` grows with time.
  - `'no damage is no kill, and a long fight stops at the cap'`: undefined for damage 0. 1-damage hits on hp 5,000 give `capped: true`, hits `KILL_CAP`.
- [ ] **Step 2: Run them, expect failures** with `npx tsx --test tests/balance-rules.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `rules.ts`.**
  - **Weapons:** names from `items.json` by key; otherwise the weapon's own `name`, else its key. Seconds become ticks with `Math.round(s * TPS)`. Pace is windup + cooldown, plus charge (or `CHARGE_TICKS`) for a charged attack. Poison comes from `ammo.json`.
  - **Creature attacks:** named by their path, with `kind` for the top attack.
  - **Player stats:**
    - a set counts only when every one of its pieces is worn;
    - each accessory kind counts once;
    - one effect per kind, from the `food.json` entries that have `armor` or `regen`;
    - truesight adds the `maxHealth` of the `food.json` entry with `truesight: true`.
  - **`killCreature`:** a tick loop. A hit lands every `paceTicks` from tick 0, and each hit restarts the poison with its carry at 0. Poison carry builds by `round(perSecond × 100)` every tick and lands every `TPS / 2` ticks after it starts, `floor(carry / (100 × TPS))` at a time. The loop stops at health 0 or at `KILL_CAP` hits.
- [ ] **Step 4: Run them, expect passes.** Same command, expected PASS.

### Task 3: The workspace, the data and the edit store

**Files:**

- Create: `app/balance/package.json` (`@factory/balance`, private, `type: module`, scripts `dev: vite` and `typecheck: tsc --noEmit`, deps `@factory/shared` and `three`, devDeps `vite` and `@types/three`, as the client has them)
- Create: `app/balance/tsconfig.json` (the client's, with `include: ["src", "../shared/src", "../client/src/render3d"]`)
- Create: `app/balance/vite.config.ts` (port 5174, `strictPort`, `open: true`)
- Create: `app/balance/index.html`, `app/balance/src/main.ts` (shell only), `app/balance/src/data-files.ts`, `app/balance/src/edits.ts`
- Modify: root `package.json`: add `"balance": "npm run dev --workspace @factory/balance"`, and `npm run typecheck --workspace @factory/balance` to `typecheck`.
- Modify: `tests/layers.test.ts`: add `'balance'` to `PACKAGES`.
- Test: `tests/balance-edits.test.ts`

**Interfaces:**

- Produces:
  - `DATA_FILES: Readonly<Record<string, string>>` (in `data-files.ts`) maps a repo path to its text for `data/weapons.json`, `items.json`, `ammo.json`, `armor.json`, `armor-sets.json`, `accessories.json`, `food.json` and every `data/mobs/*.json` (`import.meta.glob(..., { query: '?raw', import: 'default', eager: true })`).
  - `class Edits` (in `edits.ts`, no Vite or DOM, `storage` passed in):
    - `constructor(files: Readonly<Record<string, string>>, storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void })`
    - `value(file, path): number`, `original(file, path): number`, `isEdited(file, path): boolean`
    - `set(file, path, value): void` (setting the original value clears the edit), `reset(file, path): void`, `resetAll(): void`
    - `data(): Data` (all files parsed with edits applied, mobs keyed by file name)
    - `changedFiles(): Array<{ file: string; text: string }>`
    - `onChange(listener: () => void): void`
  - `parseEdit(input: string): number | undefined` gives undefined for anything that isn't a finite number.

- [ ] **Step 1: Write the failing tests** in `tests/balance-edits.test.ts`, on the test's own small files:
  - `'an edit changes the data and its file's text, and setting it back undoes it'`
  - `'edits are kept in storage and come back; one whose number has gone from the file is dropped'`: store the edits, then build a new `Edits` on a text without that path. No throw, and that path is not edited.
  - `'only files with edits are exported, each with only its edited numbers changed'`
  - `'what is typed counts only if it is a number'`: `parseEdit('')`, `'-'`, `'abc'` and `'1e'` give undefined; `'12'`, `'-3'` and `'0.5'` give numbers.
- [ ] **Step 2: Run them, expect failures** with `npx tsx --test tests/balance-edits.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `edits.ts`, plus the scaffold and `data-files.ts`. Run `npm install` so the workspace links. `main.ts` builds an `Edits` with `localStorage` and puts the page's empty frame up.
- [ ] **Step 4: Run** `npx tsx --test tests/balance-*.test.ts tests/layers.test.ts` and `npm run typecheck`. Expected: PASS, exit 0.
- [ ] **Step 5: Check the page starts:** `npm run balance`. Vite reports `localhost:5174` and the page loads without console errors (in headless Chrome, as in Task 8). Stop the server by its PID.

### Task 4: The grid

**Files:**

- Create: `app/balance/src/style.css`, `app/balance/src/number-field.ts`, `app/balance/src/grid-view.ts`, `app/balance/src/state.ts`
- Modify: `app/balance/src/main.ts` (the Grid and Duel switch at the top; the export panel goes beside them in Task 7)

**Interfaces:**

- Consumes: `Edits`, `weaponAttacks`, `killCreature`, `hitOnCreature`, `playerStats`.
- Produces:
  - `numberField(edits: Edits, file: string, path: string): HTMLInputElement`: an inline number field. It shows the current value, applies a value `parseEdit` accepts on `input`, marks itself while edited, and resets on Escape or double click.
  - `type Picked = { loadout: Loadout; weapons: Array<{ weapon: string; ammo?: string }>; creature: string }` and `picked(): Picked`, `pick(change: Partial<Picked>): void`, `onPicked(listener: () => void): void` (in `state.ts`, kept in `localStorage` under `balance-picked`; the gear starts empty, the weapon and creature the first of each).
  - `gridView(edits: Edits, onPick: (weapon: string, creature: string) => void): { element: HTMLElement; update(): void }` (`weapon` is the weapon's key in `weapons.json`; the grid reads the gear from `picked()`)

- [ ] **Step 1: Build the grid.**
  - A row per `WeaponAttack`: weapon name, a plain or charged label, its ammo, and a damage field.
  - A column per creature: picture slot, name, and hp and armour fields.
  - Each cell shows hits (`999+` when capped, `—` for none) with the damage per hit after armour under it. The cell colour runs on a log scale from 1 hit to `KILL_CAP`.
  - The header row and the first column stay put while scrolling.
  - Above it, a line saying what the gear picked in the duel adds (its attack bonus and the sets worn whole), or that none is picked.
  - A click on a cell picks that creature and adds that weapon (with that row's ammo) to your weapons if it isn't there, keeping everything else picked, and switches to the duel. `edits.onChange` and `onPicked` call `update()`.
- [ ] **Step 2: Check it in headless Chrome** (Task 8's script, grid part). There is one row per `weaponAttacks(edits.data())` and one column per mob file. Changing a creature's hp field changes its column's numbers with no reload. Expected: all checks ok.

### Task 5: The pictures

**Files:**

- Create: `app/balance/src/pictures.ts`
- Modify: `app/balance/src/grid-view.ts` (use them)

**Interfaces:**

- Consumes: `MONSTER_MODELS` and `ANIMAL_MODELS` from `../../client/src/render3d/creature-looks.ts`.
- Produces: `picture(key: string): string`, a data URL of a 160×160 picture drawn once and kept. A key with no model gets a plain placeholder data URL.

- [ ] **Step 1: Implement.** One `WebGLRenderer` with transparent clear, a hemisphere light plus a directional light from the front left, and a perspective camera framed on the model's bounding box from a three-quarter view above. Animals use their male model (`true`). `canvas.toDataURL()` each, then dispose the renderer.
- [ ] **Step 2: Check it in headless Chrome.** Every column header's `img` has a non-placeholder `src` for every mob file with a model. Take a screenshot and look at it.

### Task 6: The duel, with the gear on your card

**Files:**

- Create: `app/balance/src/icons.ts`, `app/balance/src/slot-picker.ts`, `app/balance/src/duel-view.ts`
- Modify: `app/balance/src/main.ts`, `app/balance/src/style.css`

**Interfaces:**

- Consumes: `Edits`, `picked`/`pick`/`onPicked`, `picture`, `weaponAttacks`, `creatureAttacks`, `playerStats`, `effectChoices`, `killCreature`, `hitOnPlayer`, `hitsToDown`, `numberField`.
- Produces:
  - `icon(item: string): string` (in `icons.ts`): the URL of an item's icon (its `icon` in `items.json`), from `import.meta.glob('../../../res/icons/**/*.png', { query: '?url', import: 'default', eager: true })`; an empty string for an item with none. The game's high-res icons are not used.
  - `openPicker(anchor: HTMLElement, choices: Array<{ key: string; name: string; image: string; note?: string }>, current: string | undefined, onChoose: (key: string | undefined) => void): void` (in `slot-picker.ts`): a list under the slot with "None" first. Escape or a click outside closes it.
  - `duelView(edits: Edits): { element: HTMLElement; update(): void }` (reads and changes `picked()`).

- [ ] **Step 1: Build your card (left).**
  - **Weapons:** a list, with "Add weapon" opening `openPicker` with every weapon. Each weapon in it has its icon, its name, an ammo slot for a weapon that shoots (listing its `ammo` kinds), and a remove button.
  - **Slots:** helmet, chestplate and boots (`armor.json` by slot), and four accessories (`accessories.json`; a kind already worn is not listed again). Each shows its item's icon and name, and opens `openPicker` on a click. Under them, each piece's defence and each accessory's numbers as fields.
  - **Active effects:** a list, with "Add effect" opening `openPicker` with every `effectChoices` entry and its amount. Each effect in it has its amount field and a remove button. Adding one of a kind already there takes its place (`withEffect`).
  - **Sets:** each listed with its bonus fields, marked as worn when whole.
  - **Totals, before and after:** armour as worn + set + accessories + effect = total; health as base + truesight + set = total; the attack bonus; regen and heal on hit.
- [ ] **Step 2: Build the creature's card (right).** Its picture, name, and health and armour fields, and a "Change" button opening `openPicker` with every creature's picture and name. Changing it keeps everything else picked.
- [ ] **Step 3: Build the breakdown between them, split in half.**
  - **Top half, "Your attacks":** for each of your weapons, its plain and charged attack with its ammo. Each row has its damage field, then + set bonus, − the creature's armour, = the hit; its windup, cooldown and charge fields (and the ammo's poison a second and seconds from `ammo.json`); poison dealt, hits to kill and seconds.
  - **Bottom half, "Its attacks":** every `creatureAttacks` entry. Each row has its damage field, then − your armour (or "through armour"), = the hit, and hits to down you.
  - Every change (`onChange`, `onPicked`) updates the duel and the grid.
- [ ] **Step 4: Check it in headless Chrome.**
  - Click a grid cell: the duel shows that creature, with that weapon among yours and one bottom-half row per creature attack.
  - Add a second weapon, then change the creature with its button: both weapons, the gear and the effects are still there.
  - Add two armour effects: only the later is listed, and the armour total counts it once.
  - Put on every piece of one set through the slots: the card marks the set as worn and its attack total equals that set's `attack` from the data. The grid's cells change by it. Take one piece off and they change back.
  - Add a weapon that shoots: its ammo slot appears and lists its `ammo` kinds.
  - Take a screenshot and look at it.

### Task 7: The export

**Files:**

- Create: `app/balance/src/export-view.ts`
- Modify: `app/balance/src/main.ts`

**Interfaces:**

- Consumes: `Edits`.
- Produces: `exportView(edits: Edits): { element: HTMLElement; update(): void }`

- [ ] **Step 1: Build the export panel,** at the top beside the Grid and Duel switch, opened by an "Export" button that shows how many files have edits. It lists `changedFiles()`, each with its path, a Copy button (`navigator.clipboard.writeText`) and a Download button (a Blob link named after the file). "Reset all" sits beside them. It is empty with "No changes" when nothing is edited.
- [ ] **Step 2: Check it in headless Chrome.**
  - Edit a weapon's damage in the duel: the export lists `data/weapons.json`, and the downloaded text, parsed, differs from the file only at that path.
  - Reset all: the list is empty.

### Task 8: The browser check, the docs, all checks

**Files:**

- Create: `bench/browser/balance.mjs`, which starts the tool's Vite server (`createServer` with `root: app/balance`) and runs the checks of Tasks 4 to 7 with `openChrome` and `check` from `browser.mjs`.
- Modify: root `package.json`: `"browser:balance": "node bench/browser/balance.mjs"`.
- Modify: `docs/adding-content.md`: a short "Tuning numbers: the balance tool" section in plain words, with no data values. It says what the tool shows, that it reads the files when opened, that the export keeps the layout, and how to start it.

- [ ] **Step 1: Write `balance.mjs`** with every check named in Tasks 4 to 7, each an `expect`, plus screenshots `balance-grid.png` and `balance-duel.png`. Also check that `window.balance.picture('no-such-creature')` (main.ts puts `picture` there) gives the placeholder without an error.
- [ ] **Step 2: Run** `npm run browser:balance`. Expected: `balance: all good`. Look at both screenshots.
- [ ] **Step 3: Write the docs section.**
- [ ] **Step 4: Run everything:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`. Expected: all exit 0, with no failures. The build must not include the tool (`app/client/dist` has no balance files).
