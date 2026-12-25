import {
  addItems,
  fencePost,
  itemId,
  LEAD_BREAK,
  moveBox,
  PLAYER_HALF_SIZE,
  PLAYER_MASS,
  removeItems,
  ROPE_HELD,
  ropeForce,
  ropeMove,
  ropeStep,
  takeFromSlot,
  TIE_REACH,
  type PlayerPosition,
} from '@factory/shared'
import { onRope, type Animal } from '../mob.ts'
import type { CommandContext, CommandOutcome } from '../../commands/command-context.ts'
import { giveDrops } from '../../combat/drops.ts'
import type { AnimalContext, Herd } from './animal-context.ts'

// Animals on ropes: led by a player, or tied to a fence (see `onRope`), and the ropes pulling them, and their players.
export class AnimalRopes {
  constructor(private readonly herd: Herd) {}

  // A rope stretched past LEAD_BREAK snaps, and the rope falls to the ground; so does one tied to a fence that is gone.
  // Each rope is a spring (see LEAD_LENGTH in constants.ts): it pulls the animal towards whoever leads it, and them
  // towards it just as hard, each sped up by that over its own weight (`ropeForce`, `ropeStep`), so a deer that runs
  // off drags its player along, and a cow follows. A fence does not give: what is tied to it is pulled in, and held
  // within ROPE_HELD of it once it has been drawn in that far.
  pull(context: AnimalContext): void {
    // How hard the ropes pull each player, by ID.
    const onPlayers = new Map<number, { x: number; y: number }>()
    for (const animal of this.herd.list()) {
      let anchor: PlayerPosition
      let player: AnimalContext['players'][number] | undefined
      if (animal.life.post !== 0) {
        const fence = context.world.entity(animal.life.post)
        if (!fence || fence.kind !== 'fence') {
          animal.life.post = 0
          animal.life.rope = undefined
          context.drop(animal, animal.id, itemId('rope'), 1)
          continue
        }
        anchor = fencePost(fence)
      } else if (animal.life.leader !== 0) {
        player = context.players.find((candidate) => candidate.id === animal.life.leader)
        if (!player || Math.hypot(player.position.x - animal.x, player.position.y - animal.y) > LEAD_BREAK) {
          animal.life.leader = 0
          animal.life.rope = undefined
          context.drop(animal, animal.id, itemId('rope'), 1)
          continue
        }
        anchor = player.position
      } else {
        animal.life.rope = undefined
        continue
      }
      const of = `${animal.life.leader}:${animal.life.post}`
      if (animal.life.rope?.of !== of) animal.life.rope = { of, vx: 0, vy: 0, reach: Math.hypot(anchor.x - animal.x, anchor.y - animal.y) }
      const rope = animal.life.rope
      const blocked = this.herd.blockedFor(animal, context)
      const force = ropeForce(animal, anchor)
      const speed = ropeStep({ x: rope.vx, y: rope.vy }, force, animal.def.mass)
      const moved = ropeMove(animal, speed, (dx, dy) => moveBox(animal, dx, dy, animal.def.halfSize, blocked))
      animal.x = moved.position.x
      animal.y = moved.position.y
      rope.vx = moved.speed.x
      rope.vy = moved.speed.y
      if (player) {
        const on = onPlayers.get(player.id) ?? { x: 0, y: 0 }
        onPlayers.set(player.id, { x: on.x - force.x, y: on.y - force.y })
        continue
      }
      // A fence holds it within ROPE_HELD (or as far as it was when tied, until it has been drawn in that far).
      const distance = Math.hypot(anchor.x - animal.x, anchor.y - animal.y)
      rope.reach = Math.max(ROPE_HELD, Math.min(rope.reach, distance))
      if (distance > rope.reach) {
        const stretch = distance - rope.reach
        const held = moveBox(
          animal,
          Math.round(((anchor.x - animal.x) / distance) * stretch),
          Math.round(((anchor.y - animal.y) / distance) * stretch),
          animal.def.halfSize,
          blocked,
        )
        animal.x = held.x
        animal.y = held.y
      }
    }
    // Each player pulled by the ropes they hold (and still moving on from a pull: `rope`). Aboard a raft, they keep to
    // its deck.
    for (const player of context.players) {
      const force = onPlayers.get(player.id)
      if (!force && !player.rope) continue
      if (player.aboard) {
        player.rope = undefined
        continue
      }
      const speed = ropeStep(player.rope ?? { x: 0, y: 0 }, force ?? { x: 0, y: 0 }, PLAYER_MASS)
      const moved = ropeMove(player.position, speed, (dx, dy) => moveBox(player.position, dx, dy, PLAYER_HALF_SIZE, context.solidForPlayers))
      player.position = moved.position
      player.rope = moved.speed.x === 0 && moved.speed.y === 0 ? undefined : moved.speed
    }
  }

  // A rope used on an animal (in reach): on the player's own lead, the lead comes off, and the rope back to them (or at
  // their feet, with no room); a rope in hand puts it on a lead (not one on a rope already). Undefined: neither, with no
  // rope in hand.
  lead(context: CommandContext, animal: Animal, slot: number): CommandOutcome | undefined {
    const { player } = context
    const rope = itemId('rope')
    if (animal.life.leader === player.id) {
      animal.life.leader = 0
      if (addItems(player.inventory, rope, 1) === 0) giveDrops(context, animal, animal.id, [['rope', 1]])
      return { ok: true }
    }
    const held = player.inventory.slots[slot]
    if (held && held.count > 0 && held.item === rope) {
      if (onRope(animal)) return { ok: false, why: 'leadTaken' }
      takeFromSlot(player.inventory, slot, 1)
      animal.life.leader = player.id
      animal.life.home = undefined
      animal.life.wild = false
      animal.life.goal = { k: 'idle' }
      return { ok: true }
    }
    return undefined
  }

  // Ties an animal to a fence (see `tie` in the room's commands.ts): on the player's own rope (moved from their hand
  // to the fence), or else on a rope from their things.
  tie(context: CommandContext, id: number, fence: { id: number; x: number; y: number }): CommandOutcome {
    const animal = this.herd.get(id)
    const { player } = context
    if (!animal) return { ok: false, why: 'animalGone' }
    const post = fencePost(fence)
    if (Math.hypot(post.x - animal.x, post.y - animal.y) > TIE_REACH) return { ok: false, why: 'tieFar' }
    if (animal.life.leader !== player.id) {
      if (onRope(animal)) return { ok: false, why: 'leadTaken' }
      if (removeItems(player.inventory, itemId('rope'), 1) === 0) return { ok: false, why: 'noRope' }
    }
    animal.life.leader = 0
    animal.life.post = fence.id
    animal.life.home = undefined
    animal.life.wild = false
    animal.life.goal = { k: 'idle' }
    return { ok: true }
  }

  // The animal tied to a fence (its entity ID), if one is.
  tiedTo(fence: number): Animal | undefined {
    return this.herd.list().find((animal) => animal.life.post === fence)
  }

  // Unties the animal tied to a fence, giving the rope to the player (or dropping it, if they have no room).
  untie(context: CommandContext, fence: number): boolean {
    const animal = this.tiedTo(fence)
    if (!animal) return false
    animal.life.post = 0
    if (addItems(context.player.inventory, itemId('rope'), 1) === 0) giveDrops(context, context.player.position, animal.id, [['rope', 1]])
    return true
  }
}
