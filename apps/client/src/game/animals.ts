import { animalDef, SUB, TICK_MS, type AnimalInfo } from '../../../../packages/shared/src/index.ts'
import { animalSound } from '../audio/sounds.ts'
import type { AnimalView } from '../render3d/frame.ts'
import { tilesOf, type Game } from './context.ts'
import type { Effects } from './effects.ts'
import { ropeEnd } from './ropes.ts'

// How long a hunter's bite lunge is drawn (a wolf, a scarab).
const BITE_MS = 280
// How far past the newest position the server sent an animal on the player's rope is reckoned to be (ticks), for its
// pull (see `tethers`).
const TETHER_AHEAD = 3

// The animals near the player, as the server tells of them (see `onAnimal` in factory-mirror.ts) and as they are drawn.
export class Animals {
  // When the page heard of what each animal is doing (a scarab curling up or rolling), to tell how far through it is.
  private readonly actHeard = new Map<number, { at: number; heardAt: number }>()
  // When each hunter last bit (a wolf, a scarab), to draw it lunging for BITE_MS.
  private readonly bites = new Map<number, number>()

  constructor(
    private readonly game: Game,
    private readonly effects: Effects,
  ) {}

  // What an animal is now, as the server says whenever it changes.
  heard(info: AnimalInfo): void {
    const { animalTracks, sounds } = this.game
    const now = performance.now()
    const before = animalTracks.info.get(info.id)
    const lost = animalTracks.told(info, now)
    if (info.act && this.actHeard.get(info.id)?.at !== info.act.at) this.actHeard.set(info.id, { at: info.act.at, heardAt: now })
    // A bite: seen (its lunge, see `bites`), with nothing drawn for it.
    if (info.bit !== undefined && before !== undefined && before.bit !== info.bit) this.bites.set(info.id, now)
    const spot = animalTracks.spot(info.id)
    if (lost > 0 && spot) this.effects.creatureHurt(spot, lost, animalSound(info.kind), info.pz === true)
    // A scarab curling up is heard; rolling, it is heard, with a red streak along the way it rolls.
    const started = info.act !== undefined && before?.act?.at !== info.act.at
    if (!started || !spot) return
    const from = tilesOf(spot)
    if (info.act?.k === 'curl') sounds.play('animal/curl', from)
    const roll = animalDef(info.kind).hunt?.roll
    if (info.act?.k === 'roll' && roll) {
      sounds.play('animal/roll', from)
      const outer = Math.min(roll.distance, info.act.ticks * roll.speed) / SUB
      this.effects.enemySwish({ ...from, angle: info.act.angle, shape: 'band', arc: 0, inner: 0, outer, width: roll.width / SUB, distance: 0, at: now, ms: info.act.ticks * TICK_MS })
    }
  }

  // An animal gone from near the player. Killed: the blow's number rises off it, and it falls over (its drops show once
  // it has: see BuildingViews.drops).
  gone(id: number, died: number | undefined, poison = false): void {
    this.actHeard.delete(id)
    const gone = this.game.animalTracks.gone(id, died, performance.now())
    if (gone && died !== undefined) this.effects.creatureHurt(gone.spot, died, animalSound(gone.info.kind), poison)
  }

  // The animals in view, as drawn at `tick` (and those just killed, falling over), the one under the mouse `hovered`.
  views(tick: number, now: number): AnimalView[] {
    const { animalTracks, pause, pointer, view: gameView } = this.game
    const views: AnimalView[] = []
    const mouse = pointer.at && !pause.isOpen ? gameView.pick(pointer.at) : undefined
    let hovered: number | undefined
    let hoveredDistance = Number.POSITIVE_INFINITY
    for (const track of animalTracks.at(tick)) {
      if (this.game.inFog(track.x / SUB, track.y / SUB)) continue
      const { info } = track
      const def = animalDef(info.kind)
      const baby = info.growth < 100
      const view: AnimalView = {
        id: track.id,
        kind: info.kind,
        x: track.x / SUB,
        y: track.y / SUB,
        size: def.size,
        baby,
        facing: info.act ? info.act.angle : animalTracks.facingOf(track.id, Math.PI),
        hovered: false,
        hurt: animalTracks.isHurt(track.id, now),
        angry: info.angry === true,
        male: info.sex === 'm',
        // Hurt (and not yet healed or dead): its health bar.
        ...(info.hp > 0 && info.hp < def.hp ? { health: info.hp / def.hp } : {}),
        ...(info.fx?.includes('poison') ? { poisoned: true } : {}),
      }
      if (info.act) {
        const heard = this.actHeard.get(info.id)
        view.act = { k: info.act.k, progress: heard ? Math.min(1, (now - heard.heardAt) / Math.max(1, info.act.ticks * TICK_MS)) : 0 }
      }
      const bitAt = this.bites.get(track.id)
      if (bitAt !== undefined) {
        if (now - bitAt < BITE_MS) view.bite = (now - bitAt) / BITE_MS
        else this.bites.delete(track.id)
      }
      const leader = ropeEnd(this.game, info.leader, info.post ?? 0, tick)
      if (leader) view.leader = leader
      if (mouse) {
        const distance = Math.hypot(mouse.x - view.x, mouse.y - view.y)
        if (distance <= Math.max(0.45, def.size * (baby ? 0.35 : 0.55)) && distance < hoveredDistance) {
          hovered = track.id
          hoveredDistance = distance
        }
      }
      views.push(view)
    }
    for (const view of views) view.hovered = view.id === hovered
    for (const dead of animalTracks.falling(now)) {
      views.push({
        id: -dead.info.id,
        kind: dead.info.kind,
        x: dead.x,
        y: dead.y,
        size: animalDef(dead.info.kind).size,
        baby: dead.info.growth < 100,
        facing: dead.facing,
        hovered: false,
        hurt: true,
        angry: false,
        male: dead.info.sex === 'm',
        dying: dead.fall,
      })
    }
    return views
  }

  // The animals this player leads, which the rope pulls the player towards: where each is reckoned to be now (not
  // where it is drawn, a little in the past), going on as it was going, TETHER_AHEAD ticks past the newest the server
  // sent, about when the server plays the player's input.
  tethers(): Array<{ x: number; y: number }> {
    const { animalTracks, mirror } = this.game
    const pulling: Array<{ x: number; y: number }> = []
    for (const info of animalTracks.info.values()) {
      if (info.leader !== mirror.playerId) continue
      const spot = animalTracks.ahead(info.id, TETHER_AHEAD)
      if (spot) pulling.push(spot)
    }
    return pulling
  }
}
