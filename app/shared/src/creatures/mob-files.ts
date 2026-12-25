import bee from '../../../../data/mobs/bee.json' with { type: 'json' }
import chicken from '../../../../data/mobs/chicken.json' with { type: 'json' }
import cow from '../../../../data/mobs/cow.json' with { type: 'json' }
import deer from '../../../../data/mobs/deer.json' with { type: 'json' }
import dustElemental from '../../../../data/mobs/dust-elemental.json' with { type: 'json' }
import frostLich from '../../../../data/mobs/frost-lich.json' with { type: 'json' }
import frostWisp from '../../../../data/mobs/frost-wisp.json' with { type: 'json' }
import goblinArcher from '../../../../data/mobs/goblin-archer.json' with { type: 'json' }
import goblinShaman from '../../../../data/mobs/goblin-shaman.json' with { type: 'json' }
import goblin from '../../../../data/mobs/goblin.json' with { type: 'json' }
import golem from '../../../../data/mobs/golem.json' with { type: 'json' }
import mummy from '../../../../data/mobs/mummy.json' with { type: 'json' }
import queenBee from '../../../../data/mobs/queen-bee.json' with { type: 'json' }
import scarab from '../../../../data/mobs/scarab.json' with { type: 'json' }
import skeletonArcher from '../../../../data/mobs/skeleton-archer.json' with { type: 'json' }
import skeleton from '../../../../data/mobs/skeleton.json' with { type: 'json' }
import spider from '../../../../data/mobs/spider.json' with { type: 'json' }
import wolf from '../../../../data/mobs/wolf.json' with { type: 'json' }

// Every mob's file in data/mobs, by its kind (the file's name), in the order the game goes through them: the animals,
// then the monsters. The page cannot list a folder, so a new file is put here too (tests/mob-files.test.ts fails for a
// file in the folder that is not here, or one here that is not there). See mobs.ts for what is in a file.
export const MOB_FILES: Readonly<Record<string, unknown>> = {
  cow,
  chicken,
  deer,
  wolf,
  spider,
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
