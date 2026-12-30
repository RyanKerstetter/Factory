import plantsData from '../../../../data/world/plants.json' with { type: 'json' }
import { failIn, fieldsOf, numberField, onlyFields, wholeField } from '../core/data-check.ts'

// How the wild plants grow, from data/world/plants.json (where to tweak it), in random ticks (see
// RANDOM_TICKS_PER_CHUNK: about 11 seconds each, sooner or later by chance):
// - `sapling`: a sapling grows into a tree after `growTicks` of them;
// - `sprout`: a berry sprout (planted from berries) grows into a berry bush after `growTicks` of them;
// - `young-cactus`: a cactus planted on sand grows into a cactus after `growTicks` of them;
// - `young-palm`: a coconut planted on sand grows into a palm tree after `growTicks` of them;
// - `mushroom`: a clump of mushrooms (planted, or grown in the forest) starts with one bulb and grows another every
//   `growTicksPerBulb` of them, up to `bulbs`;
// - `farmland`: how many times as fast a crop grows in a plot that is `watered`, or `composted` (one or the other, for
//   good: see `randomTick` in sim/entity.ts).
export type PlantGrowth = {
  sapling: { growTicks: number }
  sprout: { growTicks: number }
  cactus: { growTicks: number }
  palm: { growTicks: number }
  mushroom: { growTicksPerBulb: number; bulbs: number }
  farmland: { watered: number; composted: number }
}

export const PLANT_GROWTH: Readonly<PlantGrowth> = (() => {
  const fail = failIn('data/world/plants.json')
  const raw = fieldsOf(plantsData, 'it', fail)
  onlyFields(raw, ['sapling', 'sprout', 'young-cactus', 'young-palm', 'mushroom', 'farmland'], fail)
  const grows = (key: string): { growTicks: number } => {
    const entry = fieldsOf(raw[key], `"${key}"`, fail)
    onlyFields(entry, ['growTicks'], failIn(`data/world/plants.json, ${key}`))
    return { growTicks: wholeField(entry, 'growTicks', failIn(`data/world/plants.json, ${key}`), 1) }
  }
  const mushroom = fieldsOf(raw.mushroom, '"mushroom"', fail)
  onlyFields(mushroom, ['growTicksPerBulb', 'bulbs'], failIn('data/world/plants.json, mushroom'))
  const farmland = fieldsOf(raw.farmland, '"farmland"', fail)
  onlyFields(farmland, ['watered', 'composted'], failIn('data/world/plants.json, farmland'))
  return {
    sapling: grows('sapling'),
    sprout: grows('sprout'),
    cactus: grows('young-cactus'),
    palm: grows('young-palm'),
    mushroom: {
      growTicksPerBulb: wholeField(mushroom, 'growTicksPerBulb', failIn('data/world/plants.json, mushroom'), 1),
      bulbs: wholeField(mushroom, 'bulbs', failIn('data/world/plants.json, mushroom'), 1),
    },
    farmland: {
      watered: numberField(farmland, 'watered', failIn('data/world/plants.json, farmland')),
      composted: numberField(farmland, 'composted', failIn('data/world/plants.json, farmland')),
    },
  }
})()

// How many times as fast a crop grows in a watered plot, and in a composted one.
export const FARMLAND = PLANT_GROWTH.farmland

// How many random ticks a sapling takes to become a tree, and a berry sprout a bush (about 11 seconds each).
export const SAPLING_STAGES = PLANT_GROWTH.sapling.growTicks
export const SPROUT_STAGES = PLANT_GROWTH.sprout.growTicks
