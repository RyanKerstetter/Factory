import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { bake, bakeMoving, unbake } from '../app/client/src/render3d/bake.ts'
import { drawnOnce } from '../app/client/src/render3d/painted.ts'
import * as models from '../app/client/src/render3d/models.ts'
import { WALL_TOP } from '../app/client/src/render3d/tile-light.ts'
import { ball, box, group, part } from '../app/client/src/render3d/models/parts.ts'
import { ANIMAL_MODELS, MONSTER_MODELS } from '../app/client/src/render3d/creature-looks.ts'
import { CREATURE_SOUNDS } from '../app/client/src/audio/creature-sounds.ts'
import { applyWorldEvent, ANIMALS, chunkOfTile, createEntity, entityToState, FactoryWorld, MONSTERS, NO_ITEM, type Entity } from '@factory/shared'

// ---- the buildings by kind (FactoryWorld.ofKind), which what wants every waystone, altar or hive uses

const place = (world: FactoryWorld, entity: Entity): void => applyWorldEvent(world, { t: 'add', entity: entityToState(entity) })

test('a world finds its buildings by kind, in ID order, as they come, go and change kind', () => {
  const world = new FactoryWorld()
  place(world, createEntity(7, 'altar', 40, 3, 0, NO_ITEM))
  place(world, createEntity(2, 'altar', 1, 1, 0, NO_ITEM))
  place(world, createEntity(5, 'tree', 2, 2, 0, NO_ITEM))
  place(world, createEntity(3, 'sapling', 3, 3, 0, NO_ITEM))
  assert.deepEqual(
    world.ofKind('altar').map((altar) => altar.id),
    [2, 7],
    'in ID order, across chunks',
  )
  assert.equal(world.countOf('tree'), 1)
  const before = world.changesOf('tree')
  // A sapling grown into a tree: the same ID, a new kind.
  applyWorldEvent(world, { t: 'set', entity: entityToState(createEntity(3, 'tree', 3, 3, 0, NO_ITEM)) })
  assert.deepEqual(
    world.ofKind('tree').map((tree) => tree.id),
    [3, 5],
  )
  assert.equal(world.countOf('sapling'), 0)
  assert.ok(world.changesOf('tree') > before, 'what was worked out from the trees knows to work it out again')
  const altars = world.changesOf('altar')
  applyWorldEvent(world, { t: 'remove', id: 2 })
  assert.deepEqual(
    world.ofKind('altar').map((altar) => altar.id),
    [7],
  )
  assert.ok(world.changesOf('altar') > altars)
  // A chunk let go of, and one put in from a snapshot, take their buildings with them.
  const far = chunkOfTile(40, 3)
  const snapshot = structuredClone(world.snapshotChunk(far))
  world.dropChunk(far)
  assert.deepEqual(world.ofKind('altar'), [])
  world.loadChunk(snapshot)
  assert.deepEqual(
    world.ofKind('altar').map((altar) => altar.id),
    [7],
  )
  assert.equal(world.ofKind('altar')[0], world.entity(7), 'the building itself, not a copy')
})

test('the list of a kind stays the same object until that kind changes', () => {
  const world = new FactoryWorld()
  place(world, createEntity(1, 'waystone', 0, 0, 0, NO_ITEM))
  const list = world.ofKind('waystone')
  place(world, createEntity(2, 'tree', 1, 0, 0, NO_ITEM))
  assert.equal(world.ofKind('waystone'), list, 'another kind coming does not make it again')
  place(world, createEntity(3, 'waystone', 2, 0, 0, NO_ITEM))
  assert.notEqual(world.ofKind('waystone'), list)
  assert.equal(list.length, 1, 'and one handed out before is left as it was')
})

// ---- what is painted all over (see painted.ts and rounds.ts)

test('a boat is lit by the way each of its faces looks, seen from either side', () => {
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const normal = new THREE.Vector3()
  let wrong = 0
  models.boatModel('sailboat').traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part.name === 'main' || part.name === 'jib') return
    const shape = part.geometry as THREE.BufferGeometry
    const { position, normal: normals } = (shape.index ? shape.toNonIndexed() : shape).attributes
    for (let i = 0; i < position.count; i += 3) {
      ;[a, b, c].forEach((corner, k) => corner.fromBufferAttribute(position, i + k))
      const faces = c.sub(b).cross(a.sub(b))
      if (faces.length() > 1e-6 && faces.normalize().dot(normal.fromBufferAttribute(normals, i)) < 0) wrong++
    }
  })
  assert.equal(wrong, 0)
})
test('all of the top of a wall is high enough to be lit as one, by the light falling on the wall', () => {
  const down = new THREE.Vector3(0, -1, 0)
  const look = new THREE.Raycaster()
  for (const [name, made] of Object.entries({ wood: models.woodWall, stone: models.stoneWall, brick: models.brickWall })) {
    for (let mask = 0; mask < 16; mask++) {
      const wall = made(mask, 3, 4)
      wall.updateMatrixWorld(true)
      let lowest = Infinity
      // (Its middle, within the uneven edge of it.)
      for (let x = -0.29; x < 0.3; x += 0.029) {
        for (let z = -0.29; z < 0.3; z += 0.029) {
          look.set(new THREE.Vector3(x, 3, z), down)
          lowest = Math.min(lowest, look.intersectObject(wall, true)[0]?.point.y ?? 0)
        }
      }
      assert.ok(lowest > WALL_TOP + 0.01, `${name} ${mask}: ${lowest}`)
    }
  }
})

test('a pier is whole, out over the edge of the land beside it', () => {
  const [north, west] = [1, 8]
  const pier = models.pier(3, 4, 255 | ((north | west) << models.PIER_LAND))
  pier.updateMatrixWorld(true)
  const down = new THREE.Vector3(0, -1, 0)
  const look = new THREE.Raycaster()
  const holes: string[] = []
  for (let x = -0.85; x < 0.5; x += 0.031) {
    for (let z = -0.85; z < 0.5; z += 0.031) {
      look.set(new THREE.Vector3(x, 2, z), down)
      if (look.intersectObject(pier, true).length === 0) holes.push(`${x.toFixed(2)},${z.toFixed(2)}`)
    }
  }
  assert.deepEqual(holes, [])
})

test('what lies on the ground keeps to its tile (rocks and clay lap a little over it), and all that look the same share one shape', () => {
  const shapes = new Set<THREE.BufferGeometry>()
  for (let x = 0; x < 12; x++) {
    const [big, small] = [0.75, 0.6]
    for (const [thing, reach] of [
      [models.rock(x, 3), big],
      [models.oreRock(x, 3, 'copper'), big],
      [models.clay(x, 3), big],
      [models.sandPile(x, 3), small],
      [models.cactus(x, 3), small],
    ] as const) {
      shapes.add(meshesIn(thing)[0].geometry)
      const { min, max } = boundsOf(thing)
      assert.ok(
        Math.min(min.x, min.z) > -reach && Math.max(max.x, max.z) < reach,
        `on its tile: ${[min.x, max.x, min.z, max.z].map((n) => n.toFixed(2)).join(' ')}`,
      )
      assert.ok(max.y > 0.1, 'standing out of the ground')
    }
  }
  assert.ok(shapes.size > 10 && shapes.size < 36, `a few looks of each, not one a tile: ${shapes.size}`)
})

test('a picture drawn for a model as it is made is drawn onto the sheet once, however many are made', () => {
  const spots = (size: number) => drawnOnce(size, size, (on) => on.fill(0, 0, 1, 1, 0xff0000ff))
  assert.equal(spots(4), spots(4))
  assert.notEqual(spots(4), spots(5))
  const other = drawnOnce(4, 4, (on) => on.fill(0, 0, 1, 1, 0xff00ff00))
  assert.notEqual(spots(4), other)
})

// ---- baking models (see bake.ts): fewer meshes, the same look

const meshesIn = (model: THREE.Object3D): THREE.Mesh[] => {
  const found: THREE.Mesh[] = []
  model.traverse((part) => {
    if (part instanceof THREE.Mesh) found.push(part)
  })
  return found
}
const boundsOf = (model: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromObject(model, true)

test('baking a model makes it far fewer meshes, exactly where its parts were, in their colours', () => {
  // (Of plain parts of the test's own: most models are painted, and one mesh already.)
  const post = (): THREE.Object3D => part(box(), 0x8a5a3a, [0, 0.4, 0], [0.1, 0.8, 0.1])
  const turnedRail = part(box(), 0xc09a60, [0.3, 0.5, 0], [0.6, 0.1, 0.1], [0, 0.4, 0.2])
  for (const [name, model] of [
    ['two boxes', group(post(), turnedRail)],
    ['one in another', group(post(), group(part(ball(), 0x3a7139, [0, 1, 0.2], [0.3, 0.2, 0.3])))],
  ] as const) {
    const before = boundsOf(model)
    const colors = new Set(meshesIn(model).map((mesh) => (mesh.material as THREE.MeshStandardMaterial).color.getHexString()))
    const parts = meshesIn(model).length
    bake(model)
    const after = meshesIn(model)
    assert.equal(after.length, 1, `${name}: ${parts} meshes into one`)
    assert.ok(before.min.distanceTo(boundsOf(model).min) < 1e-6 && before.max.distanceTo(boundsOf(model).max) < 1e-6, `${name}: where it was`)
    // Every colour its parts had is on the corners of the baked mesh.
    const corner = after[0].geometry.getAttribute('color')
    const baked = new Set<string>()
    for (let i = 0; i < corner.count; i++) baked.add(new THREE.Color(corner.getX(i), corner.getY(i), corner.getZ(i)).getHexString())
    assert.deepEqual(
      [...colors].filter((color) => !baked.has(color)),
      [],
      `${name}: its colours`,
    )
  }
})

test('a creature is no more than a few meshes a moving part, and every part the view moves by name still moves all it did', () => {
  // Each part the view moves (a leg, a head; the model itself, ''), with the corners of the triangles it carries (not
  // those of another such part inside it) where they are in the world.
  const carried = (model: THREE.Object3D): Map<string, THREE.Vector3[]> => {
    model.updateMatrixWorld(true)
    const found = new Map<string, THREE.Vector3[]>()
    const visit = (object: THREE.Object3D, owner: string): void => {
      const own = object !== model && object.name !== '' ? object.name : owner
      if (object instanceof THREE.Mesh) {
        const position = object.geometry.getAttribute('position')
        const index = object.geometry.index
        const corners = found.get(own) ?? []
        for (let i = 0; i < (index ? index.count : position.count); i++) {
          corners.push(new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(object.matrixWorld))
        }
        found.set(own, corners)
      }
      for (const child of object.children) visit(child, own)
    }
    visit(model, '')
    return found
  }
  // Whether two models' parts carry the same corners (each within a hair of one of the other's, in any order).
  const sameCarried = (a: Map<string, THREE.Vector3[]>, b: Map<string, THREE.Vector3[]>): boolean => {
    if ([...a.keys()].sort().join() !== [...b.keys()].sort().join()) return false
    const cell = (v: THREE.Vector3): number[] => [Math.round(v.x * 100), Math.round(v.y * 100), Math.round(v.z * 100)]
    for (const [part, corners] of a) {
      const others = b.get(part)!
      if (others.length !== corners.length) return false
      const near = new Map<string, THREE.Vector3[]>()
      for (const v of others) {
        const key = cell(v).join()
        near.set(key, [...(near.get(key) ?? []), v])
      }
      for (const v of corners) {
        const [x, y, z] = cell(v)
        let matched = false
        for (let dx = -1; dx <= 1 && !matched; dx++) {
          for (let dy = -1; dy <= 1 && !matched; dy++) {
            for (let dz = -1; dz <= 1 && !matched; dz++) {
              const list = near.get([x + dx, y + dy, z + dz].join()) ?? []
              const i = list.findIndex((other) => other.distanceTo(v) < 1e-4)
              if (i >= 0) {
                list.splice(i, 1)
                matched = true
              }
            }
          }
        }
        if (!matched) return false
      }
    }
    return true
  }
  const turned = (model: THREE.Object3D): THREE.Object3D => {
    model.traverse((part) => {
      if (part !== model && part.name !== '') part.rotation.set(0.3, 0.2, 0.4)
    })
    return model
  }
  for (const make of [() => models.deer(true), () => models.scarab(true), () => models.skeleton(), () => models.mummy()]) {
    const plain = make()
    const baked = bakeMoving(make())
    let moving = 1
    baked.traverse((part) => (moving += part !== baked && part.name !== '' ? 1 : 0))
    assert.ok(meshesIn(baked).length <= moving * 2, 'a few meshes')
    assert.ok(sameCarried(carried(baked), carried(plain)), 'every corner where it was')
    assert.ok(!sameCarried(carried(turned(make())), carried(make())), 'turning the parts moves them')
    assert.ok(sameCarried(carried(turned(baked)), carried(turned(plain))), 'each moving part still carries its own')
  }
})

test("baking puts a fire's flames in one mesh, which flickers as they did, leaves what the view moves by name as it was, and unbaking frees only what baking made", () => {
  const fire = models.oven(true)
  fire.add(models.smoke())
  const triangles = (geometry: THREE.BufferGeometry): number => (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3
  const flames = meshesIn(fire).filter((mesh) => mesh.name === 'flame')
  assert.ok(flames.length > 1)
  const smoke = fire.getObjectByName('smoke')!
  const puffs = [...smoke.children]
  assert.ok(puffs.length > 0)
  bake(fire)
  assert.deepEqual(
    meshesIn(fire).filter((mesh) => mesh.name === 'flame'),
    [],
    'no flame of its own left',
  )
  const flickering = meshesIn(fire).filter((mesh) => mesh.geometry.getAttribute('flameBeat'))
  assert.equal(flickering.length, 1, 'the flames, one mesh')
  assert.equal(
    triangles(flickering[0].geometry),
    flames.reduce((sum, flame) => sum + triangles(flame.geometry), 0),
  )
  assert.equal(fire.getObjectByName('smoke'), smoke, 'the smoke still there, itself')
  assert.deepEqual([...smoke.children], puffs)
  const made = meshesIn(fire).filter((mesh) => mesh.geometry.userData.baked)
  assert.ok(made.includes(flickering[0]))
  let freed = 0
  for (const mesh of meshesIn(fire)) mesh.geometry.addEventListener('dispose', () => freed++)
  unbake(fire)
  assert.equal(freed, made.length, 'the shared shapes of the smoke are not freed')
})

test('every kind of monster and animal in the data has a model, and a sound when it is hurt', () => {
  for (const def of MONSTERS) assert.ok(MONSTER_MODELS[def.kind], `a model for the ${def.kind}`)
  for (const def of ANIMALS) assert.ok(ANIMAL_MODELS[def.kind], `a model for the ${def.kind}`)
  const kinds = [...MONSTERS, ...ANIMALS].map((def) => def.kind)
  for (const kind of kinds) assert.ok(CREATURE_SOUNDS[kind], `a sound for the ${kind}`)
  for (const kind of Object.keys(CREATURE_SOUNDS)) assert.ok(kinds.includes(kind), `"${kind}" has a sound, but is no kind in the data`)
})
