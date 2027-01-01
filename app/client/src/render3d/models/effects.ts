import * as THREE from 'three'
import { ball, blob, box, BRONZE, cone, cylinder, glowing, group, lump, metalPart, PALETTE, part, SANDSTONE } from './parts.ts'
import { CARVED, covered, ICE } from '../hides.ts'
import { paintOver } from '../paint-over.ts'
import { boulder, BOULDER_SIZE, whirl } from './monsters.ts'

// What flies (projectiles) and the smoke off a fire.

// An arrow, a crossbow's bolt, a thrown spear, a sling stone, a shard of ice or an icicle, the golem's boulder, a bit
// of the gravel it flings, or one of the rocks it brings down, pointing along +x.
type Flying = 'arrow' | 'bolt' | 'spear' | 'stone' | 'shard' | 'icicle' | 'ice-spear' | 'hex' | 'twister' | 'boulder' | 'rock' | 'gravel'
const FLYING = covered([ICE, PALETTE.ice, PALETTE.iceDeep], [CARVED, SANDSTONE.main, SANDSTONE.dark, SANDSTONE.deep])
export const projectile = (kind: Flying): THREE.Group => paintOver(flying(kind), 2, FLYING)
function flying(kind: Flying): THREE.Group {
  // A boulder the golem throws: a great rough lump of its stone, as wide as it hits (BOULDER_SIZE across), tumbling.
  if (kind === 'boulder') {
    const made = boulder()
    made.scale.setScalar(BOULDER_SIZE)
    return made
  }
  // A bit of the gravel the golem flings: a few small chips of sandstone flying together.
  if (kind === 'gravel') {
    return group(
      part(lump(), SANDSTONE.dark, [0, 0.25, 0], [0.16, 0.13, 0.15], [0.4, 0.7, 0.2]),
      part(lump(), SANDSTONE.main, [-0.12, 0.3, 0.09], [0.11, 0.09, 0.1], [1.2, 0.3, 0.5]),
      part(lump(), SANDSTONE.deep, [-0.08, 0.22, -0.1], [0.1, 0.08, 0.1], [0.2, 1.8, 0.9]),
    )
  }
  // A rock falling from the ceiling: a rough lump of sandstone.
  if (kind === 'rock') {
    return group(
      part(lump(), SANDSTONE.dark, [0, 0.2, 0], [0.62, 0.48, 0.56], [0.4, 0.7, 0.2]),
      part(lump(), SANDSTONE.main, [0.08, 0.3, 0.05], [0.4, 0.32, 0.38], [0.2, 1.3, 0.5]),
    )
  }
  // A twister: a funnel of whirling dust standing on the ground, wide at its top.
  if (kind === 'twister')
    return group(
      whirl(
        [
          [0.12, 0.09, 0.2],
          [0.33, 0.15, 0.22],
          [0.56, 0.22, 0.24],
          [0.8, 0.29, 0.24],
          [1.02, 0.36, 0.2],
        ],
        [0xd9bf86, 0xbfa06a],
      ),
    )
  // A goblin shaman's hex: a glowing green ball.
  if (kind === 'hex') {
    const ball_ = new THREE.Mesh(ball(), glowing(0x8dff5a))
    ball_.scale.setScalar(0.18)
    return group(ball_)
  }
  // A staff's ice spear: an icicle, bigger, point down.
  if (kind === 'ice-spear') {
    const made = flying('icicle')
    made.scale.setScalar(1.6)
    return made
  }
  if (kind === 'spear') {
    return group(
      part(cylinder(5), PALETTE.wood, [0, 0, 0], [0.05, 1.2, 0.05], [0, 0, Math.PI / 2]),
      part(cone(4), PALETTE.stoneDark, [0.66, 0, 0], [0.09, 0.2, 0.06], [0, 0, -Math.PI / 2]),
      part(box(), PALETTE.rope, [0.52, 0, 0], [0.07, 0.065, 0.065]),
    )
  }
  if (kind === 'stone') return group(part(lump(), PALETTE.stoneDark, [0, 0, 0], [0.14, 0.12, 0.14]))
  // A bolt, after its icon (icons/tools/weapons/bolt.png): shorter and thicker than an arrow, a stout bronze head, and
  // red vanes at its tail.
  if (kind === 'bolt') {
    const length = 0.42
    return group(
      part(cylinder(5), PALETTE.wood, [0, 0, 0], [0.055, length, 0.055], [0, 0, Math.PI / 2]),
      metalPart(cone(5), BRONZE.light, [length / 2 + 0.05, 0, 0], [0.1, 0.12, 0.1], [0, 0, -Math.PI / 2]),
      part(box(), 0xd8322a, [-length / 2 + 0.06, 0, 0], [0.13, 0.1, 0.012]),
      part(box(), 0xb02a22, [-length / 2 + 0.06, 0, 0], [0.13, 0.012, 0.1]),
    )
  }
  // A shard of ice, long and sharp, along +x.
  if (kind === 'shard') {
    return group(
      part(cone(4), PALETTE.ice, [0.14, 0, 0], [0.12, 0.3, 0.12], [0, 0, -Math.PI / 2]),
      part(cone(4), PALETTE.iceDeep, [-0.06, 0, 0], [0.12, 0.12, 0.12], [0, 0, Math.PI / 2]),
    )
  }
  // An icicle, point down.
  if (kind === 'icicle') {
    return group(
      part(cone(5), PALETTE.ice, [0, 0.35, 0], [0.3, 0.9, 0.3], [Math.PI, 0, 0]),
      part(cone(5), PALETTE.iceDeep, [0.06, 0.55, 0.04], [0.14, 0.5, 0.14], [Math.PI, 0, 0]),
    )
  }
  const length = 0.6
  return group(
    part(cylinder(5), PALETTE.wood, [0, 0, 0], [0.04, length, 0.04], [0, 0, Math.PI / 2]),
    part(cone(4), PALETTE.stoneDark, [length / 2 + 0.06, 0, 0], [0.08, 0.14, 0.08], [0, 0, -Math.PI / 2]),
    part(box(), 0xf2efe6, [-length / 2 + 0.06, 0, 0], [0.12, 0.08, 0.01]),
  )
}

// The smoke off a fire cooking leaves: grey puffs, named so the view can float them up and fade them (see
// `smokePuff` in world-scene.ts).
export const SMOKE_PUFFS = 6
export function smoke(): THREE.Group {
  const made = group()
  for (let i = 0; i < SMOKE_PUFFS; i++) {
    // Lit (not glowing): grey smoke is dark at night.
    const puff = new THREE.Mesh(
      blob(),
      new THREE.MeshStandardMaterial({
        color: i % 2 ? 0xd6d6d2 : 0xbcbcb8,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        roughness: 1,
        metalness: 0,
        flatShading: true,
      }),
    )
    puff.name = 'smoke-puff'
    puff.userData.offset = i / SMOKE_PUFFS
    made.add(puff)
  }
  made.name = 'smoke'
  return made
}

// A fishing line's float on the water (see the 3D view's fishing lines): a bobber (`bobber`), red over white, while
// nothing has bitten; and the fish on the line (`fish`), a dark shape just under the surface, its head along +x (turned
// away from the player, as it pulls), its tail toward them.
export function fishingFloat(): THREE.Group {
  const bobber = group(part(ball(), 0xd83a2c, [0, 0.05, 0], [0.16, 0.12, 0.16]), part(ball(), 0xf2efe6, [0, -0.01, 0], [0.16, 0.1, 0.16]))
  bobber.name = 'bobber'
  const fish = group(
    part(ball(), 0x2e3a40, [0, -0.04, 0], [0.42, 0.08, 0.2]),
    part(cone(3), 0x2e3a40, [-0.26, -0.04, 0], [0.16, 0.16, 0.06], [0, 0, Math.PI / 2]),
  )
  fish.name = 'fish'
  fish.visible = false
  return group(bobber, fish)
}
