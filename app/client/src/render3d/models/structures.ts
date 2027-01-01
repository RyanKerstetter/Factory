import * as THREE from 'three'
import { CARVED, COURSES, covered, ICE } from '../hides.ts'
import { paintOver } from '../paint-over.ts'
import { box, cylinder, group, PALETTE, part, SANDSTONE } from './parts.ts'

// The dungeons' doors. (What a player builds is in walls.ts, floors.ts and fences.ts.)

// How high the dungeons' doors stand, in tiles: set back in their doorways, their tops are in line with those of the
// walls beside them (see dungeon-walls.ts) as the view sees them.
const DOOR_HEIGHT = 1.3

// The ice door that seals the frost lich's hall: a slab of blue ice filling the doorway, frosted, with dark bars of
// iron frozen into it.
const DOOR_STUFFS = covered([ICE, PALETTE.ice, PALETTE.iceDeep], [COURSES, SANDSTONE.main], [CARVED, SANDSTONE.dark, SANDSTONE.deep])
export function iceDoor(): THREE.Group {
  const [tall, middle] = [DOOR_HEIGHT, DOOR_HEIGHT / 2]
  const made = group(part(box(), PALETTE.iceDeep, [0, middle, 0], [0.96, tall, 0.5]), part(box(), PALETTE.ice, [0, middle, 0.01], [0.86, tall - 0.1, 0.52]))
  for (const x of [-0.3, 0, 0.3]) made.add(part(box(), PALETTE.iron, [x, middle, 0], [0.06, tall, 0.56]))
  for (const y of [tall * 0.25, tall * 0.86]) made.add(part(box(), PALETTE.iron, [0, y, 0], [0.96, 0.06, 0.6]))
  return paintOver(made, 1, DOOR_STUFFS)
}

// The pyramid's door (and what seals the way out at the back of the golem's hall): a slab of sandstone filling the
// doorway, carved with bands, a dark sun disc in the middle.
export function sandstoneDoor(): THREE.Group {
  const [tall, middle] = [DOOR_HEIGHT, DOOR_HEIGHT / 2]
  const made = group(part(box(), SANDSTONE.dark, [0, middle, 0], [0.96, tall, 0.5]), part(box(), SANDSTONE.main, [0, middle, 0.01], [0.86, tall - 0.1, 0.52]))
  for (const y of [0.22, 0.34, tall - 0.34, tall - 0.22]) made.add(part(box(), SANDSTONE.dark, [0, y, 0], [0.9, 0.06, 0.56]))
  made.add(part(cylinder(10), SANDSTONE.deep, [0, middle, 0], [0.46, 0.58, 0.46], [Math.PI / 2, 0, 0]))
  return paintOver(made, 1, DOOR_STUFFS)
}
