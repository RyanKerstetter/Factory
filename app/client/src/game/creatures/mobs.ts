import { isAnimalInfo, isMonsterInfo, type MobInfo } from '@factory/shared'
import type { Animals } from './animals.ts'
import type { Game } from '../context.ts'
import type { Monsters } from './monsters.ts'

// The mobs near the player (the animals and the monsters), as the server tells of them (see `onCreature` in
// factory-mirror.ts): one kind of creature on the wire, kept in one set of tracks (Game.mobTracks). How each is heard
// and drawn is the animals' part's (animals.ts) or the monsters' (monsters.ts).
export class Mobs {
  constructor(
    private readonly game: Game,
    private readonly animals: Animals,
    private readonly monsters: Monsters,
  ) {}

  // What a mob is now, as the server says whenever it changes.
  heard(info: MobInfo): void {
    if (isAnimalInfo(info)) this.animals.heard(info)
    else if (isMonsterInfo(info)) this.monsters.heard(info)
  }

  // A mob gone from near the player (killed, `died`: the damage of the blow).
  gone(id: number, died: number | undefined, poison: boolean): void {
    const info = this.game.mobTracks.info.get(id)
    if (info && isAnimalInfo(info)) this.animals.gone(id, died, poison)
    else this.monsters.gone(id, died, poison)
  }
}
