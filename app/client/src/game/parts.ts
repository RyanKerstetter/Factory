import { Animals } from './animals.ts'
import { Attacks } from './attacks.ts'
import { BuildingViews } from './building-views.ts'
import { Bugs } from './bugs.ts'
import type { Game } from './context.ts'
import { Crafting } from './crafting.ts'
import { Crucible } from './crucible.ts'
import { Effects } from './effects.ts'
import { FishingSounds } from './fishing-sounds.ts'
import { Footsteps } from './footsteps.ts'
import { Lunchbox } from './lunchbox.ts'
import { Mobs } from './mobs.ts'
import { Monsters } from './monsters.ts'
import { Pets } from './pets.ts'
import { PlayerViews } from './players.ts'
import { Reeling } from './reeling.ts'
import { Shots } from './shots.ts'
import { Traps } from './traps.ts'
import { Use } from './use.ts'
import { Travel } from './waystones.ts'

// The parts of a running game (the files in this folder), each made from what they share (the Game: see context.ts)
// and the parts made before it: what startGame (game.ts) ties to the server's messages (see news.ts), to the page's
// elements and to each frame (see frame-loop.ts).
export type GameParts = {
  readonly effects: Effects
  readonly attacks: Attacks
  readonly animals: Animals
  readonly monsters: Monsters
  readonly mobs: Mobs
  readonly pets: Pets
  readonly shots: Shots
  readonly traps: Traps
  readonly travel: Travel
  readonly buildingViews: BuildingViews
  readonly playerViews: PlayerViews
  readonly footsteps: Footsteps
  readonly use: Use
  readonly crafting: Crafting
  readonly crucible: Crucible
  readonly lunchbox: Lunchbox
  readonly bugs: Bugs
  readonly reeling: Reeling
  readonly fishingSounds: FishingSounds
}

// The parts, made in this order. (`stage`: the element the world is drawn in, which Use dims when the player sleeps.)
export function makeParts(game: Game, stage: HTMLElement): GameParts {
  const effects = new Effects(game.sounds)
  const attacks = new Attacks(game, effects)
  const animals = new Animals(game, effects)
  const monsters = new Monsters(game, effects)
  const reeling = new Reeling(game)
  return {
    effects,
    attacks,
    animals,
    monsters,
    mobs: new Mobs(game, animals, monsters),
    pets: new Pets(game),
    shots: new Shots(game.sounds, effects),
    traps: new Traps(game.sounds),
    travel: new Travel(game),
    buildingViews: new BuildingViews(game, effects),
    playerViews: new PlayerViews(game, attacks, reeling),
    footsteps: new Footsteps(game),
    use: new Use(game, stage),
    crafting: new Crafting(game),
    crucible: new Crucible(game),
    lunchbox: new Lunchbox(game),
    bugs: new Bugs(game),
    reeling,
    fishingSounds: new FishingSounds(game),
  }
}
