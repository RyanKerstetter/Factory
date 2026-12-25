# Fishing Tweaks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mouse pulling, a 4-tile cast only from near the water, a cast animation, a shorter bending rod, and creak and
splash sounds.

**Architecture:** The server keeps a line's pull (`side` or none) from a new `reel` command and fights with it; the
state message's fishing entries gain the pull; the page turns a held, dragged left button into reel commands and
draws the rod, the cast and the sounds from what it hears.

**Tech Stack:** TypeScript, three.js, Web Audio, node:test, headless Chrome.

**Spec:** `docs/superpowers/specs/2026-12-24-fishing-tweaks-design.md`

## Global Constraints

- The pull is always the rod's `pull` strength; only its angle changes (side × a quarter turn).
- `castDistance` 4; `shoreReach` 2 (tiles); `lineLength` stays 12.
- No compat code; all files LF; Prettier, lint, typecheck, tests clean.

## Review Focus

- A press with a fish on must not also cast (reel the line in).
- The pull stops when the button is let go anywhere (off the canvas too), and when the line ends.
- The local player's rod shows their own pull at once, not a round trip later.
- A refused cast spends no bait.
- The creak never plays when no line is near breaking, and stops when the line ends.

---

### Task 1: Server: shore, reel, pull side

**Files:** `data/fishing.json`, `packages/shared/src/fishing.ts`, `packages/shared/src/commands.ts` (refusal
`castFar`), `packages/shared/src/protocol-schemas.ts` (`{ k: 'reel', side?: number }`, side −1..1; absent: let go),
`packages/shared/src/protocol.ts` (fishing entry `[id, x, y, tension‰, hooked, side‰ | null]`: null not pulling),
`packages/room/src/fishing.ts`, `packages/room/src/commands.ts`, `packages/room/src/game-room.ts`,
`tests/fishing.test.ts`.

**Interfaces:** `pullDirection(side: number, toFish: number): { x; y }` (unit);
`stepFight(fight, fish, rod, from, pull: number | undefined, tick, inWater, roll)`; `FishingLine.pull?: number`
(replaces `keys`); `Fishing.reel(angler, side: number | undefined)`; `FISHING.shoreReach` (units).

- [ ] Tests first: pull direction from side (0 toward, 1 right, −1 left, 0.5 halfway, unit length); a cast with no water
      within 2 tiles refused `castFar` and no bait spent; reel command sets and clears the pull; the movement keys no
      longer pull; a careful player lands the fish with reel commands; the state's fishing entry carries the pull.
- [ ] Implement; tests pass.

### Task 2: Page: holding and dragging to pull

**Files:** `apps/client/src/game/reeling.ts` (new), `apps/client/src/game/controls.ts`, `apps/client/src/game/use.ts`,
`apps/client/src/game/context.ts` (`Session.fishing` gains `side`), `apps/client/src/game/news.ts`, tests.

**Interfaces:** `reelSide(press: {x,y}, now: {x,y}, player: {x,y}, fish: {x,y}): number` (tiles in, −1..1);
`Reeling` with `press(): boolean` (true if it took the press), `move()`, `release()`, `side(): number | undefined`.

- [ ] Test `reelSide` (across only, full at 3 tiles, clamped; right of the player as they face the fish positive).
- [ ] Implement; a left press with a fish on starts pulling instead of casting; pointer moves send `reel` when the
      side moves a step; release (window pointerup) and the line ending stop it.

### Task 3: The rod, the cast and the sideways pull, drawn

**Files:** `apps/client/src/render3d/models/people.ts` (shorter jointed rod), `apps/client/src/render3d/player-pose.ts`
(`fish` pose: bend, side, cast), `apps/client/src/render3d/frame.ts`, `apps/client/src/game/players.ts`,
`apps/client/src/render3d/world-scene.ts` (the bobber's arc).

- [ ] Implement; screenshots of the cast mid-flight, a bent rod and a sideways pull looked at.

### Task 4: Sounds

**Files:** `apps/client/src/audio/sounds.ts` (`fish/creak`, `fish/splash`), `apps/client/src/game/news.ts` (or a page
fishing module), tests.

- [ ] Test `creakEvery(tension): number | undefined` (undefined below 0.7; 0.7 s at 0.7 down to 0.25 s at 1).
- [ ] Implement; splash on a line's first hooked state message.

### Task 5: Checks and docs

- [ ] `bench/browser/fishing.mjs` pulls with the mouse (press, hold, drag, release helpers in browser.mjs); all
      browser checks, tests, typecheck, lint, Prettier; `INFO.md` fishing section.
