import alchemyTable from '../../../../data/recipes/alchemy-table.json' with { type: 'json' }
import altar from '../../../../data/recipes/altar.json' with { type: 'json' }
import anvil from '../../../../data/recipes/anvil.json' with { type: 'json' }
import barrel from '../../../../data/recipes/barrel.json' with { type: 'json' }
import bricks from '../../../../data/recipes/bricks.json' with { type: 'json' }
import carpenter from '../../../../data/recipes/carpenter.json' with { type: 'json' }
import crucible from '../../../../data/recipes/crucible.json' with { type: 'json' }
import disassemblyTable from '../../../../data/recipes/disassembly-table.json' with { type: 'json' }
import fire from '../../../../data/recipes/fire.json' with { type: 'json' }
import kiln from '../../../../data/recipes/kiln.json' with { type: 'json' }
import loom from '../../../../data/recipes/loom.json' with { type: 'json' }
import oakWorkbench from '../../../../data/recipes/oak-workbench.json' with { type: 'json' }
import oven from '../../../../data/recipes/oven.json' with { type: 'json' }
import palmWorkbench from '../../../../data/recipes/palm-workbench.json' with { type: 'json' }
import player from '../../../../data/recipes/player.json' with { type: 'json' }
import pottery from '../../../../data/recipes/pottery.json' with { type: 'json' }
import rack from '../../../../data/recipes/rack.json' with { type: 'json' }
import stump from '../../../../data/recipes/stump.json' with { type: 'json' }

// Every file in data/recipes, by its name: one for each thing that makes something, with its recipes and what they go
// by (its `speed`, what it `includes`). The page cannot list a folder, so a new file is put here too
// (tests/data-files.test.ts fails for a file in the folder that is not here).

// The work stations, and what is made by hand ("player"): see stations.ts and recipes.ts.
export const STATION_FILES = {
  player,
  stump,
  carpenter,
  'oak-workbench': oakWorkbench,
  'palm-workbench': palmWorkbench,
  'alchemy-table': alchemyTable,
  anvil,
  pottery,
  'disassembly-table': disassemblyTable,
}

// Everything else that makes something, each read where it is used:
//   fire (a campfire), oven, kiln, bricks (the firing of bricks), rack, barrel   machines.ts
//   crucible                                                                     crucible.ts, crucible-setup.ts
//   altar                                                                        altar.ts
//   loom                                                                         steam.ts
export const MACHINE_FILES = {
  fire,
  oven,
  kiln,
  bricks,
  rack,
  barrel,
  crucible,
  altar,
  loom,
}
