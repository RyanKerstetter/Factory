import {
  animalDef,
  BUILDINGS,
  DIR_X,
  DIR_Y,
  getCrop,
  growthNeeded,
  hasInventory,
  isBeltLike,
  monsterDef,
  opposite,
  PLAYER_HALF_SIZE,
  rotateCCW,
  rotateCW,
  SUB,
  TPS,
  WATER_FALL_EVERY,
  type Link,
} from '../../../../packages/shared/src/index.ts'
import type { FrameTimer } from '../frame-timer.ts'
import { hitboxMarks } from '../ground-marks.ts'
import type { DebugView, GroundMark } from '../render3d/frame.ts'
import { tilesOf, type Game } from './context.ts'

// How far round the player the debug view shows what is solid (tiles), and the colours of the bodies' hitboxes.
const HITBOX_REACH = 12
const HITBOX_PLAYER = 0xffd25a
const HITBOX_ANIMAL = 0x5ab0ff
const HITBOX_MONSTER = 0xff5a5a

// The debug view (F3): over the world, the chunks simulated, those out of step with the server, the links between
// belts, and the bodies' hitboxes; at the top left, the numbers behind the netcode and the frame, and what is under the
// mouse.
export class DebugInfo {
  // Whether it is on.
  on = false

  constructor(
    private readonly game: Game,
    private readonly timer: FrameTimer,
    private readonly zoom: () => number,
  ) {}

  view(): DebugView {
    const { mirror } = this.game
    const bounds = this.game.view.visible()
    const inView = (tile: { x: number; y: number }): boolean => tile.x >= bounds.left && tile.x <= bounds.right && tile.y >= bounds.top && tile.y <= bounds.bottom
    const links: Array<DebugView['links'][number]> = []
    for (const id of mirror.world.linkIds) {
      const link = mirror.world.link(id)!
      const ends = this.linkEnds(link)
      if (ends && (inView(ends.from) || inView(ends.to))) links.push({ ...ends, remote: ends.remote, blocked: link.blocked })
    }
    return { chunks: mirror.world.chunkIds, desynced: [...mirror.desynced], links }
  }

  // The lines at the top left.
  lines(now: number): string[] {
    const { animalTracks, connection, local, mirror, monsterTracks, prediction, view } = this.game
    const clock = connection.clock
    let remoteLinks = 0
    for (const id of mirror.world.linkIds) {
      const link = mirror.world.link(id)!
      if (!mirror.world.entity(link.from) || !mirror.world.entity(link.to)) remoteLinks++
    }
    const serverTick = clock.ready ? Math.floor(clock.serverTick(now)) : 0
    const lag = connection.lag
    return [
      `server tick   ~${serverTick}`,
      `world tick    ${mirror.simTick}  (${serverTick - mirror.simTick} behind, log to ${mirror.through})`,
      `rtt           ${Math.round(clock.rttMs)} ms`,
      `chunks        ${mirror.world.chunkIds.length} simulated`,
      `links         ${mirror.world.linkIds.length} (${remoteLinks} take the server's word)`,
      `desyncs       ${mirror.desyncs}${mirror.desynced.size ? ` (${mirror.desynced.size} waiting)` : ''}`,
      `commands      ${prediction.size} waiting`,
      `position      ${(local.position.x / SUB).toFixed(1)}, ${(local.position.y / SUB).toFixed(1)}`,
      `view          ${view.describe()}, zoom ${this.zoom().toFixed(2)}×`,
      `drawn         ${view.stats().calls} draw calls, ${Math.round(view.stats().triangles / 1000)}k triangles`,
      ...this.timer.lines(),
      ...(lag.latencyMs || lag.jitterMs || lag.loss ? [`lag sim       ${lag.latencyMs} ms +${lag.jitterMs} jitter, ${Math.round(lag.loss * 100)}% loss`] : []),
      ...(import.meta.env.DEV ? ['F9            break a chunk here, to test desync repair'] : []),
      `animals       ${animalTracks.info.size} near, monsters ${monsterTracks.info.size}`,
      ...this.animalLines(),
      ...this.plotLines(),
    ]
  }

  // Each body's round space, which no other body can stand in (players yellow, animals blue, monsters red: see the
  // server's bodies.ts), and round the player (at x, y, in tiles) the solid parts of what stands on the ground, as the
  // player walks into them (magenta: a tree's trunk, a fence's rails, a whole rock). The other players as drawn at
  // `tick`. In tiles.
  hitboxes(x: number, y: number, tick: number): GroundMark[] {
    const { animalTracks, local, monsterTracks, remotes } = this.game
    const bodies = [{ x, y, half: PLAYER_HALF_SIZE, color: HITBOX_PLAYER }]
    for (const remote of remotes.positionsAt(tick)) bodies.push({ ...tilesOf(remote), half: PLAYER_HALF_SIZE, color: HITBOX_PLAYER })
    for (const { info, ...spot } of animalTracks.drawn()) bodies.push({ ...tilesOf(spot), half: animalDef(info.kind).halfSize, color: HITBOX_ANIMAL })
    for (const { info, ...spot } of monsterTracks.drawn()) bodies.push({ ...tilesOf(spot), half: monsterDef(info.kind).halfSize, color: HITBOX_MONSTER })
    return hitboxMarks(bodies, local.solid, { x, y }, HITBOX_REACH)
  }

  // In a development build, F9 changes this page's copy of a chunk behind the log's back, to see a desync found and
  // put right (the chunk's next hash does not match, the server sends it again, and the console shows the difference).
  corrupt(): void {
    const { hud, mirror } = this.game
    for (const chunkId of mirror.world.chunkIds) {
      const entity = mirror.world.chunk(chunkId)!.entities.find((candidate) => candidate.kind !== 'sapling')
      if (!entity) continue
      if (hasInventory(entity)) entity.inv.slots[entity.inv.slots.length - 1] = { item: 1, count: 7 }
      else if (isBeltLike(entity)) entity.lane.push({ item: 1, pos: 8, prev: 8 })
      else if (entity.kind === 'tree' || entity.kind === 'bush') entity.hp = entity.hp > 1 ? entity.hp - 1 : 2
      hud.toast(`Changed ${BUILDINGS[entity.kind].name.toLowerCase()} ${entity.id} on this page only: watch the desync be put right.`)
      return
    }
    hud.toast('There is nothing near here to change.')
  }

  // Where a link's two ends are. Where this page has only one end, the other is worked out from which way it faces.
  private linkEnds(link: Link): { from: { x: number; y: number }; to: { x: number; y: number }; remote: boolean } | undefined {
    const world = this.game.mirror.world
    const from = world.entity(link.from)
    const to = world.entity(link.to)
    if (from && to) return { from, to, remote: false }
    if (from && isBeltLike(from)) return { from, to: { x: from.x + DIR_X[from.dir], y: from.y + DIR_Y[from.dir] }, remote: true }
    if (to && isBeltLike(to)) {
      const side = link.entry === 'back' ? opposite(to.dir) : link.entry === 'left' ? rotateCCW(to.dir) : rotateCW(to.dir)
      return { from: { x: to.x + DIR_X[side], y: to.y + DIR_Y[side] }, to, remote: true }
    }
    return undefined
  }

  // The farmland under the mouse: its crop, and how watered it is.
  private plotLines(): string[] {
    const hover = this.game.pointer.tile()
    const plot = hover ? this.game.mirror.world.entityAt(hover.x, hover.y) : undefined
    if (plot?.kind !== 'plot') return []
    const crop = getCrop(plot.crop)
    const grown = crop ? `${crop.name} ${Math.floor((plot.growth * 100) / growthNeeded(crop.growTicks))}% grown` : 'nothing planted'
    return ['', `Farmland   ${grown}`, plot.water > 0 ? `watered (${Math.ceil((plot.water * WATER_FALL_EVERY) / TPS)} s left)` : 'dry']
  }

  // The animal under the mouse, and its genetics.
  private animalLines(): string[] {
    const { animalTracks, pointer, session } = this.game
    const info = pointer.animal !== undefined ? animalTracks.info.get(pointer.animal) : undefined
    if (!info) return []
    const def = animalDef(info.kind)
    const leader = info.leader ? (session.roster.get(info.leader) ?? `player ${info.leader}`) : 'nobody'
    return [
      '',
      `${def.name} #${info.id}   ${info.sex === 'f' ? 'female' : 'male'}, ${info.growth < 100 ? `baby (${info.growth}% grown)` : 'adult'}`,
      `doing         ${info.doing}`,
      `hp ${info.hp}/${def.hp}   hunger ${info.hunger}% (hungry at ${Math.round((def.life.hungryAt * 100) / 1000)}%)   ${info.fed ? 'well fed' : 'not well fed'}   led by ${leader}`,
      ...(def.milk !== undefined ? [`milk          ${info.milk} ready`] : []),
      ...def.stats.map((stat, i) => `${stat.label.padEnd(18)}${info.stats[i]}   (wild ${stat.base} ± ${stat.spread})`),
    ]
  }
}
