import { animalDef, isAnimalInfo, SUB, TICK_MS, type AnimalInfo, type MobInfo } from '@factory/shared'
import { creatureSound } from '../../audio/creature-sounds.ts'
import type { CreatureTracks } from '../../net/creature-tracks.ts'
import type { AnimalView } from '../../render3d/frame.ts'
import { tilesOf, type Game } from '../context.ts'
import type { Effects } from '../combat/effects.ts'
import { ropeEnd } from './ropes.ts'

// How long a hunter's bite lunge is drawn (a wolf, a scarab).
const BITE_MS = 280
// How far past the newest position the server sent an animal on the player's rope is reckoned to be (ticks), for its
// pull (see `tethers`).
const TETHER_AHEAD = 3

// The animals near the player, as the server tells of them (see mobs.ts) and as they are drawn.
export class Animals {
  // When each hunter last bit (a wolf, a scarab), to draw it lunging for BITE_MS.
  private readonly bites = new Map<number, number>()

  constructor(
    private readonly game: Game,
    private readonly effects: Effects,
  ) {}

  // What an animal is now, as the server says whenever it changes.
  heard(info: AnimalInfo): void {
    const { mobTracks, sounds } = this.game
    const now = performance.now()
    const before = mobTracks.info.get(info.id)
    const lost = mobTracks.told(info, now)
    // A bite: seen (its lunge, see `bites`), with nothing drawn for it.
    if (info.struck !== undefined && before !== undefined && before.struck !== info.struck) this.bites.set(info.id, now)
    const spot = mobTracks.spot(info.id)
    if (lost > 0 && spot) this.effects.creatureHurt(spot, lost, creatureSound(info.kind), info.poisoned === true)
    // A scarab curling up is heard; rolling, it is heard, with a red streak along the way it rolls.
    const started = info.act !== undefined && before?.act?.at !== info.act.at
    if (!started || !spot) return
    const from = tilesOf(spot)
    if (info.act?.k === 'curl') sounds.play('animal/curl', from)
    const roll = animalDef(info.kind).hunt?.roll
    if (info.act?.k === 'roll' && roll) {
      sounds.play('animal/roll', from)
      const outer = Math.min(roll.distance, info.act.ticks * roll.speed) / SUB
      this.effects.enemySwish({
        ...from,
        angle: info.act.angle,
        shape: 'band',
        arc: 0,
        inner: 0,
        outer,
        width: roll.width / SUB,
        distance: 0,
        at: now,
        ms: info.act.ticks * TICK_MS,
      })
    }
  }

  // An animal gone from near the player. Killed: the blow's number rises off it, and it falls over (its drops show once
  // it has: see BuildingViews.drops).
  gone(id: number, died: number | undefined, poison = false): void {
    this.bites.delete(id)
    const gone = this.game.mobTracks.gone(id, died, performance.now())
    if (gone && died !== undefined) this.effects.creatureHurt(gone.spot, died, creatureSound(gone.info.kind), poison)
  }

  // The animals in view, as drawn at `tick` (and those just killed, falling over), the one under the mouse `hovered`.
  views(tick: number, now: number): AnimalView[] {
    const { mobTracks, pause, pointer, view: gameView } = this.game
    const views: AnimalView[] = []
    const mouse = pointer.at && !pause.isOpen ? gameView.pick(pointer.at) : undefined
    let hovered: number | undefined
    let hoveredDistance = Number.POSITIVE_INFINITY
    for (const track of mobTracks.at(tick)) {
      const { info } = track
      if (!isAnimalInfo(info) || this.game.inFog(track.x / SUB, track.y / SUB)) continue
      const def = animalDef(info.kind)
      const baby = info.growth < 100
      const view: AnimalView = {
        id: track.id,
        kind: info.kind,
        x: track.x / SUB,
        y: track.y / SUB,
        size: def.size,
        baby,
        facing: info.act ? info.act.angle : mobTracks.facingOf(track.id, Math.PI),
        hovered: false,
        hurt: mobTracks.isHurt(track.id, now),
        angry: info.angry === true,
        male: info.sex === 'm',
        // Hurt (and not yet healed or dead): its health bar.
        ...(info.hp > 0 && info.hp < def.hp ? { health: info.hp / def.hp } : {}),
        ...(info.effects?.includes('poison') ? { poisoned: true } : {}),
      }
      if (info.act) view.act = { k: info.act.k, progress: mobTracks.actProgress(info.id, now) }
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
    for (const dead of mobTracks.falling(now)) {
      if (!isAnimalInfo(dead.info)) continue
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
}

// The animals a player leads on a rope, which the rope pulls them towards (see the local player's `tethers`): where each
// is reckoned to be now (not where it is drawn, a little in the past), going on as it was going, TETHER_AHEAD ticks past
// the newest the server sent, about when the server plays the player's input.
export function tethersOf(mobTracks: CreatureTracks<MobInfo>, playerId: number): Array<{ x: number; y: number }> {
  const pulling: Array<{ x: number; y: number }> = []
  for (const info of mobTracks.info.values()) {
    if (info.leader !== playerId) continue
    const spot = mobTracks.ahead(info.id, TETHER_AHEAD)
    if (spot) pulling.push(spot)
  }
  return pulling
}
