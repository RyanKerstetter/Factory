# Gear Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the armour, ammunition, potion, pet and trash slots out of the inventory panel into a new leftmost
"Gear" panel, with a turnable 3D picture of the character and pet and four placeholder accessory slots.

**Architecture:** The Gear panel is built by `createInventoryPanels` (ui/inventory-view.ts) beside the others, from
the same slot grids. Its picture is a small `THREE.WebGLRenderer` of its own (render3d/gear-preview.ts), made once per
game and drawn on demand from the game's own models. The only check that can see it is a browser check.

**Tech Stack:** TypeScript, three.js, DOM, headless Chrome over CDP (bench/browser).

**Spec:** `docs/superpowers/specs/2026-12-24-gear-panel-design.md`

## Global Constraints

- Panel title "Gear"; the armour slots head, body, feet in a column; four accessory slots in a row below the armour and
  picture, above the bottom row; bottom row ammunition, potion, pet, gap, trash.
- The pet stands slightly in front of the character, to the side; both face the viewer at first; a click-and-drag on
  either turns that one.
- Accessory slots: tip "Accessory (coming later)"; not inventory slots, not drop targets.
- No server, save or wire change. All files LF; Prettier, lint, typecheck, tests clean.

## Review Focus

- A stack dragged from the inventory and let go over the Gear panel's picture must not drop on the ground (the picture
  is inside the panels).
- Number keys over a gear slot (`hovered`) still find the armour, ammo, potion, pet and trash cells.
- The panel rebuilt (a building opened or closed) keeps one renderer, its canvas moved, not a new WebGL context each
  time.
- With no pet in the pet slot, only the character shows, and a drag anywhere turns the character.
- The world's firelight and night must not tint the picture.

---

### Task 1: The Gear panel and its slots

**Files:**

- Create: `bench/browser/gear.mjs`, `bench/browser/gear-scenario.ts`
- Modify: `bench/browser/browser.mjs` (a `drag(from, to)` helper), `package.json` (`browser:gear`),
  `apps/client/src/ui/inventory-view.ts`, `apps/client/src/style.css`

**Interfaces:**

- Produces: `.panels > .panel.gear-panel` (first panel, or second after `.item-spawner`) holding
  `.gear-top` (`.armour-column` grid of 3 + `.gear-picture` holder), `.accessory-row` (4 `.slot.accessory-slot`),
  `.gear-bottom` (ammo, potion, pet, `.gear-gap`, trash boxes). The `.gear-picture` holder is empty in this task.

- [ ] **Step 1: The scenario and check (failing).** `gear-scenario.ts` `after(room, player)`: wolf helmet, leather
      armour, leather boots in the armour slots, an axe in hotbar slot 0 (selected), a `pet-wolf` in the pet slot, a chest
      (id 61_000) at (2, 0); `pinv` pushed. `gear.mjs`: start, press E, then expect: the first panel's title is "Gear"; it
      has 3 armour cells stacked vertically (same x, rising y); 4 `.accessory-slot`; the bottom row has the ammo, potion,
      pet and trash cells in a row (same y) below the accessory row; the inventory panel has no `.slot` with index ≥
      AMMO_SLOT; screenshot `gear.png`. Then Escape, right-click the chest, screenshot `gear-chest.png`, expect the buttons
      in order Store all, Take all, Sort, Top up with Sort's left edge right of Take all's right edge by ≥ 40 px; no page
      errors.
- [ ] **Step 2:** `npm run browser:gear` → FAIL on "the first panel is Gear".
- [ ] **Step 3: Implement.** In `inventory-view.ts` split `inventoryPanel` into `inventoryPanel` (hotbar, grid, title,
      close) and `gearPanel(view)` (the grids it already makes for armour, ammo, potion, pet, trash, now laid out as
      above; four accessory boxes as `div.slot.accessory-slot` with `data-tip`); in `build`, put `gearPanel` first after the
      spawner in all three layouts (machine, building, none). CSS: `.armour-column` a 1-column grid, `.gear-top` flex row,
      `.gear-picture` 176×200 box, `.accessory-row`/`.gear-bottom` flex rows of 3 px gaps.
- [ ] **Step 4:** `npm run browser:gear` → all good; look at both screenshots.

### Task 2: The turnable picture

**Files:**

- Create: `apps/client/src/render3d/gear-preview.ts`
- Modify: `apps/client/src/render3d/player-pose.ts` (export `wearArmor(object, armor)`, `holdItem`),
  `apps/client/src/render3d/item-pictures.ts` (export `pictureLightNow(): THREE.Color`),
  `apps/client/src/ui/inventory-view.ts`, `bench/browser/gear.mjs`

**Interfaces:**

- Produces: `createGearPreview(): GearPreview` with `canvas: HTMLCanvasElement`, `show(look: GearLook): void` (redraws
  only when the look changed, or `force`), `draw(): void`, `dispose(): void`;
  `GearLook = { armor: readonly number[]; held: number; pet?: string }`.

- [ ] **Step 1: Extend the check (failing).** In `gear.mjs`: expect a `canvas` in `.gear-picture`; take a CDP clip
      screenshot of the canvas; drag from the canvas's middle-left third 80 px right (the character); a second clip differs
      from the first; drag on the right third, low (the pet), 80 px right; a third clip differs from the second; close and
      reopen the inventory, open the chest and back: `document.querySelectorAll('.gear-picture canvas').length === 1`;
      screenshot `gear-turned.png`.
- [ ] **Step 2:** `npm run browser:gear` → FAIL on "a picture".
- [ ] **Step 3: Implement** `gear-preview.ts`: scene with a hemisphere light and a directional light (the world's day
      values), a perspective camera (fov 30) in front looking at the pair; the character from `models.caveman()` dressed
      with `wearArmor` and `holdItem` and posed with `poseArms` (a standing `PlayerView`), facing the camera; the pet from
      `models.pet(kind)` at `petDef(kind).size`, at (0.6, 0, 0.45) from the character (viewer's right, nearer), facing the
      camera; each its own `THREE.Group` turned by its angle. Pointer down (left button) on the canvas picks the pet by
      raycast, else the character; pointer move (captured) turns it by dx × 0.012 rad and draws. `draw` sets
      `TILE_LIGHT.tileLightStrength` to 0 and the picture light to white around `renderer.render`, then puts both back.
      In `inventory-view.ts`: one preview made lazily, its canvas appended into each new `.gear-picture`; `show` passes
      the armour slots, the selected hotbar slot's item and the pet slot's pet kind; `dispose` disposes it.
- [ ] **Step 4:** `npm run browser:gear` → all good; look at the screenshots; then all browser checks, `npm test`,
      typecheck, lint, Prettier.

### Task 3: Docs

- [ ] `INFO.md`: the commands table gains `browser:gear`; the inventory text describes the Gear panel.
