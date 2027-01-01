import {
  ashoreIn,
  BOAT_KINDS,
  canStandAt,
  boardingBoat,
  fencePost,
  fromBoat,
  isFoggedAt,
  isSeatKind,
  LEAD_BREAK,
  stepAboard,
  STANDING,
  stepMoving,
  stepPlayer,
  RISE_TICKS,
  stepSeated,
  SUB,
  tileMiddle,
  type Ashore,
  type BoatState,
  type FactoryWorld,
  type IsSolid,
  type PlayerPosition,
  type slowIn,
  type StateMessage,
  type Terrain,
} from '@factory/shared'
import type { Boats } from './boats.ts'
import type { ServerPlayer } from './server-player.ts'

// How players move on the server, as their pages move them: walking (slowed in bushes, kept out of anything solid, and
// out of the fog over the far islands until they have truesight), flying, aboard boats, which they walk about, step
// between and lead on ropes, and sitting in a seat until they get up (see seats.ts).

// How near a player a boat is told to their page, in units.
const BOATS_SENT_WITHIN = 48 * SUB

export class PlayerMoves {
  // How far ashore each point is to a boat.
  readonly ashore: Ashore
  // What a player without truesight cannot walk into besides: the far islands, under their fog (see `isFoggedAt`).
  private readonly fogged: IsSolid = (x, y) => (isFoggedAt(this.terrain, x, y) ? true : this.solid(x, y))

  // `solid`: what players cannot walk into; `slow`: what slows them down (bushes); `world`: where the seats are.
  constructor(
    private readonly terrain: Terrain,
    private readonly boats: Boats,
    private readonly solid: IsSolid,
    private readonly slow: ReturnType<typeof slowIn>,
    private readonly world: FactoryWorld,
  ) {
    this.ashore = ashoreIn(world, () => terrain)
  }

  // The tile of the seat with an ID, if it is still there (and still a seat).
  seatTile(id: number): { x: number; y: number } | undefined {
    const seat = this.world.entity(id)
    return seat && isSeatKind(seat.kind) ? { x: seat.x, y: seat.y } : undefined
  }

  // What a player cannot walk into: water and anything solid, and, until they have eaten a truesight flesh, the fog.
  solidFor(player: { truesight?: boolean }): IsSolid {
    return player.truesight ? this.solid : this.fogged
  }

  // Whether a player can stand with their middle at a point (units): see `canStandAt` (and out of the fog, without
  // truesight).
  canLandFor(player: { truesight?: boolean }): (point: PlayerPosition) => boolean {
    const solid = this.solidFor(player)
    return (point) => canStandAt(point, solid)
  }

  // A tick of a player's keys: sitting, they stay on the seat until a key stands them up; aboard a boat, they walk
  // about its deck, or step across onto another boat, or off it onto land; on land, they step aboard a boat they walk
  // onto, or else walk as usual.
  move(player: ServerPlayer, keys: number, speed: number): void {
    // (Off their feet, they are not going anywhere of their own once they are back on them.)
    const { moving } = player
    player.moving = STANDING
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
    const boat = aboard ? this.boats.get(aboard.boat) : undefined
    if (aboard && boat) {
      const others = this.boats.poses().filter((other) => other.id !== boat.id)
      const next = stepAboard(aboard, keys, boat, this.canLandFor(player), speed, others)
      if ('off' in next) {
        player.aboard = undefined
        player.position = next.off
      } else if ('board' in next) {
        player.aboard = next.board
        player.position = fromBoat(this.boats.get(next.board.boat)!, next.board)
      } else {
        player.aboard = { boat: boat.id, x: next.x, y: next.y }
        player.position = fromBoat(boat, next)
      }
      return
    }
    player.aboard = undefined
    const boarding = boardingBoat(player.position, keys, this.boats.poses(), speed)
    if (boarding) {
      player.aboard = boarding
      player.position = fromBoat(this.boats.get(boarding.boat)!, boarding)
      return
    }
    const went = stepMoving(player.position, moving, keys, this.solidFor(player), this.slow, speed)
    player.position = went.position
    player.moving = went.moving
  }

  // The boats with someone aboard (see Boats.step).
  manned(players: readonly ServerPlayer[]): Set<number> {
    return new Set(players.flatMap((player) => (player.aboard ? [player.aboard.boat] : [])))
  }

  // Each boat on a rope is pulled towards the player leading it or the fence it is tied to (see Boats.tow). A rope
  // pulled past LEAD_BREAK snaps and falls by whoever held it (`dropRope`); one tied to a fence that is gone falls in
  // the water.
  towBoats(world: FactoryWorld, players: ReadonlyMap<number, ServerPlayer>, dropRope: (at: PlayerPosition, boat: number) => void): void {
    for (const boat of this.boats.list()) {
      if (boat.leader === 0 && boat.post === 0) continue
      const holder = boat.leader !== 0 ? players.get(boat.leader) : undefined
      const fence = boat.post !== 0 ? world.entity(boat.post) : undefined
      const anchor = holder ? holder.position : fence?.kind === 'fence' ? fencePost(fence) : undefined
      if (!anchor || Math.hypot(anchor.x - boat.x, anchor.y - boat.y) > LEAD_BREAK) {
        boat.leader = 0
        boat.post = 0
        if (anchor) dropRope(anchor, boat.id)
        continue
      }
      this.boats.tow(boat, anchor, this.ashore, `${boat.leader}:${boat.post}`)
    }
  }

  // Puts everyone aboard a boat where the boat has them now.
  carryAboard(players: readonly ServerPlayer[]): void {
    for (const player of players) {
      if (!player.aboard) continue
      const boat = this.boats.get(player.aboard.boat)
      if (boat) player.position = fromBoat(boat, player.aboard)
      else player.aboard = undefined
    }
  }

  // Every boat, for the map (see StateMessage's `fleet`).
  fleet(): NonNullable<StateMessage['fleet']> {
    return this.boats.list().map((boat) => [boat.id, BOAT_KINDS.indexOf(boat.kind), Math.round(boat.x), Math.round(boat.y)])
  }

  // The boats near a player, for their state message (see StateMessage's `r`).
  boatsNear(player: ServerPlayer): Partial<Pick<StateMessage, 'boats'>> {
    const near: BoatState[] = []
    for (const boat of this.boats.list()) {
      if (Math.hypot(boat.x - player.position.x, boat.y - player.position.y) > BOATS_SENT_WITHIN) continue
      const { sailing } = boat
      near.push([
        boat.id,
        BOAT_KINDS.indexOf(boat.kind),
        Math.round(boat.x),
        Math.round(boat.y),
        Math.round(boat.angle * 1000),
        boat.leader,
        boat.post,
        ...(sailing ? ([Math.round(sailing.set * 1000), Math.round(sailing.boom * 1000), Math.round(sailing.rudder * 1000)] as const) : ([] as const)),
      ])
    }
    return near.length > 0 ? { boats: near } : {}
  }
}
