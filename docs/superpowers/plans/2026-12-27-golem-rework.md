# Golem Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the golem a new model (an upright sandstone pyramid guardian with the golem core in its chest), replace its stomp with a gravel throw aimed 0.2 s behind the player, and replace its leap with a laser that sweeps clockwise at a speed only players within 4.5 tiles can keep ahead of.

**Architecture:** The fight runs on the server (`app/room/src/creatures/monsters/golem.ts`), and its numbers are parsed from `data/mobs/golem.json` (`mob-attacks.ts`, into `GolemAttacks`). The pages draw it from the act it is doing (`MonsterAct`: kind, angle, ticks, at), so the laser's beam is worked out on each page from its start angle and how far through it is, with nothing more sent. The gravel is hostile shots, as the boulders are.

**Tech Stack:** TypeScript, three.js 0.180, node:test via tsx.

**Spec:** `docs/superpowers/specs/2026-12-27-golem-rework-design.md`

## Global Constraints

- No git: never stage, commit or push (the user's rule).
- LF; comments in plain words, hand-wrapped at 120; Prettier `printWidth` 160.
- Tests never copy a number from `data/*.json`: read it from `GOLEM_ATTACKS`, or set up their own.
- Every new number goes in `data/mobs/golem.json`. `outrun` is in tiles, and the laser's spin is worked out from it and `PLAYER_SPEED`, never stored.
- Clockwise as seen on the screen: world y runs down the screen, so clockwise is the angle (`atan2(dy, dx)`) increasing.
- Weapon and ability windups are committed: nothing interrupts the gravel or the laser once begun (as the golem's other attacks).
- No new sound files: use the existing ids (`monster/raise`, `monster/charge`, `attack/thrust`, `attack/slam`, `hex/burst`).

## Review Focus

- **A player who stands inside the golem's laser windup line,** or right beside the golem, must still be hit when the beam reaches them; the golem's own body is no shelter. Test in Task 1.
- **A player who walks in or out across 4.5 tiles mid-sweep:** whether they are hit depends only on where they are when the beam passes. The tick-by-tick check must not skip over a player between ticks at the hall's far edge. Test in Task 1 (the beam's swept wedge).
- **Two players:** the laser follows its target, but it hurts everyone it passes over, each once per pass. The gravel aims at the target alone and hurts anyone it hits. Test in Task 1.
- **The golem dying mid-laser:** nothing keeps being drawn or hurting after it is gone. Covered by the act being the golem's own (it goes with the golem); check in Task 3's browser run.
- **Old data:** the leap and stomp keys are gone from the data, and the parser refuses them (`onlyFields`), so a stale file fails loudly. Test in Task 1.

---

### Task 1: The data and the fight on the server

**Files:**

- Modify: `data/mobs/golem.json`. Remove `stomp`, `leap` and `afterLeap`; add `gravel` (`windup` 0.6, `behind` 0.2, `count` 7, `arc` 50, `speed` 16, `range` 7, `width` 0.4, `damage` 50, `item` "gravel") and `laser` (`windup` 1, `lead` 25, `outrun` 4.5, `turn` 360, `length` 16, `width` 0.5, `damage` 60).
- Modify: `data/items.json`, adding `{ "key": "gravel", "name": "Gravel", "category": "projectile", "color": "#a88a5c" }` beside the boulder.
- Modify: `app/shared/src/creatures/mob-attacks.ts` (`golemOf`, the field lists and the "golem" comment); `app/shared/src/creatures/monsters.ts` (`GolemAttacks`, `GolemActKind`).
- Modify: `app/room/src/creatures/monsters/golem.ts`.
- Test: `tests/pyramid.test.ts` (rewrite the stomp and leap tests, and the picking test).

**Interfaces:**

- Produces:
  - `GolemAttacks.gravel: { windup; behind (ticks); count; arc (radians); speed (units a tick); range (units); width (units); damage; item: ItemId }`
  - `GolemAttacks.laser: { windup; lead (radians); outrun (units); turn (radians); length (units); width (units); damage }`
  - `GolemActKind` becomes `'gravel' | 'pound' | 'sweep' | 'launch' | 'launched' | 'laser' | 'lasing' | 'rockfall'`.
  - `export function laserSpin(): number`, in shared `monsters.ts`: radians a tick, `PLAYER_SPEED / laser.outrun`.
  - `export function laserAngle(act: { angle: number; ticks: number }, elapsed: number): number`: the beam's angle `elapsed` ticks into a `lasing` act, `act.angle + laserSpin() * elapsed`.
  - The `lasing` act's `ticks` is `ceil(turn / laserSpin())`, and its `angle` is the start angle.

- [ ] **Step 1: Write the failing tests** in `tests/pyramid.test.ts`, from `GOLEM_ATTACKS`:
  - `'close in the golem throws gravel or swings, further off it throws boulders or fires its laser; ...'`: the picking test with its kinds changed.
  - `"the golem's gravel: scooped up for its windup, then flung in a fan aimed where the player was a moment before, not where they are"`:
    - `playerWas` gives a past position the test sets.
    - The shots number `count` and all fire on one tick after `windup`.
    - Their angles' middle points at the past position, and they span `arc`.
    - Each does `damage`.
  - `"the golem's laser: it starts a little counter-clockwise of the player and turns clockwise one full turn; standing still, a player is hit once as it passes"`. Take the start angle against the player's bearing (`lead`), check the angle grows, and look for exactly one hurt from the laser over the act.
  - `"close enough, a player can keep ahead of the laser running round; further than its outrun, at full speed, they cannot"`:
    - One player at `outrun − 1` tile keeps pace by moving round at the beam's angular speed. Assert that `laserSpin() * r <= PLAYER_SPEED`, and that they are never hurt.
    - One player at `outrun + 1.5` tiles runs clockwise at `PLAYER_SPEED`, and is hurt.
  - `"the laser hurts every player it passes, each once; the gravel only where it lands"`: two players.
  - `'the old stomp and leap are gone from the data'`: assert that `GOLEM_ATTACKS` has no `stomp`, `leap` or `afterLeap`, and that the "golem" parse refuses an object that still has `leap`.
- [ ] **Step 2: Run** `npx tsx --test tests/pyramid.test.ts`. Expected: FAIL (no gravel or laser).
- [ ] **Step 3: Implement.**
  - **Parse:** degrees to radians as the launch's `miss` does.
  - **The fight:**
    - `begin`: close is `gravel` or the swing; far is `launch` or `laser`.
    - `gravel` act: on its last tick, aim at `playerWas(target, behind)` and fire `count` hostile shots evenly across `arc` about that aim, then `done`.
    - `laser` act: each windup tick, `angle = bearing to the target − lead`. At its end, it becomes `lasing` (`at` now, `ticks` as above, `angle` the start).
    - Each `lasing` tick hurts every player who is within `length` and whose bearing lies between the beam's angle last tick and this one, or within `width / 2 + PLAYER_HALF_SIZE` of the beam now. Hurt grace keeps it to one hit a pass. At its end, `done`.
  - Update the file's top comment for the gravel and the laser.
- [ ] **Step 4: Run** `npx tsx --test tests/pyramid.test.ts tests/mob-files.test.ts tests/windups.test.ts`. Expected: PASS.

### Task 2: The new model and its poses

**Files:**

- Modify: `app/client/src/render3d/models/monsters.ts`: replace `golem()`, and `golemFist` with it; `GOLEM`'s colours stay, plus the core's.
- Modify: `app/client/src/render3d/creature-poses.ts`: `poseGolem` and its comment, and the pose constants.
- Modify: `app/client/src/render3d/frame.ts`: the golem's strike kinds (`flung` in place of `stamp` and `landed`).

**Interfaces:**

- Consumes: `GolemActKind` from Task 1.
- Produces: a model whose named parts are `body`, `arm-l`, `arm-r`, `fist` (the right fist), `leg-r`, `held-boulder` (kept for the launch), and `core` (the chest's core, brightened in `laser` and `lasing`).

- [ ] **Step 1: Build the model.**
  - Upright, taller than the old one, of carved sandstone blocks with bands.
  - The core in the chest: an orange orb with a dark band and three lit windows, as the golem-core icon.
  - Long arms ending in block fists near the ground; thick legs.
- [ ] **Step 2: Pose it:**
  - `gravel`: crouched, the right arm swept low and back, scooping. `flung`: thrown forward and up.
  - `laser`: leaning back a little, the arms out, the core growing brighter. `lasing`: braced, the core blazing.
  - `pound`, `pounded`, `sweep`, `swept`, `launch`, `launched`, `rockfall` and `smash`: as now, on the new model's parts.
- [ ] **Step 3: Check it** with `npx tsx --test tests/engine.test.ts tests/client.test.ts`. Then take a screenshot of the golem in each pose through the balance tool's renderer (a temporary page under `bench/browser/zz-*`, deleted after), and look at them.

### Task 3: Drawing and sounds on the page

**Files:**

- Modify: `app/client/src/game/creatures/monsters.ts` (`golemHeard`, `views`, `drawActs`).
- Modify: `app/client/src/render3d/world-scene.ts` (`projectileKind`: `gravel` gets its own small-stone look) and `app/client/src/render3d/models/effects.ts` (the gravel's look: a few small lumps of the golem's stone).

**Interfaces:**

- Consumes: `laserAngle`, `laserSpin` and `GOLEM_ATTACKS` from Task 1; the parts from Task 2.

- [ ] **Step 1: The laser.**
  - In `drawActs`: during `laser`, a thin faint strip on the ground from the golem out `length`, along the act's angle (`GroundMark`). During `lasing`, a bright strip along `laserAngle(act, progress × ticks)`, `width` wide.
  - In `views`: a golem `lasing` faces the beam's angle.
- [ ] **Step 2: The gravel.**
  - The `gravel` projectile kind.
  - Sounds: `monster/raise` as it scoops, `attack/thrust` as it throws, `monster/charge` as the laser winds up, `hex/burst` as it fires.
  - Dust where the gravel was thrown from.
  - Remove the stomp's and the leap's dust and sounds.
- [ ] **Step 3: Check it in the game:**
  - `npm run browser:smoke`.
  - A temporary scenario (`bench/browser/zz-golem-scenario.ts`, deleted after) that starts the golem fight with the player standing far off. Screenshot the laser's warning and its beam, and look at them.

### Task 4: Docs and every check

**Files:**

- Modify: `docs/world.md` (the golem paragraph: the new look, the gravel and the laser, how to stay safe from it) and `docs/combat.md` (its golem mentions).

- [ ] **Step 1: Write the docs** in plain words, with no data values.
- [ ] **Step 2: Run everything:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, `npm run browser:smoke`, `npm run browser:balance`. Expected: all exit 0. The balance tool lists the gravel and the laser among the golem's attacks with no change of its own.
