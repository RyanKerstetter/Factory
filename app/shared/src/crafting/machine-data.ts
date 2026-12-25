import machinesData from '../../../../data/machines.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, type Fail } from '../core/data-check.ts'

// data/machines.json: what the buildings that are not work stations do (the work stations' recipes are in
// data/stations.json, see stations.ts), each under its own name. Each is read where it is used:
//   fire, oven, kiln, bricks, rack, barrel   machines.ts (what the fires cook, the firing of bricks, the drying rack, the barrel)
//   crucible, casting                        crucible.ts (and crucible-setup.ts: what goes in a crucible)
//   altar                                    altar.ts
//   heater                                   machines.ts (how long a bronze heater's fuel lasts)
//   boiler, loom                             steam.ts
//   well                                     pipes.ts
//   lunchbox                                 items.ts
// A new machine's settings go in the file under a name added here (a name that is not here stops the game at start-up,
// so a misspelt one is not quietly left out).
export const MACHINE_ENTRIES = [
  'fire',
  'oven',
  'kiln',
  'bricks',
  'rack',
  'barrel',
  'crucible',
  'casting',
  'altar',
  'heater',
  'boiler',
  'loom',
  'well',
  'lunchbox',
] as const
export type MachineEntry = (typeof MACHINE_ENTRIES)[number]

const FILE = 'data/machines.json'
const ENTRIES = fieldsOf(machinesData, 'it', failIn(FILE))
onlyFields(ENTRIES, MACHINE_ENTRIES, failIn(FILE))

// A machine's entry, as it is in the file (undefined when it is left out).
export function machineEntry(name: MachineEntry): unknown {
  return ENTRIES[name]
}

// A Fail that names a machine's entry, and what in it (`machineFail('barrel', 'recipe 3')`).
export function machineFail(name: MachineEntry, what = ''): Fail {
  return failIn(`${FILE}, ${name}${what === '' ? '' : ` ${what}`}`)
}

// A machine whose entry is a list (of recipes, of rituals): none when it is left out.
export function machineList(name: MachineEntry): unknown[] {
  const list = ENTRIES[name] ?? []
  return Array.isArray(list) ? list : machineFail(name)('must be a list')
}
