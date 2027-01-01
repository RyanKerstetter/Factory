import type { SoundId } from '../../app/client/src/audio/sounds.ts'
import type { Recipe } from './recipe.ts'
import { ambience } from './recipes/ambience.ts'
import { building } from './recipes/building.ts'
import { combat } from './recipes/combat.ts'
import { containers } from './recipes/containers.ts'
import { creatures, monsters } from './recipes/creatures.ts'
import { footsteps } from './recipes/footsteps.ts'
import { gathering } from './recipes/gathering.ts'
import { crafting, items } from './recipes/items.ts'
import { fishing, liquids } from './recipes/liquids.ts'
import { magic } from './recipes/magic.ts'

// Every sound's recipe, by the folder of res/sounds/ its files go in.
export const FOLDERS: Readonly<Record<string, Partial<Record<SoundId, Recipe>>>> = {
  ambience,
  building,
  combat,
  containers,
  crafting,
  creatures,
  fishing,
  footsteps,
  gathering,
  items,
  liquids,
  magic,
  monsters,
}
