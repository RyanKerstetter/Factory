import {
  boardingRaft,
  fencePost,
  fromRaft,
  isFoggedAt,
  isSeatKind,
  LEAD_BREAK,
  overlapsSolid,
  stepAboard,
  stepPlayer,
  RISE_TICKS,
  stepSeated,
  SUB,
  tileMiddle,
  tileOfUnits,
  waterAt,
  type FactoryWorld,
  type IsSolid,
  type PlayerPosition,
  type slowIn,
  type StateMessage,
  type Terrain,
} from '@factory/shared'
import type { Rafts } from './rafts.ts'
import type { ServerPlayer } from './server-player.ts'

// How players move on the server, as their pages move them: walking (slowed in bushes, kept out of anything solid, and
// out of the fog over the far islands until they have truesight), flying, aboard rafts, which they walk about, step
// between, and lead on ropes, and sitting in a seat until they get up (see seats.ts).

// How near a player a raft is told to their page, in units.
const RAFTS_SENT_WITHIN = 48 * SUB

export class PlayerMoves {
  // Whether a tile is water a raft floats on (the sea, a pond).
  readonly isWater = (x: number, y: number): boolean => waterAt(this.terrain, x, y)
  // What a player without truesight cannot walk into besides: the far islands, under their fog (see `isFoggedAt`).
  private readonly fogged: IsSolid = (x, y) => (isFoggedAt(this.terrain, x, y) ? true : this.solid(x, y))

  // `solid`: what players cannot walk into; `slow`: what slows them down (bushes); `world`: where the seats are.
  constructor(
    private readonly terrain: Terrain,
    private readonly rafts: Rafts,
    private readonly solid: IsSolid,
    private readonly slow: ReturnType<typeof slowIn>,
    private readonly world: FactoryWorld,
  ) {}

  // The tile of the seat with an ID, if it is still there (and still a seat).
  seatTile(id: number): { x: number; y: number } | undefined {
    const seat = this.world.entity(id)
    return seat && isSeatKind(seat.kind) ? { x: seat.x, y: seat.y } : undefined
  }

  // What a player cannot walk into: water and anything solid, and, until they have eaten a truesight flesh, the fog.
  solidFor(player: { truesight?: boolean }): IsSolid {
    return player.truesight ? this.solid : this.fogged
  }

  // Whether a player can stand with their middle at a point (units): all of them clear of water and anything solid (and
  // the fog, without truesight).
  canLandFor(player: { truesight?: boolean }): (point: PlayerPosition) => boolean {
    const solid = this.solidFor(player)
    return (point) => solid(tileOfUnits(point.x), tileOfUnits(point.y)) === false && !overlapsSolid(point, solid)
  }

  // A tick of a player's keys: sitting, they stay on the seat until a key stands them up; aboard a raft, they walk
  // about its deck, or step across onto another raft, or off it onto land; on land, they step aboard a raft they walk
  // onto, or else walk as usual.
  move(player: ServerPlayer, keys: number, speed: number): void {
    // Flying: over and through everything, at its own speed.
    if (player.fly !== undefined) {
      player.aboard = undefined
      player.seat = undefined
      player.position = stepPlayer(player.position, keys, undefined, undefined, player.fly)
      return
    }
    // Just stood up from a seat: held still a moment.
    if (player.rising) {
      player.rising = player.rising > 1 ? player.rising - 1 : undefined
      return
    }
    // Sitting: kept on the seat (an attack's step forward too), until a movement key stands them up (see `stepSeated`).
    const seat = player.seat ? this.seatTile(player.seat.id) : undefined
    if (player.seat && seat) {
      const next = stepSeated(player.seat, seat, keys, this.canLandFor(player))
      if ('off' in next) {
        player.seat = undefined
        player.rising = RISE_TICKS
        player.position = next.off
      } else {
        player.seat = next.seat
        player.position = tileMiddle(seat.x, seat.y)
      }
      return
    }
    player.seat = undefined
    const aboard = player.aboard
    const raft = aboard ? this.rafts.get(aboard.raft) : undefined
    if (aboard && raft) {
      const others = this.rafts.poses().filter((other) => other.id !== raft.id)
      const next = stepAboard(aboard, keys, raft, this.canLandFor(player), speed, others)
      if ('off' in next) {
        player.aboard = undefined
        player.position = next.off
      } else if ('board' in next) {
        player.aboard = next.board
        player.position = fromRaft(this.rafts.get(next.board.raft)!, next.board)
      } else {
        player.aboard = { raft: raft.id, x: next.x, y: next.y }
        player.position = fromRaft(raft, next)
      }
      return
    }
    player.aboard = undefined
    const boarding = boardingRaft(player.position, keys, this.rafts.poses(), speed)
    if (boarding) {
      player.aboard = boarding
      player.position = fromRaft(this.rafts.get(boarding.raft)!, boarding)
      return
    }
    player.position = stepPlayer(player.position, keys, this.solidFor(player), this.slow, speed)
  }

  // Each raft on a rope is pulled towards the player leading it or the fence it is tied to (see Rafts.tow). A rope
  // pulled past LEAD_BREAK snaps and falls by whoever held it (`dropRope`); one tied to a fence that is gone falls in
  // the water.
  towRafts(world: FactoryWorld, players: ReadonlyMap<number, ServerPlayer>, dropRope: (at: PlayerPosition, raft: number) => void): void {
    for (const raft of this.rafts.list()) {
      if (raft.leader === 0 && raft.post === 0) continue
      const holder = raft.leader !== 0 ? players.get(raft.leader) : undefined
      const fence = raft.post !== 0 ? world.entity(raft.post) : undefined
      const anchor = holder ? holder.position : fence?.kind === 'fence' ? fencePost(fence) : undefined
      if (!anchor || Math.hypot(anchor.x - raft.x, anchor.y - raft.y) > LEAD_BREAK) {
        raft.leader = 0
        raft.post = 0
        if (anchor) dropRope(anchor, raft.id)
        continue
      }
      this.rafts.tow(raft, anchor, this.isWater, `${raft.leader}:${raft.post}`)
    }
  }

  // Puts everyone aboard a raft where the raft has them now.
  carryAboard(players: readonly ServerPlayer[]): void {
    for (const player of players) {
      if (!player.aboard) continue
      const raft = this.rafts.get(player.aboard.raft)
      if (raft) player.position = fromRaft(raft, player.aboard)
      else player.aboard = undefined
    }
  }

  // The rafts near a player, for their state message (see StateMessage's `r`).
  raftsNear(player: ServerPlayer): Partial<Pick<StateMessage, 'rafts'>> {
    const near: Array<[number, number, number, number, number, number]> = []
    for (const raft of this.rafts.list()) {
      if (Math.hypot(raft.x - player.position.x, raft.y - player.position.y) > RAFTS_SENT_WITHIN) continue
      near.push([raft.id, Math.round(raft.x), Math.round(raft.y), Math.round(raft.angle * 1000), raft.leader, raft.post])
    }
    return near.length > 0 ? { rafts: near } : {}
  }
}
