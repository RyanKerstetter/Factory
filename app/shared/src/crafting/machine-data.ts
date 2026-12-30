import settingsData from '../../../../data/buildings/machines.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, type Fail } from '../core/data-check.ts'
import { MACHINE_FILES } from './recipe-files.ts'

// What the buildings that are not work stations do. One with recipes has a file of its own in data/recipes (see
// recipe-files.ts); the rest have their settings in data/buildings/machines.json, each under its own name:
//   casting   crucible.ts (how long metal takes to harden in a mold)
//   heater    machines.ts (how long a bronze heater's fuel lasts)
//   boiler    steam.ts
//   well      pipes.ts
// A new one goes in that file under a name added here (a name that is not here stops the game at start-up, so a
// misspelt one is not quietly left out).
const SETTINGS = ['casting', 'heater', 'boiler', 'well'] as const
export type MachineEntry = keyof typeof MACHINE_FILES | (typeof SETTINGS)[number]

const FILE = 'data/buildings/machines.json'
onlyFields(fieldsOf(settingsData, 'it', failIn(FILE)), SETTINGS, failIn(FILE))
const ENTRIES: Readonly<Partial<Record<MachineEntry, unknown>>> = { ...settingsData, ...MACHINE_FILES }

// A machine's settings, or its file's (undefined when they are left out).
export function machineEntry(name: MachineEntry): unknown {
  return ENTRIES[name]
}

// A Fail that names where a machine's data is, and what in it (`machineFail('barrel', 'recipe 3')`).
export function machineFail(name: MachineEntry, what = ''): Fail {
  const where = name in MACHINE_FILES ? [`data/recipes/${name}.json`] : [FILE, name]
  return failIn([...where, ...(what === '' ? [] : [what])].join(', '))
}

// The recipes (an altar's rituals) of a machine that has nothing else in its file.
export function machineRecipes(name: keyof typeof MACHINE_FILES): unknown[] {
  const fail = machineFail(name)
  const raw = fieldsOf(machineEntry(name), 'it', fail)
  onlyFields(raw, ['recipes'], fail)
  return Array.isArray(raw.recipes) ? raw.recipes : fail('"recipes" must be a list of recipes')
}
