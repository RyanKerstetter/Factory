import { airTemperatureAt, daylightAt, dungeonKindAt, frostOf, isInDungeons, SUB, TICK_MS, tileOfUnits, timeOfDay, withPush } from '@factory/shared'
import type { Zoom } from '../camera.ts'
import type { FrameTimer } from '../frame-timer.ts'
import type { HeldKeys } from '../input.ts'
import { REMOTE_DELAY_TICKS } from '../net/remote-players.ts'
import type { AttackView, WorldFrame } from '../render3d/frame.ts'
import { skyLightLevel } from '../render3d/lighting.ts'
import { ritualLights } from '../render3d/ritual-timeline.ts'
import { hallSnowIntensity, snowIntensity } from '../render3d/snowfall.ts'
import type { DebugOverlay } from '../ui/debug-overlay.ts'
import type { FrostView } from '../ui/frost-view.ts'
import type { InventoryPanels } from '../ui/inventory-view.ts'
import type { Snowstorm } from '../ui/snowstorm-view.ts'
import type { Game } from './context.ts'
import type { Controls } from './controls.ts'
import type { DebugInfo } from './debug.ts'
import { LightTracker } from './player/light-tracker.ts'
import { overlayView } from './player/overlay.ts'
import type { PageUi } from './page-ui.ts'
import type { GameParts } from './parts.ts'
import { ropeEnd } from './creatures/ropes.ts'

// How often the page's own elements are brought up to date, and the debug text.
const UI_MS = 100
const DEBUG_MS = 250
// How long a command can go unanswered before the player is told something is wrong.
const STALL_WARN_MS = 6_000

// What a frame works with besides the game and its parts: what each part of a frame takes (for the debug view), the
// debug view, the player's input (the keys held, the mouse, the zoom), the frost and snow over the view, the panels, the
// page's elements and the debug text; the server's tick now, as near as the page can tell (see startGame); and whether
// the game has ended (no frame then does anything).
export type FramePage = {
  readonly timer: FrameTimer
  readonly debug: DebugInfo
  readonly controls: Controls
  readonly keys: HeldKeys
  readonly zoom: Zoom
  readonly frost: FrostView
  readonly snow: Snowstorm
  readonly panels: InventoryPanels
  readonly pageUi: PageUi
  readonly debugOverlay: DebugOverlay
  readonly serverTickNow: (now: number) => number
  readonly disposed: () => boolean
}

// Each frame (the function given back, for the view to call): the player's own movement, a tick at a time; the page's
// copy of the world moved on as far as it can be; what every part of the game would draw, gathered and handed to the 3D
// view; and the page's elements brought up to date. It sets the tick the others are drawn at (`remoteTick`: see Game).
export function frameLoop(game: Game, parts: GameParts, page: FramePage): () => void {
  const { connection, hud, local, mirror, open, pause, pointer, prediction, raftTracks, remotes, session, sounds, view } = game
  const { animals, attacks, bugs, buildingViews, crafting, effects, footsteps, monsters, pets, playerViews, shots, traps, travel, use } = parts
  const { timer, debug, controls, keys, zoom, frost, snow, panels, pageUi, debugOverlay, serverTickNow } = page

  let lastFrameAt = performance.now()
  let localClock = 0
  let lastUiAt = 0
  let openShown = open.now
  let lastDebugAt = 0
  // When the player was last told the game is not answering.
  let stallWarnedAt = Number.NEGATIVE_INFINITY
  // The light of fires and torches round the player (see light-tracker.ts).
  const lights = new LightTracker()

  // The time of day now, by the room's clock at the server's tick, and how much daylight there is (see daylight.ts);
  // with day and night off, no time, and all the light. Underground, in the dungeons, there is no day or night: always
  // the light it had before there was any.
  const daylightNow = (now: number): { daylight: number; time?: number } => {
    if (!session.room.dayNight || isInDungeons(tileOfUnits(local.position.x), tileOfUnits(local.position.y))) return { daylight: 1 }
    const time = timeOfDay(session.room.clock, serverTickNow(now))
    return { daylight: daylightAt(time), time }
  }

  // The attacks being made and what they leave (see AttackView), each part in the order it is drawn: this player's
  // swishes at x, y (tiles), the others' as drawn at `tick`.
  const attackView = (now: number, x: number, y: number, tick: number): AttackView => {
    const drawn: AttackView = { marks: [], beams: [], swishes: [], shots: [], sparks: [], numbers: [], puffs: [] }
    attacks.drawSwishes(drawn.swishes, now, x, y, tick)
    effects.drawHits(drawn, now)
    if (debug.on) drawn.marks.push(...debug.hitboxes(x, y, tick))
    monsters.drawActs(drawn, now)
    shots.draw(drawn, now, tick)
    effects.drawBursts(drawn.puffs, now)
    return drawn
  }

  return () => {
    if (page.disposed()) return
    const now = performance.now()
    const elapsed = Math.min(250, now - lastFrameAt)
    lastFrameAt = now
    const clock = connection.clock
    // The view drew the last frame after this was last called.
    timer.add('render', view.stats().renderMs)
    timer.start(now)

    // The player's own movement, a tick at a time, sent as it is played. While the game is paused, an attack is made,
    // or the player travels by waystone or pours metal, they stand still; a step an attack takes (a lunge, a dash) moves
    // them instead of the keys; and attacking slows them (see Attacks.keyFlags).
    if (session.placed && clock.ready) {
      localClock = Math.min(localClock + elapsed, TICK_MS * 6)
      while (localClock >= TICK_MS) {
        localClock -= TICK_MS
        const at = performance.now()
        const push = attacks.nextPush()
        const still = pause.isOpen || attacks.holdsStill(at) || travel.holds(at) || playerViews.sleeping(mirror.playerId, at)
        connection.sendInputs(local.step(push ? withPush(0, push.angle, push.speed) : still ? 0 : keys.movement() | attacks.keyFlags(at)))
        footsteps.step()
      }
    }

    timer.lap('input')

    // The world, as soon as it can be: every tick the server's log is complete for is simulated now, so what the player
    // did shows a round trip after they did it, and no later. (A long way behind, after a stall, it catches up a slice
    // at a time, so a frame is never held up for long.)
    let alpha = 1
    if (mirror.started && clock.ready) {
      const behind = mirror.through - mirror.simTick
      const deadline = now + 8
      let steps = 0
      while (mirror.canStep()) {
        mirror.step()
        steps++
        if (behind > 10 && (steps & 15) === 0 && performance.now() > deadline) break
      }
      alpha = Math.min(1, Math.max(0, clock.arrivalTick(now) - mirror.simTick))
    }
    timer.lap('world')

    // The animals, drawn a little in the past like the other players, and the one under the mouse.
    const remoteTick = clock.ready ? clock.arrivalTick(now) - REMOTE_DELAY_TICKS : 0
    game.remoteTick = remoteTick
    const animalList = animals.views(remoteTick, now)
    pointer.animal = animalList.find((animal) => animal.hovered)?.id

    // Holding the left button charges the weapon's charged attack, or attacks again as the cooldown allows.
    attacks.update(now, controls.leftDown && !pause.isOpen)

    // The camera follows the player, drawn between its last two ticks (aboard a raft, on it as it is drawn now), and
    // eased onto where the server last put it right (see `LocalPlayer.smoothing`).
    local.follow()
    const t = localClock / TICK_MS
    const smoothing = local.smoothing(now)
    const playerX = local.previous.x + (local.position.x - local.previous.x) * t + smoothing.x
    const playerY = local.previous.y + (local.position.y - local.previous.y) * t + smoothing.y
    // Sounds are heard from where the player is; the other players' footsteps from where they walk.
    sounds.listen(playerX / SUB, playerY / SUB)
    footsteps.othersAt(remoteTick)
    // (Thrown about while the screen shakes: see Effects.quake.)
    const quake = effects.quakeOffset(now)
    view.look({ x: playerX / SUB + quake.x, y: playerY / SUB + quake.y }, zoom.ease(performance.now()))

    const rituals = buildingViews.rituals(alpha)
    const buildings = buildingViews.buildings(remoteTick, rituals)
    const removing = prediction.removals()
    // The cold: frost creeping over the view as the body cools, and the white haze of the snow in cold air, as heavy as
    // the snow (see snowIntensity): none in the dungeons, but for the frost lich's rooms as it is fought, colder and
    // colder. The snow itself falls in the world (see render3d/snowfall.ts).
    if (mirror.terrain) {
      const position = { x: Math.round(playerX), y: Math.round(playerY) }
      const inside = dungeonKindAt(tileOfUnits(position.x), tileOfUnits(position.y))
      frost.update(frostOf(session.bodyTenths / 10), elapsed)
      snow.update(
        session.hallAir !== undefined
          ? hallSnowIntensity(session.hallAir)
          : inside
            ? 0
            : snowIntensity(airTemperatureAt(mirror.terrain, position.x / SUB, position.y / SUB)),
        elapsed,
        skyLightLevel(),
      )
    }
    const players = playerViews.views(playerX, playerY, remoteTick, now)
    // The pets; and each player petting theirs, so posed.
    const petList = pets.views(remoteTick, now)
    pets.poseOwners(players, petList)
    const worldFrame: WorldFrame = {
      terrain: mirror.terrain,
      fogLifted: session.truesight,
      buildings,
      removingIds: removing,
      shaking: effects.shaking(now),
      now,
      alpha,
      players,
      drops: buildingViews.drops(alpha, now),
      animals: animalList,
      monsters: monsters.views(remoteTick, now),
      pets: petList,
      bugs: bugs.views(remoteTick),
      dug: bugs.dugTilesView,
      traps: traps.views(now),
      rafts: raftTracks.posesAt(remoteTick).map(({ id, pose }) => {
        const on = raftTracks.ropes.get(id)
        const rope = on ? ropeEnd(game, on.leader, on.post, remoteTick) : undefined
        return { id, x: pose.x / SUB, y: pose.y / SUB, angle: pose.angle, ...(rope ? { rope } : {}) }
      }),
      attacks: attackView(now, playerX / SUB, playerY / SUB, remoteTick),
      overlay: overlayView(game, attacks, use, buildings),
      rituals,
      warps: travel.views(now, playerX / SUB, playerY / SUB, remoteTick),
      warpFlashes: travel.flashViews(now),
      ...daylightNow(now),
      ...(session.hallAir !== undefined ? { hallAir: session.hallAir } : {}),
      // The light round the player, with the players where they are (who open the doors they come to) and what each
      // holds (a torch).
      light: lights.update(mirror.world, playerX, playerY, [local.position, ...remotes.positionsAt(remoteTick)], players, ritualLights(rituals, now)),
      ...(debug.on ? { debug: debug.view() } : {}),
    }
    timer.lap('scene')
    view.draw(worldFrame)
    timer.lap('draw')

    if (open.building !== undefined) panels.setProgress(buildingViews.workProgress(alpha))
    else if (open.inventory && crafting.isMaking) panels.setHandProgress(crafting.handFraction())

    // (What has just been opened or closed is shown at once.)
    if (now - lastUiAt >= UI_MS || open.now !== openShown) {
      lastUiAt = now
      openShown = open.now
      prediction.expire(now)
      // Commands waiting a long time for their answer: the server is not hearing them (or not answering), so say so
      // rather than leaving the player wondering why nothing they do takes effect.
      const oldest = prediction.oldestSentAt()
      if (oldest !== undefined && now - oldest > STALL_WARN_MS && now - stallWarnedAt > STALL_WARN_MS * 3) {
        stallWarnedAt = now
        hud.toast('The game has not answered for a while: what you do may not be taking effect. Leaving and joining again will fix it.', 'error')
      }
      pageUi.update()
    }
    if (now - lastDebugAt >= DEBUG_MS) {
      lastDebugAt = now
      debugOverlay.update(debug.on ? debug.lines(now) : undefined)
    }
    timer.lap('ui')
    timer.end()
  }
}
