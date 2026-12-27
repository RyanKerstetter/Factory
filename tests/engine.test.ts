import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { bake, bakeMoving, unbake } from '../app/client/src/render3d/bake.ts'
import * as models from '../app/client/src/render3d/models.ts'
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
  for (const [name, model] of [
    ['tree', models.tree(3, 4)],
    ['grass', models.grass(1, 1)],
    ['oak-workbench', models.oakWorkbench()],
    ['fence', models.fence(15, false)],
    ['cactus', models.cactus(2, 2)],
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

test('a creature baked is a few meshes, and every part the view moves by name still moves all it did', () => {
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
    assert.ok(meshesIn(baked).length < meshesIn(plain).length / 2, 'far fewer meshes')
    assert.ok(sameCarried(carried(baked), carried(plain)), 'every corner where it was')
    assert.ok(!sameCarried(carried(turned(make())), carried(make())), 'turning the parts moves them')
    assert.ok(sameCarried(carried(turned(baked)), carried(turned(plain))), 'each moving part still carries its own')
  }
})

test("baking puts a fire's flames in one mesh, which flickers as they did, leaves what the view moves by name as it was, and unbaking frees only what baking made", () => {
  const fire = models.campfire(true)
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
