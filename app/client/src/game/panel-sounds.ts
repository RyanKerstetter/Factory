import type { BuildingKind } from '@factory/shared'
import type { SoundId } from '../audio/sounds.ts'
import type { Game, Opened } from './context.ts'

// The sound of each thing a player can open (`open/<this>`, and `close/<this>` as it is shut), by what it is: a chest's lid
// creaks, an oven's iron door clanks, a bee box hums. Every building with a panel has one (a test checks:
// tests/sounds.test.ts).
type Panel = Extract<SoundId, `open/${string}`> extends `open/${infer Name}` ? Name : never

export const BUILDING_PANELS: Partial<Record<BuildingKind, Panel>> = {
  chest: 'chest',
  stump: 'bench',
  'oak-workbench': 'bench',
  carpenter: 'bench',
  'disassembly-table': 'bench',
  feeder: 'bench',
  anvil: 'anvil',
  boiler: 'pipes',
  pipe: 'pipes',
  pottery: 'clay',
  campfire: 'fire',
  oven: 'oven',
  kiln: 'oven',
  heater: 'oven',
  barrel: 'barrel',
  'alchemy-table': 'glass',
  loom: 'loom',
  'armor-stand': 'armor',
  beebox: 'hive',
  altar: 'stone',
  pedestal: 'stone',
  waystone: 'stone',
}

const OTHER_PANELS = { inventory: 'bag', map: 'paper', quests: 'paper', crucible: 'clay', lunchbox: 'lunchbox', waystone: 'stone' } as const satisfies Partial<
  Record<Opened['k'], Panel>
>

// Plays what is opened, and what is shut (what is opened in place of something else is all that is heard).
export function hearPanels({ mirror, open, sounds }: Pick<Game, 'mirror' | 'open' | 'sounds'>): void {
  let last: Panel | undefined
  open.onChange = (opened) => {
    const kind = opened?.k === 'building' ? mirror.world.entity(opened.id)?.kind : undefined
    const panel = !opened ? undefined : opened.k === 'building' ? kind && BUILDING_PANELS[kind] : OTHER_PANELS[opened.k]
    if (panel) sounds.play(`open/${panel}`)
    else if (last) sounds.play(`close/${last}`)
    last = panel
  }
}
