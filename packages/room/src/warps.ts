import {
  ARRIVAL_SPOTS,
  copyValue,
  sameValue,
  SUB,
  tileMiddle,
  waterAt,
  WARP_SLIP,
  WARP_TICKS,
  type FactoryWorld,
  type IsSolid,
  type PlayerPosition,
  type Terrain,
  type WaystoneInfo,
} from '@factory/shared'
import { tellAll, type ServerPlayer } from './server-player.ts'

// Waystones: every page is told where each is (and its name), and a player travels from one to another (see the `warp`
// command), arriving WARP_TICKS later beside the one they are going to.
export class Warps {
  // Every waystone, as the pages are told of them, worked out again when one changes (see FactoryWorld.changesOf); and
  // what they were last sent.
  private waystones: { changes: number; list: WaystoneInfo[] } | undefined
  private sent: { changes: number; list: readonly WaystoneInfo[] | undefined } = { changes: -1, list: undefined }

  // `solid`: what players cannot walk into (nobody arrives on it).
  constructor(
    private readonly world: FactoryWorld,
    private readonly terrain: Terrain,
    private readonly solid: IsSolid,
  ) {}

  // Every waystone in the world, in the order they were put down.
  list(): WaystoneInfo[] {
    const changes = this.world.changesOf('waystone')
    if (this.waystones?.changes !== changes) {
      const list = this.world.ofKind('waystone').map((entity) => ({ id: entity.id, name: entity.name ?? '', x: entity.x, y: entity.y }))
      this.waystones = { changes, list }
    }
    return this.waystones.list
  }

  // Tells everyone the waystones, when they have changed.
  sendList(everyone: Iterable<ServerPlayer>): void {
    const changes = this.world.changesOf('waystone')
    if (changes === this.sent.changes) return
    const list = this.list()
    const same = this.sent.list !== undefined && sameValue(this.sent.list, list)
    this.sent = { changes, list: copyValue(list) }
    if (same) return
    tellAll(everyone, { k: 'waystones', list })
  }

  // A player sets off from one waystone to another (the command has checked they can): everyone is told, to show it.
  begin(player: ServerPlayer, from: PlayerPosition, to: PlayerPosition, everyone: Iterable<ServerPlayer>): void {
    if (player.warp) player.warp.start = { ...player.position }
    tellAll(everyone, { k: 'warp', id: player.id, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, ticks: WARP_TICKS })
  }

  // Players travelling between waystones: once WARP_TICKS have passed they are put down beside the waystone they are
  // going to (see `arrivalSpot`, and `moveTo`). It is called off if either waystone is gone by then, or they have been
  // knocked away from where they started.
  step(
    players: readonly ServerPlayer[],
    tick: number,
    moveTo: (player: ServerPlayer, position: PlayerPosition) => void,
    everyone: Iterable<ServerPlayer>,
  ): void {
    for (const player of players) {
      const warp = player.warp
      if (!warp) continue
      const from = this.world.entity(warp.from)
      const to = this.world.entity(warp.to)
      const start = warp.start ?? player.position
      const knocked = Math.hypot(player.position.x - start.x, player.position.y - start.y) > WARP_SLIP * SUB
      if (from?.kind !== 'waystone' || to?.kind !== 'waystone' || knocked) {
        this.end(player, false, everyone)
        continue
      }
      if (tick - warp.at < WARP_TICKS) continue
      moveTo(player, this.arrivalSpot(to.x, to.y))
      this.end(player, true, everyone)
    }
  }

  // The end of a warp, told to everyone (a player leaving the game is no longer among them).
  end(player: ServerPlayer, arrived: boolean, everyone: Iterable<ServerPlayer>): void {
    player.warp = undefined
    tellAll(everyone, { k: 'warpEnd', id: player.id, arrived })
  }

  // Where a player arrives at a waystone: the middle of the first tile round it (see ARRIVAL_SPOTS) that is clear and
  // on land; else in front of it, whatever is there.
  private arrivalSpot(x: number, y: number): PlayerPosition {
    for (const [dx, dy] of ARRIVAL_SPOTS) {
      if (this.solid(x + dx, y + dy) === false && !waterAt(this.terrain, x + dx, y + dy)) return tileMiddle(x + dx, y + dy)
    }
    return tileMiddle(x, y + 1)
  }
}
