# Cheat Panel Teleport Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename the item spawning panel to the cheat panel, and add a dropdown and a Teleport button to it that take the player in front of either dungeon's entrance, or into a copy of it just before its boss.

**Architecture:** A new command, `teleport` (`to`: one of four places), checked like `give` (the host's item spawning setting) and carried out by the room. The room asks the dungeons for the spot: an entrance's is `dungeonExit`; a hall's comes from entering a copy as walking in does (`Dungeons.enter`), then the waiting room's tile. The page sends it from the panel.

**Tech Stack:** TypeScript, node:test via tsx.

**Spec:** `docs/superpowers/specs/2026-12-27-cheat-teleport-design.md`

## Global Constraints

- No git: never stage, commit or push (the user's rule).
- LF; comments in plain words, hand-wrapped at 120; Prettier `printWidth` 160.
- The host's setting keeps its name ("Item spawning"); only the panel is renamed.
- Tests read places from the layouts (`dungeonLayoutOf`, `dungeonExit`), never copying numbers.

## Review Focus

- **Teleporting while already inside a copy**, to the other dungeon or to its own entrance: the copy left empties as when walking out, and the one entered is the occupied one if any. Test in Task 1.
- **Two players:** the second one teleporting to a hall joins the first one's copy. Test in Task 1.
- **Item spawning off:** refused, and the player is not moved. Test in Task 1.
- **The spot is floor and short of the line:** no fight starts. Test in Task 1.
- **The panel rebuilt** (its view changing shape): the dropdown keeps its pick. Check in Task 2's browser run.

---

### Task 1: The teleport on the server

**Files:**

- Modify: `app/shared/src/net/protocol-schemas.ts` (the `teleport` command: `{ k: 'teleport', to: z.enum(['crypt', 'lich', 'pyramid', 'golem']) }`), `app/shared/src/core/refusals.ts` (`noPlace`: "This world has no such place."), and the command type wherever `give` is listed.
- Modify: `app/room/src/world/dungeons.ts`, adding `doorstep(context, kind): PlayerPosition | undefined`, the waiting room spot of a copy entered as walking in does.
- Modify: `app/room/src/commands/command-context.ts` (`teleport?: (to: TeleportPlace) => Refusal | undefined`), `commands.ts` (`case 'teleport'`), and `app/room/src/game-room/room-contexts.ts` (the hook: the spot, then `room.moveTo`).
- Test: `tests/dungeon.test.ts` (or a new `tests/cheats.test.ts`).

**Interfaces:**

- Produces: `export type TeleportPlace = 'crypt' | 'lich' | 'pyramid' | 'golem'` (shared), and the `teleport` command.

- [ ] **Step 1: Write the failing tests:**
  - `'with item spawning on, the cheat teleport takes a player in front of each dungeon's entrance, or into a copy of it one row short of its boss's line, with no fight started'`. Check the position against `dungeonExit`, and against `dungeonTile(slot, { x: door.x, y: line + 1 })`; that the tile is floor; and that `fighting(slot)` is false after a few ticks.
  - `'a second player teleporting to a hall joins the first one's copy; one teleporting out leaves it'`.
  - `'with item spawning off, the teleport is refused and nobody moves'`.
- [ ] **Step 2: Run** `npx tsx --test tests/cheats.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Run** it again, plus `tests/dungeon.test.ts` and `tests/pyramid.test.ts`. Expected: PASS.

### Task 2: The cheat panel

**Files:**

- Rename: `app/client/src/ui/item-spawner.ts` to `cheat-panel.ts` (`createCheatPanel`), its title to "Cheat panel", and its CSS classes to `cheat-panel*`.
- Modify: `app/client/src/ui/inventory-view.ts` (`handlers.teleport`), `app/client/src/game/panel-actions.ts` (it sends `{ k: 'teleport', to }`), and `app/client/src/style.css`.
- Modify: `docs/playing.md`, or wherever item spawning is described, for the cheat panel and its teleport.

- [ ] **Step 1: Build the row:** a `select` with the four places, its pick kept in a module variable across rebuilds, and a Teleport button. Keys typed in it are kept from the game, as the search box's are.
- [ ] **Step 2: Check it in headless Chrome** with a temporary scenario that turns item spawning on (deleted after). Open the inventory, pick "Golem's hall" and press Teleport; the player ends up in the pyramid's waiting room. Take a screenshot of the panel and look at it.
- [ ] **Step 3: Run everything:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npm run browser:smoke`. Expected: all exit 0.
