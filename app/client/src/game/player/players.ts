import { ARMOR_SLOT, HURT_GRACE_TICKS, isBedKind, isSeatKind, seatFacing, SUB, TICK_MS, toRaft } from '@factory/shared'
import { bedTopOf, seatTopOf } from '../../render3d/building-looks.ts'
import type { PlayerPose, PlayerView } from '../../render3d/frame.ts'
import type { Attacks } from '../combat/attacks.ts'
import type { Game } from '../context.ts'
import { SHAKE_MS } from '../combat/effects.ts'
import type { Reeling } from './reeling.ts'

// How fast a player who was just hurt flickers (each half of a blink).
const BLINK_MS = 70
// How long a line is seen being cast (ms: see CAST_WIND).
const CAST_MS = 650
// Lying down in a bed: how much of the time getting down takes, and getting up again (each); how far from the bed's
// middle (tiles) a player still lies in it (one moved off it stands). (How high one lies on each kind is its look's
// `bedTop`: see render3d/building-looks.ts.)
const LIE_DOWN = 0.2
const IN_BED = 0.75

// A spin turns its player round and round.
function spunFacing(facing: number, pose: PlayerPose | undefined): number {
  return pose?.kind === 'spin' ? facing + pose.progress * pose.turns * Math.PI * 2 : facing
}

// The players as drawn: this one and the others, which way each faces, what each holds and wears, their arms making
// an attack, and a flash of red when one is hurt.
export class PlayerViews {
  // Which way each other player faces, kept while they stand still.
  private readonly facing = new Map<number, number>()
  // Where each other player aboard a raft was on it when last drawn (to tell which way they walk on it).
  private readonly onRaft = new Map<number, { raft: number; x: number; y: number }>()
  // When each player was last hurt by another, by ID, to flash them red.
  private readonly hitAt = new Map<number, number>()
  // What each other player holds and wears (see the `gear` event).
  private readonly gear = new Map<number, { held: number; armor: number[] }>()
  // Each player lying in a bed: its tile, and from when until when (page time).
  private readonly asleep = new Map<number, { x: number; y: number; at: number; until: number }>()

  // When each line out was first heard of (page time, ms): it is seen being cast for CAST_MS from then.
  private readonly castAt = new Map<number, number>()

  constructor(
    private readonly game: Game,
    private readonly attacks: Attacks,
    private readonly reeling: Reeling,
  ) {}

  // A player hurt by another: it flashes red, and flickers while it cannot be hurt again.
  hurt(id: number, now: number): void {
    this.hitAt.set(id, now)
  }

  // Another player swinging faces the way they swing.
  turn(id: number, angle: number): void {
    this.facing.set(id, angle)
  }

  // A player lay down in a bed (this one too): they are drawn getting down onto it, lying there, and getting up on top
  // of it; this one is held still meanwhile.
  sleep({ id, x, y, ticks }: { id: number; x: number; y: number; ticks: number }, now: number): void {
    this.asleep.set(id, { x, y, at: now, until: now + ticks * TICK_MS })
  }

  // Whether a player is lying in a bed now.
  sleeping(id: number, now: number): boolean {
    const lying = this.asleep.get(id)
    return lying !== undefined && now < lying.until
  }

  // How a player at x, y (tiles) lies in the bed they lay down in, if they do now (and are still on it).
  private lying(id: number, x: number, y: number, now: number): PlayerView['asleep'] {
    const lying = this.asleep.get(id)
    if (!lying) return undefined
    if (now >= lying.until) {
      this.asleep.delete(id)
      return undefined
    }
    const bed = this.game.mirror.world.entityAt(lying.x, lying.y)
    if (!bed || !isBedKind(bed.kind) || Math.hypot(x - (lying.x + 0.5), y - (lying.y + 0.5)) > IN_BED) return undefined
    const t = (now - lying.at) / (lying.until - lying.at)
    const ease = (v: number): number => v * v * (3 - 2 * v)
    const lie = ease(Math.min(1, t / LIE_DOWN)) * ease(Math.min(1, (1 - t) / LIE_DOWN))
    // Head to the head of the bed: north, turned with it.
    const dir = 'dir' in bed ? bed.dir : 0
    return { head: -Math.PI / 2 + (dir * Math.PI) / 2, lie, height: bedTopOf(bed.kind) }
  }

  // How a player sits in the seat with an ID, if they sit in one and it is there: facing its way, on its seat.
  private seatedIn(id: number | undefined): PlayerView['seated'] {
    const seat = id !== undefined ? this.game.mirror.world.entity(id) : undefined
    if (!seat || !isSeatKind(seat.kind)) return undefined
    return { facing: seatFacing('dir' in seat ? seat.dir : 0), height: seatTopOf(seat.kind) }
  }

  // What another player holds and wears now.
  dress({ id, held, armor }: { id: number; held: number; armor: number[] }): void {
    this.gear.set(id, { held, armor })
  }

  // This player at x, y (units), once placed, and the others as drawn at `remoteTick`.
  views(x: number, y: number, remoteTick: number, now: number): PlayerView[] {
    const { local, mirror, raftTracks, remotes, session } = this.game
    const list: PlayerView[] = []
    if (session.placed) {
      const inventory = this.game.predictedInventory()
      const holding = inventory.slots[this.game.selection.slot]
      const me: PlayerView = {
        id: mirror.playerId,
        name: session.roster.get(mirror.playerId) ?? this.game.name,
        x: x / SUB,
        y: y / SUB,
        facing: local.facing,
        local: true,
        held: holding && holding.count > 0 ? holding.item : 0,
        armor: [0, 1, 2].map((i) => {
          const worn = inventory.slots[ARMOR_SLOT + i]
          return worn && worn.count > 0 ? worn.item : 0
        }),
      }
      // Its arms, making an attack (and up in the air, leaping).
      const pose = this.attacks.poseOf(mirror.playerId, now)
      if (pose) {
        me.pose = pose
        me.facing = spunFacing(me.facing, pose)
      }
      const lift = this.attacks.liftOf(mirror.playerId, now)
      if (lift > 0) me.lift = lift
      if (this.justHit(mirror.playerId, now)) me.hurt = true
      if (this.blinking(mirror.playerId, now)) me.blink = true
      const asleep = this.lying(mirror.playerId, me.x, me.y, now)
      if (asleep) me.asleep = asleep
      const seated = this.seatedIn(local.seat?.id)
      if (seated) {
        me.seated = seated
        me.facing = seated.facing
      }
      list.push(me)
    }
    const present = new Set<number>()
    for (const remote of remotes.positionsAt(remoteTick)) {
      present.add(remote.id)
      if (this.game.inFog(remote.x / SUB, remote.y / SUB)) continue
      // Facing the way it is going, or the way it last went; aboard a raft, the way it last walked on the raft, turning
      // as the raft turns.
      const raft = raftTracks.riders.get(remote.id)
      const raftPose = raft !== undefined ? raftTracks.poseAt(raft, remoteTick) : undefined
      let facing: number
      if (raftPose) {
        const on = toRaft(raftPose, remote)
        const was = this.onRaft.get(remote.id)
        if (was && was.raft === raft && Math.hypot(on.x - was.x, on.y - was.y) > 1) this.facing.set(remote.id, Math.atan2(on.y - was.y, on.x - was.x))
        if (!was || was.raft !== raft) this.facing.set(remote.id, (this.facing.get(remote.id) ?? Math.PI / 2) - raftPose.angle)
        this.onRaft.set(remote.id, { raft: raft!, ...on })
        facing = (this.facing.get(remote.id) ?? Math.PI / 2) + raftPose.angle
      } else {
        const was = this.onRaft.get(remote.id)
        if (was) {
          // Just stepped off: facing the same way in the world as on the raft.
          const left = raftTracks.poseAt(was.raft, remoteTick)
          this.facing.set(remote.id, (this.facing.get(remote.id) ?? Math.PI / 2) + (left?.angle ?? 0))
          this.onRaft.delete(remote.id)
        }
        if (remote.dx !== 0 || remote.dy !== 0) this.facing.set(remote.id, Math.atan2(remote.dy, remote.dx))
        facing = this.facing.get(remote.id) ?? Math.PI / 2
      }
      const hurt = this.justHit(remote.id, now)
      const theirs = this.gear.get(remote.id)
      const pose = this.attacks.poseOf(remote.id, now)
      const lift = this.attacks.liftOf(remote.id, now)
      const asleep = this.lying(remote.id, remote.x / SUB, remote.y / SUB, now)
      // Sitting: facing the way the seat faces (and still, once up, until they walk).
      const seated = this.seatedIn(session.seats.get(remote.id))
      if (seated) {
        facing = seated.facing
        this.facing.set(remote.id, facing)
      }
      list.push({
        id: remote.id,
        name: session.roster.get(remote.id) ?? '',
        x: remote.x / SUB,
        y: remote.y / SUB,
        facing: spunFacing(facing, pose),
        local: false,
        ...(hurt ? { hurt } : {}),
        ...(this.blinking(remote.id, now) ? { blink: true } : {}),
        ...(theirs ? { held: theirs.held, armor: theirs.armor } : {}),
        ...(pose ? { pose } : {}),
        ...(lift > 0 ? { lift } : {}),
        ...(asleep ? { asleep } : {}),
        ...(seated ? { seated } : {}),
      })
    }
    for (const id of this.facing.keys()) if (!present.has(id)) this.facing.delete(id)
    for (const id of this.onRaft.keys()) if (!present.has(id)) this.onRaft.delete(id)
    // Fishing: facing their line, the rod held out over the water, pulled back and bent the more its tension, and turned
    // to the side it is pulled to (this player's own as they pull it, not a round trip later); a line just heard of,
    // seen being cast.
    for (const view of list) {
      const line = session.fishing.get(view.id)
      if (!line) continue
      const x = line.x / SUB
      const y = line.y / SUB
      let castAt = this.castAt.get(view.id)
      if (castAt === undefined) this.castAt.set(view.id, (castAt = now))
      const cast = (now - castAt) / CAST_MS
      const side = view.id === mirror.playerId ? this.reeling.side : line.side
      view.fishing = { x, y, tension: line.tension, hooked: line.hooked, ...(line.run !== undefined ? { run: line.run } : {}), ...(cast < 1 ? { cast } : {}) }
      view.facing = Math.atan2(y - view.y, x - view.x)
      view.pose ??= { kind: 'fish', progress: line.tension, ...(side !== undefined ? { side } : {}), ...(cast < 1 ? { cast } : {}) }
    }
    for (const id of this.castAt.keys()) if (!session.fishing.has(id)) this.castAt.delete(id)
    return list
  }

  // Whether a player was hurt a moment ago (they are lit up red).
  private justHit(id: number, now: number): boolean {
    return now - (this.hitAt.get(id) ?? Number.NEGATIVE_INFINITY) < SHAKE_MS
  }

  // A player just hurt flickers while they cannot be hurt again (see HURT_GRACE_TICKS).
  private blinking(id: number, now: number): boolean {
    const since = now - (this.hitAt.get(id) ?? Number.NEGATIVE_INFINITY)
    return since < HURT_GRACE_TICKS * TICK_MS && Math.floor(since / BLINK_MS) % 2 === 1
  }
}
