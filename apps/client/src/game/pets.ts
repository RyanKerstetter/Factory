import { petDef, SUB, TICK_MS, type PetInfo } from '../../../../packages/shared/src/index.ts'
import type { PetView, PlayerView } from '../render3d/frame.ts'
import type { Game } from './context.ts'

// A pet as the page keeps it (see CreatureTracks: a pet has no health to lose, so it is always 0).
export type TrackedPet = PetInfo & { hp: number }

// How near the mouse has to be to a pet to be over it (tiles, for a pet a tile tall).
const HOVER_REACH = 0.6

// The pets near the player, as the server tells of them (see `onPet` in factory-mirror.ts) and as they are drawn: the
// player's own one under the mouse is the one the menu over it opens for (see PetMenu).
export class Pets {
  // When the page heard of what each pet is doing, to tell how far through it is.
  private readonly actHeard = new Map<number, { at: number; heardAt: number }>()
  // This player's pet under the mouse on the last frame, if it was.
  hovered: number | undefined

  constructor(private readonly game: Game) {}

  // What a pet is now, as the server says whenever it changes.
  heard(info: PetInfo): void {
    const now = performance.now()
    this.game.petTracks.told({ ...info, hp: 0 }, now)
    if (info.act && this.actHeard.get(info.id)?.at !== info.act.at) this.actHeard.set(info.id, { at: info.act.at, heardAt: now })
  }

  // A pet gone from near the player (or put away).
  gone(id: number): void {
    this.actHeard.delete(id)
    this.game.petTracks.gone(id, undefined, performance.now())
  }

  // This player's pet, if it is near: its mode, for the menu.
  mine(): TrackedPet | undefined {
    for (const info of this.game.petTracks.info.values()) if (info.owner === this.game.mirror.playerId) return info
    return undefined
  }

  // The pets in view, as drawn at `tick` (a little in the past, like the animals), this player's own one under the mouse
  // `hovered`.
  views(tick: number, now: number): PetView[] {
    const { mirror, pause, petTracks, pointer, view } = this.game
    const mouse = pointer.at && !pause.isOpen ? view.pick(pointer.at) : undefined
    const views: PetView[] = []
    this.hovered = undefined
    let nearest = Number.POSITIVE_INFINITY
    for (const track of petTracks.at(tick)) {
      if (this.game.inFog(track.x / SUB, track.y / SUB)) continue
      const { info } = track
      const def = petDef(info.kind)
      const act = info.act
      const heard = act ? this.actHeard.get(info.id) : undefined
      const since = heard ? now - heard.heardAt : 0
      const pet: PetView = {
        id: track.id,
        kind: info.kind,
        x: track.x / SUB,
        y: track.y / SUB,
        size: def.size,
        facing: act ? act.angle : petTracks.facingOf(track.id, Math.PI / 2),
        flies: def.flies,
        mine: info.owner === mirror.playerId,
        hovered: false,
        ...(act ? { act: { k: act.k, progress: act.k === 'crouch' ? since : Math.min(1, since / Math.max(1, act.ticks * TICK_MS)) } } : {}),
      }
      if (pet.mine && mouse) {
        const distance = Math.hypot(mouse.x - pet.x, mouse.y - pet.y)
        if (distance <= HOVER_REACH * Math.max(0.6, def.size) && distance < nearest) {
          nearest = distance
          this.hovered = pet.id
        }
      }
      views.push(pet)
    }
    for (const pet of views) pet.hovered = pet.id === this.hovered
    return views
  }

  // Each player petting their pet (as the pets show it): crouched, reaching out to it, facing it (unless they are in the
  // middle of an attack).
  poseOwners(players: PlayerView[], pets: readonly PetView[]): void {
    for (const pet of pets) {
      if (pet.act?.k !== 'petted') continue
      const owner = this.game.petTracks.info.get(pet.id)?.owner
      const player = players.find((one) => one.id === owner)
      if (!player || player.pose) continue
      player.pose = { kind: 'pet', progress: pet.act.progress }
      player.facing = Math.atan2(pet.y - player.y, pet.x - player.x)
    }
  }
}
