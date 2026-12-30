import bee from '../../../../data/creatures/mobs/bee.json' with { type: 'json' }
import chicken from '../../../../data/creatures/mobs/chicken.json' with { type: 'json' }
import cow from '../../../../data/creatures/mobs/cow.json' with { type: 'json' }
import deer from '../../../../data/creatures/mobs/deer.json' with { type: 'json' }
import dustElemental from '../../../../data/creatures/mobs/dust-elemental.json' with { type: 'json' }
import frostLich from '../../../../data/creatures/mobs/frost-lich.json' with { type: 'json' }
import frostWisp from '../../../../data/creatures/mobs/frost-wisp.json' with { type: 'json' }
import goblinArcher from '../../../../data/creatures/mobs/goblin-archer.json' with { type: 'json' }
import goblinShaman from '../../../../data/creatures/mobs/goblin-shaman.json' with { type: 'json' }
import goblin from '../../../../data/creatures/mobs/goblin.json' with { type: 'json' }
import golem from '../../../../data/creatures/mobs/golem.json' with { type: 'json' }
import mummy from '../../../../data/creatures/mobs/mummy.json' with { type: 'json' }
import queenBee from '../../../../data/creatures/mobs/queen-bee.json' with { type: 'json' }
import scarab from '../../../../data/creatures/mobs/scarab.json' with { type: 'json' }
import skeletonArcher from '../../../../data/creatures/mobs/skeleton-archer.json' with { type: 'json' }
import skeleton from '../../../../data/creatures/mobs/skeleton.json' with { type: 'json' }
import wolf from '../../../../data/creatures/mobs/wolf.json' with { type: 'json' }

// Every mob's file in data/creatures/mobs, by its kind (the file's name), in the order the game goes through them: the
// animals, then the monsters. The page cannot list a folder, so a new file is put here too (tests/mob-files.test.ts
// fails for a file in the folder that is not here, or one here that is not there). See mobs.ts for what is in a file.
export const MOB_FILES: Readonly<Record<string, unknown>> = {
  cow,
  chicken,
  deer,
  wolf,
  scarab,
  skeleton,
  'skeleton-archer': skeletonArcher,
  'frost-lich': frostLich,
  'frost-wisp': frostWisp,
  goblin,
  'goblin-archer': goblinArcher,
  'goblin-shaman': goblinShaman,
  mummy,
  'dust-elemental': dustElemental,
  golem,
  bee,
  'queen-bee': queenBee,
}
