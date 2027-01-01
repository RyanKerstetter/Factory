import { boilerState, dungeonKindAt, isBurning, isSeaAt, loomState, SUB, windAt, windStrength, biomeAt } from '@factory/shared'
import type { LoopId } from '../audio/sounds.ts'
import type { Game } from './context.ts'

// How far off each is heard (tiles), growing fainter all the way.
const FIRE_HEARD = 7
const MACHINE_HEARD = 8
const SEA_HEARD = 12
// How strong the wind sounds: in the woods and on the meadow, up in the mountains, and out at sea.
const WIND = { land: 0.45, mountain: 0.9, sea: 0.7 }
// The sea is looked for this many ways round the player, this many tiles out.
const WAYS = 12
const OUT = [0, 1, 2, 3, 5, 7, 9, 11]
const EVERY_MS = 200

type Heard = { level: number; side: number }

// What is heard in the background where the player is: the nearest fire burning, boiler boiling and loom weaving, the sea
// by how near it is, and the wind by how hard it blows and how open the place is. In a dungeon there is no sea or wind.
export class Ambience {
  private nextAt = 0

  constructor(private readonly game: Game) {}

  update(now: number): void {
    if (now < this.nextAt) return
    this.nextAt = now + EVERY_MS
    const { local, mirror, session, sounds, remoteTick } = this.game
    const { terrain, world } = mirror
    const heard = new Map<LoopId, Heard>()
    if (!terrain || !session.placed) return sounds.hum(heard)
    const x = local.position.x / SUB
    const y = local.position.y / SUB
    const near = (id: LoopId, dx: number, dy: number, reach: number): void => {
      const level = Math.max(0, 1 - Math.hypot(dx, dy) / reach) ** 2
      if (level > (heard.get(id)?.level ?? 0)) heard.set(id, { level, side: Math.max(-1, Math.min(1, dx / reach)) })
    }
    for (const kind of ['campfire', 'oven', 'kiln', 'heater'] as const)
      for (const fire of world.ofKind(kind)) if (isBurning(fire)) near('loop/fire', fire.x + 0.5 - x, fire.y + 0.5 - y, FIRE_HEARD)
    for (const boiler of world.ofKind('boiler'))
      if (boilerState(boiler) === 'boiling') near('loop/boiler', boiler.x + 0.5 - x, boiler.y + 0.5 - y, MACHINE_HEARD)
    for (const loom of world.ofKind('loom')) if (loomState(loom) === 'weaving') near('loop/loom', loom.x + 0.5 - x, loom.y + 0.5 - y, MACHINE_HEARD)

    const [tileX, tileY] = [Math.floor(x), Math.floor(y)]
    if (dungeonKindAt(tileX, tileY)) return sounds.hum(heard)
    for (const out of OUT)
      for (let way = 0; way < (out === 0 ? 1 : WAYS); way++) {
        const angle = (way / WAYS) * Math.PI * 2
        const [dx, dy] = [Math.cos(angle) * out, Math.sin(angle) * out]
        if (isSeaAt(terrain, Math.floor(x + dx), Math.floor(y + dy))) near('loop/sea', dx, dy, SEA_HEARD)
      }
    const place = isSeaAt(terrain, tileX, tileY) ? WIND.sea : biomeAt(terrain, tileX, tileY)?.key === 'mountain' ? WIND.mountain : WIND.land
    heard.set('loop/wind', { level: place * (0.6 + 0.4 * windStrength(windAt(terrain.seed, remoteTick).speed)), side: 0 })
    sounds.hum(heard)
  }
}
