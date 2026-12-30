import petsData from '../../../../data/creatures/pets.json' with { type: 'json' }
import { getItem } from '../items/items.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'

// The items that are pets: the keys of data/creatures/pets.json (see pets.ts for what each pet is). Kept apart from the
// pets themselves so the inventory (its pet slot) needs only this.
const PET_KEYS: ReadonlySet<string> = new Set(Object.keys(petsData))

// Whether an item is a pet (it goes in the pet slot).
export function isPet(item: ItemId): boolean {
  return item !== NO_ITEM && PET_KEYS.has(getItem(item).key)
}
