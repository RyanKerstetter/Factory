import { Ambience } from './ambience.ts'
import { Animals } from './creatures/animals.ts'
import { Attacks } from './combat/attacks.ts'
import { BoatViews } from './player/boat-views.ts'
import { BuildingViews } from './buildings/building-views.ts'
import { Bugs } from './creatures/bugs.ts'
import type { Game } from './context.ts'
import { Crafting } from './buildings/crafting.ts'
import { Crucible } from './buildings/crucible.ts'
import { Effects } from './combat/effects.ts'
import { FishingSounds } from './player/fishing-sounds.ts'
import { Footsteps } from './player/footsteps.ts'
import { Lunchbox } from './buildings/lunchbox.ts'
import { Mobs } from './creatures/mobs.ts'
import { Monsters } from './creatures/monsters.ts'
import { Pets } from './creatures/pets.ts'
import { PlayerViews } from './player/players.ts'
import { Reeling } from './player/reeling.ts'
import { Rigging } from './player/rigging.ts'
import { Shots } from './combat/shots.ts'
import { Traps } from './combat/traps.ts'
import { Use } from './player/use.ts'
import { Travel } from './buildings/waystones.ts'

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
  readonly boatViews: BoatViews
  readonly buildingViews: BuildingViews
  readonly playerViews: PlayerViews
  readonly footsteps: Footsteps
  readonly ambience: Ambience
  readonly use: Use
  readonly crafting: Crafting
  readonly crucible: Crucible
  readonly lunchbox: Lunchbox
  readonly bugs: Bugs
  readonly reeling: Reeling
  readonly rigging: Rigging
  readonly fishingSounds: FishingSounds
}

// The parts, made in this order. (`stage`: the element the world is drawn in, which Use dims when the player sleeps.)
export function makeParts(game: Game, stage: HTMLElement): GameParts {
  const effects = new Effects(game.sounds)
  const attacks = new Attacks(game, effects)
  const animals = new Animals(game, effects)
  const monsters = new Monsters(game, effects)
  const reeling = new Reeling(game)
  const boatViews = new BoatViews(game)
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
    boatViews,
    buildingViews: new BuildingViews(game, effects),
    playerViews: new PlayerViews(game, attacks, reeling),
    footsteps: new Footsteps(game),
    ambience: new Ambience(game),
    use: new Use(game, stage),
    crafting: new Crafting(game),
    crucible: new Crucible(game),
    lunchbox: new Lunchbox(game),
    bugs: new Bugs(game),
    reeling,
    rigging: new Rigging(game, boatViews),
    fishingSounds: new FishingSounds(game),
  }
}
