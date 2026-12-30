import * as THREE from 'three'
import {
  BUILDINGS,
  CHUNK_SIZE,
  chunkCoords,
  DUNGEON_SLOTS,
  CAMP_GROUNDS,
  PYRAMID_GROUNDS,
  campSites,
  CRYPT_GROUNDS,
  dungeonEntrance,
  dungeonLayoutOf,
  dungeonTile,
  pyramidSite,
  getItem,
  isDeepSeaAt,
  smooth,
  type BuildingKind,
  type CryptPiece,
  type Direction,
  type ItemId,
  type Terrain,
} from '@factory/shared'
import type { TileBounds } from '../camera.ts'
import {
  CAST_WIND,
  type AnimalView,
  type BugView,
  type GhostView,
  type MonsterView,
  type OverlayView,
  type PetView,
  type PlayerView,
  type Swish,
  type TrapView,
  type WorldFrame,
} from './frame.ts'
import { bake, flickerFlames, unbake } from './bake.ts'
import { Fog } from './fog.ts'
import { Ground, WALL_SPIKES } from './ground.ts'
import { floatingAt, itemMaterial } from './item-pictures.ts'
import * as models from './models.ts'
import { buildingKey, buildingModel, newBuildingView } from './building-looks.ts'
import { Puffs } from './puffs.ts'
import { RitualEffects } from './ritual-effects.ts'
import { setSeaWind } from './sea.ts'
import { Snowfall } from './snowfall.ts'
import { Wakes } from './wakes.ts'
import { WaystoneEffects } from './waystone-effects.ts'
import { LaserBeams } from './laser-beams.ts'
import { GroundPaint, Label } from './paint.ts'
import { KeptById, Pool, showObject } from './reuse.ts'
import { ghostOf, INVALID } from './tints.ts'
import {
  animalModel,
  animalScale,
  BABY_SCALE,
  creatureModel,
  FLOATS,
  keptCreature,
  type KeptCreature,
  MONSTER_MODEL_SIZE,
  monsterModel,
  placeCreature,
  poseAnimal,
  poseMonster,
  posePet,
} from './creature-poses.ts'
import { dressPlayer, type KeptPlayer, posePlayer } from './player-pose.ts'

// What is in the 3D scene, frame by frame (see three-view.ts for the renderer, the camera and the light): the ground
// and the fog, the buildings, creatures and players, what lies on the ground and what flies, the effects, and what
// is painted on the ground. Each thing's model is kept from frame to frame by its ID (see reuse.ts) and only posed
// afresh (the creatures in creature-poses.ts, the players in player-pose.ts).

const HOVER = 0xf0e6d2
const ACCENT = 0xd98a3a
const REMOVE = 0xc9452f
const ROPE = 0x8a6a3c
// A fishing line, pale; how many are drawn at once (one a player); and how high a float sits over the water (tiles).
const FISHING_LINE = 0xe6eef2
const MAX_LINES = 32
const FLOAT_HEIGHT = 0.06
// How high the bobber flies as it is cast (tiles, at the top of its arc).
const CAST_ARC = 1.2
const BAR_BACK = 0x1f1308
const BAR_FILL = 0x7cc35a

const MAX_SPIKES = 900
// How far past what is in view (tiles) a landmark is put in the scene (see `showLandmarks`): far enough that the
// longest shadow the tallest of them casts (the pyramid's, the sun at its lowest) reaches no further.
const LANDMARK_MARGIN = 12

// The mark over a hostile animal that is after a player, and the ring under it.
const ANGRY = '#ff4a3a'
const ANGRY_RING = 0xff4a3a
// How big an item on the ground is, in tiles, and how it hops out of the ground and bobs.
const DROP_SIZE = 0.42
const LANDING_TICKS = 8
// The most items on the ground drawn with a shadow under them.
const MAX_DROP_SHADOWS = 256
const HOP = 0.3
const BOB = 0.035
const BOB_SPEED = 0.004
// The most animals drawn on ropes at once.
const MAX_ROPES = 64

// Everything in the 3D scene, kept from frame to frame by ID.
export class WorldScene {
  private readonly ground = new Ground()
  private readonly fog = new Fog()
  private readonly buildings = new THREE.Group()
  private readonly animals = new THREE.Group()
  private readonly players = new THREE.Group()
  private readonly drops = new THREE.Group()
  private readonly shots = new THREE.Group()
  private readonly ghosts = new THREE.Group()
  // The boats, and the one about to be put down.
  private readonly boats = new THREE.Group()
  private readonly keptBoats = new KeptById<{ object: THREE.Object3D }>(this.boats, (kept) => models.forgetSails(kept.object))
  private boatGhost: { object: THREE.Object3D; key: string } | undefined
  // The foam the boats leave, and the wind blowing by (see wakes.ts).
  private readonly wakes = new Wakes()
  // How many ropes the animals took this frame (the boats' come after).
  private ropesDrawn = 0
  private readonly effects = new THREE.Group()
  private readonly labels = new THREE.Group()
  private readonly monsters = new THREE.Group()
  // The pets (see updatePets), and the bugs (see updateBugs).
  private readonly pets = new THREE.Group()
  private readonly bugs = new THREE.Group()
  private readonly paint = new GroundPaint()
  // The marks lying under whatever stands on them (see GroundMark).
  private readonly paintUnder = new GroundPaint(true)
  private readonly rituals = new RitualEffects()
  private readonly puffs = new Puffs()
  // The golem's laser, and where each golem drawn this frame has its core (see updateMonsters).
  private readonly laserBeams = new LaserBeams()
  private readonly cores = new Map<number, THREE.Vector3>()
  // The snow falling in the cold (see snowfall.ts).
  private readonly snowfall = new Snowfall()
  private readonly waystoneEffects = new WaystoneEffects()

  // Each baked into as few meshes as it can be (see bake.ts), and its baked shapes freed when it goes.
  private readonly keptBuildings = new KeptById<{ object: THREE.Object3D }>(this.buildings, (kept) => forgetModel(kept.object))
  private readonly keptAnimals = new KeptById<KeptCreature>(this.animals)
  private readonly keptMonsters = new KeptById<KeptCreature>(this.monsters)
  private readonly keptPets = new KeptById<KeptCreature>(this.pets)
  private readonly keptBugs = new KeptById<{ object: THREE.Object3D }>(this.bugs)
  private readonly keptPlayers = new KeptById<KeptPlayer>(this.players, (kept) => {
    this.labels.remove(kept.name.sprite)
    kept.name.dispose()
  })
  // The health bars of the animals and monsters hurt, this frame (drawn with the rest: see updateEffects).
  private creatureBars: Array<{ x: number; y: number; height: number; fraction: number }> = []
  private readonly keptDrops = new KeptById<{ object: THREE.Sprite }>(this.drops, (kept) => kept.object.material.dispose())
  private readonly keptShots = new KeptById<{ object: THREE.Object3D }>(this.shots)
  // What is being placed, by its place in the list (see updateGhosts), and what its model was made for.
  private readonly keptGhosts: Array<{ object: THREE.Object3D; key: string }> = []
  // The spikes of the dungeon's traps going off, as one mesh of many spikes (see updateTraps).
  private readonly spikes: THREE.InstancedMesh
  // The swishes in the air behind swinging weapons (see Swish), a mesh each, its buffers big enough for any.
  private readonly swishMeshes = new Pool(() => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SWISH_VERTICES * 3), 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SWISH_VERTICES * 4), 4))
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    mesh.renderOrder = 7
    mesh.frustumCulled = false
    this.effects.add(mesh)
    return mesh
  }, showObject)
  // The mark over each hostile creature after a player, and the ring under it (see markAngry).
  private readonly angryRingGeometry = new THREE.RingGeometry(0.7, 0.85, 24).rotateX(-Math.PI / 2)
  private readonly angryRingMaterial = new THREE.MeshBasicMaterial({ color: ANGRY_RING, transparent: true, opacity: 0.75, depthWrite: false })
  private readonly angryMarks = new Pool(
    () => {
      const label = new Label({ color: ANGRY, size: 26, bold: true })
      label.set('!')
      const ring = new THREE.Mesh(this.angryRingGeometry, this.angryRingMaterial)
      ring.renderOrder = 6
      this.labels.add(label.sprite)
      this.effects.add(ring)
      return { label, ring }
    },
    (mark, shown) => {
      mark.label.sprite.visible = shown
      mark.ring.visible = shown
    },
  )
  // Health bars (a backing and how full), sparks, and damage numbers (see updateEffects).
  private readonly bars = new Pool(
    () => {
      const plane = new THREE.PlaneGeometry(1, 1)
      const back = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: BAR_BACK, transparent: true, opacity: 0.85, depthTest: false }))
      // Both see-through, so they are drawn in their renderOrder (the backing first): an opaque fill would be drawn
      // before it, and covered.
      const fill = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: BAR_FILL, transparent: true, depthTest: false }))
      back.renderOrder = 18
      fill.renderOrder = 19
      this.effects.add(back, fill)
      return { back, fill }
    },
    (bar, shown) => {
      bar.back.visible = shown
      bar.fill.visible = shown
    },
  )
  private readonly sparkMeshes = new Pool(() => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 20), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }))
    mesh.renderOrder = 17
    this.effects.add(mesh)
    return mesh
  }, showObject)
  private readonly numberLabels = new Pool(
    () => {
      const label = new Label({ color: '#ffd27a', size: 18, bold: true })
      this.labels.add(label.sprite)
      return label
    },
    (label, shown) => {
      label.sprite.visible = shown
    },
  )
  // The camps' graveyards, the way into the dungeon and the stairs out of it, the pyramids (see landmarksOf in
  // terrain.ts), for the terrain they were placed for: each baked (see bake.ts), with the tile it stands on. Only those
  // near what is in view are in the scene (see `showLandmarks`): a world has hundreds of them, and each one in the
  // scene costs every frame, in view or not.
  private readonly landmarks = new THREE.Group()
  private landmarksFor: { terrain: Terrain | undefined; fogLifted: boolean } | undefined
  private landmarkList: Array<{ object: THREE.Object3D; x: number; y: number }> = []
  private landmarksShown: TileBounds | undefined
  private readonly hoverRing: THREE.Mesh
  private readonly ropes: THREE.LineSegments
  // Fishing lines, from each rod's tip to its bobber or the fish on it; and each player's float (a bobber, or the fish
  // once one is on), by the player's ID.
  private readonly fishingLines: THREE.LineSegments
  private readonly floats = new Map<number, THREE.Group>()
  private readonly floatsGroup = new THREE.Group()
  private readonly dropShadows: THREE.InstancedMesh
  readonly pickable: THREE.Object3D[] = [this.buildings, this.animals]

  constructor(scene: THREE.Scene) {
    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1, 32),
      new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, depthWrite: false }),
    )
    this.hoverRing.rotation.x = -Math.PI / 2
    this.hoverRing.renderOrder = 6
    const ropeGeometry = new THREE.BufferGeometry()
    ropeGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_ROPES * 6), 3))
    this.ropes = new THREE.LineSegments(ropeGeometry, new THREE.LineBasicMaterial({ color: ROPE }))
    this.ropes.frustumCulled = false
    const lineGeometry = new THREE.BufferGeometry()
    lineGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_LINES * 6), 3))
    this.fishingLines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: FISHING_LINE }))
    this.fishingLines.frustumCulled = false
    this.dropShadows = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.5, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
      MAX_DROP_SHADOWS,
    )
    this.dropShadows.frustumCulled = false
    this.spikes = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.5, 1, 4).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0xb8c4cc, roughness: 0.4, metalness: 0.6, flatShading: true }),
      MAX_SPIKES,
    )
    this.spikes.frustumCulled = false
    this.spikes.count = 0
    scene.add(
      this.ground.view,
      this.paint.mesh,
      this.paintUnder.mesh,
      this.buildings,
      this.animals,
      this.monsters,
      this.pets,
      this.bugs,
      this.spikes,
      this.players,
      this.drops,
      this.dropShadows,
      this.shots,
      this.ghosts,
      this.boats,
      this.wakes.mesh,
    )
    scene.add(
      this.effects,
      this.labels,
      this.hoverRing,
      this.ropes,
      this.fishingLines,
      this.floatsGroup,
      this.landmarks,
      this.rituals.group,
      this.waystoneEffects.group,
      this.puffs.points,
      this.laserBeams.group,
      this.snowfall.points,
      this.fog.view,
    )
  }

  // The light at a point, for what the lights do not light (see Lighting.lightAt), for this frame.
  private light: (x: number, z: number) => THREE.Color = () => WHITE

  update(
    frame: WorldFrame,
    bounds: TileBounds,
    camera: THREE.OrthographicCamera,
    pxPerTile: number,
    light: (x: number, z: number) => THREE.Color = () => WHITE,
  ): void {
    this.light = light
    // The ropes (lines, which the lights do not light) as dark as the light where the player is.
    const here = frame.players.find((player) => player.local)
    ;(this.ropes.material as THREE.LineBasicMaterial).color.setHex(ROPE).multiply(here ? light(here.x, here.y) : WHITE)
    ;(this.fishingLines.material as THREE.LineBasicMaterial).color.setHex(FISHING_LINE).multiply(here ? light(here.x, here.y) : WHITE)
    this.ground.update(frame.terrain, bounds, !frame.fogLifted, frame.dug)
    this.snowfall.update(frame.terrain, bounds, frame.now, frame.hallAir)
    this.fog.update(frame.terrain, bounds, !frame.fogLifted, here, camera)
    this.updateLandmarks(frame.terrain, frame.fogLifted)
    this.showLandmarks(bounds)
    this.updateBuildings(frame)
    this.rituals.update(frame.rituals, frame.now)
    this.waystoneEffects.update(frame.warps, frame.warpFlashes, frame.now)
    this.updateAnimals(frame.animals, frame.now, pxPerTile)
    this.updateMonsters(frame.monsters, frame.now, pxPerTile)
    this.laserBeams.update(frame.attacks.beams, (id) => this.cores.get(id), frame.now)
    this.updatePets(frame.pets, frame.now)
    this.updateBugs(frame.bugs)
    this.angryMarks.finish()
    this.updateTraps(frame.traps, frame.now)
    this.updatePlayers(frame.players, pxPerTile)
    this.updateSwishes(frame)
    this.updateDrops(frame)
    this.updateShots(frame)
    this.updateGhosts(frame.overlay)
    this.updateBoats(frame)
    setSeaWind(frame.wind)
    const { terrain } = frame
    this.wakes.update(frame.boats, frame.sailing ? frame.wind : undefined, bounds, frame.now, (x, y) => terrain !== undefined && isDeepSeaAt(terrain, x, y))
    this.paint.clear()
    this.paintUnder.clear()
    this.paintOverlay(frame.overlay, pxPerTile)
    this.updateHoverLabel(frame.overlay, pxPerTile)
    this.paintAttacks(frame, pxPerTile)
    if (frame.debug) this.paintDebug(frame, pxPerTile)
    this.paint.finish()
    this.paintUnder.finish()
    this.updateEffects(frame, camera, pxPerTile)
  }

  // ---- landmarks

  // The way into the dungeon, the pyramid (under the desert's fog until the player has truesight), and the ways out of
  // every copy of each. (The camps are buildings: see `isCampKind`.)
  private updateLandmarks(terrain: Terrain | undefined, fogLifted: boolean): void {
    if (this.landmarksFor && terrain === this.landmarksFor.terrain && fogLifted === this.landmarksFor.fogLifted) return
    this.landmarksFor = { terrain, fogLifted }
    this.landmarks.clear()
    for (const { object } of this.landmarkList) unbake(object)
    this.landmarkList = []
    this.landmarksShown = undefined
    if (!terrain) return
    // Each standing on (tiles) x, y; `at` its middle (tiles), if that is not the middle of that tile.
    const place = (object: THREE.Object3D, x: number, y: number, at = { x: x + 0.5, y: y + 0.5 }): void => {
      const baked = bake(object)
      baked.position.set(at.x, 0, at.y)
      this.landmarkList.push({ object: baked, x, y })
    }
    const placeGraves = (pieces: readonly CryptPiece[], at: { x: number; y: number }): void => {
      for (const piece of pieces) {
        const made =
          piece.kind === 'statue' ? models.cryptStatue(piece.look) : piece.kind === 'coffin' ? models.coffin(piece.open) : models.brokenRailing(piece.look)
        made.rotation.y = (-piece.turn * Math.PI) / 2
        place(made, at.x + piece.dx, at.y + piece.dy)
      }
    }
    // The way into the ice crypt: a mausoleum, and round it what is left of a graveyard (see CRYPT_GROUNDS).
    const entrance = dungeonEntrance(terrain)
    if (entrance) {
      place(models.mausoleum(), entrance.x, entrance.y)
      placeGraves(CRYPT_GROUNDS, entrance)
    }
    // The coffins and broken railings round the skeletons' camps (see CAMP_GROUNDS).
    for (const camp of campSites(terrain)) placeGraves(CAMP_GROUNDS, camp)
    const pyramid = pyramidSite(terrain)
    if (pyramid && fogLifted) {
      place(models.pyramid(), pyramid.x, pyramid.y)
      // The smaller pyramids round it (see PYRAMID_GROUNDS), each on the middle of its tiles.
      for (const piece of PYRAMID_GROUNDS) {
        place(models.smallPyramid(piece.w), pyramid.x + piece.dx, pyramid.y + piece.dy, {
          x: pyramid.x + piece.dx + piece.w / 2,
          y: pyramid.y + piece.dy + piece.h / 2,
        })
      }
    }
    for (let slot = 0; slot < DUNGEON_SLOTS; slot++) {
      const layout = dungeonLayoutOf(slot)
      const exit = dungeonTile(slot, layout.exit)
      place(models.dungeonExit(), exit.x, exit.y)
      const hallExit = dungeonTile(slot, layout.hallExit)
      place(models.dungeonExit(), hallExit.x, hallExit.y)
    }
  }

  // Puts the landmarks near what is in view (within LANDMARK_MARGIN of it) in the scene, and takes the rest out, each
  // time the view moves on to other tiles.
  private showLandmarks(bounds: TileBounds): void {
    const shown = this.landmarksShown
    if (shown && shown.left === bounds.left && shown.right === bounds.right && shown.top === bounds.top && shown.bottom === bounds.bottom) return
    this.landmarksShown = bounds
    for (const landmark of this.landmarkList) {
      const near =
        landmark.x >= bounds.left - LANDMARK_MARGIN &&
        landmark.x <= bounds.right + LANDMARK_MARGIN &&
        landmark.y >= bounds.top - LANDMARK_MARGIN &&
        landmark.y <= bounds.bottom + LANDMARK_MARGIN
      if (near && !landmark.object.parent) this.landmarks.add(landmark.object)
      else if (!near && landmark.object.parent) this.landmarks.remove(landmark.object)
    }
  }

  // ---- buildings and plants

  private updateBuildings(frame: WorldFrame): void {
    // Fires' flames flicker (see bake.ts).
    flickerFlames(frame.now)
    for (const building of frame.buildings) {
      const { object } = this.keptBuildings.keep(building.id, buildingKey(building), () => {
        const object = bake(buildingModel(building))
        object.userData.spot = { x: building.x + 0.5, y: building.y + 0.5 }
        return { object }
      })
      object.position.set(building.x + 0.5, 0, building.y + 0.5)
      object.rotation.y = turnOf(building.kind, building.dir)
      const shake = frame.shaking.get(building.id) ?? 0
      const sway = shake > 0 ? Math.sin(frame.now * 0.06) * shake : 0
      // What rocks: all of it, or only the part named `shaken` (a camp's building, not the fire and bones round it); and
      // once more after it stops, to stand it straight again.
      if (shake > 0 || object.userData.rocking) {
        const rocks = object.getObjectByName('shaken') ?? object
        rocks.rotation.z = sway * 0.08
        rocks.rotation.x = sway * 0.04
        object.userData.rocking = shake > 0
      }
      object.scale.setScalar(frame.removingIds.has(building.id) ? 0.85 : 1)
      // Smoke off a fire cooking leaves: puffs rising, spreading and fading, one after another.
      if ('smoking' in building && building.smoking) {
        const smoke = object.getObjectByName('smoke')
        smoke?.children.forEach((puff) => smokePuff(puff as THREE.Mesh, frame.now))
      }
      // What is on a pedestal or an altar bobs and spins over it.
      if ('shown' in building && building.shown !== undefined) {
        const floating = object.getObjectByName('floating')
        if (floating) {
          const float = floatingAt(frame.now, building.x * 7 + building.y * 13)
          floating.position.y = (floating.userData.baseY as number) + float.lift
          floating.rotation.y = float.turn
          // As bright as the light where it floats.
          ;((floating as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(this.light(building.x + 0.5, building.y + 0.5))
        }
      }
      // A loom weaving works away (see `weave`); and once more after it stops, to stand it still.
      const weaving = building.kind === 'loom' && building.weaving
      if (weaving || object.userData.weaving) {
        models.weave(object, weaving ? frame.now : undefined)
        object.userData.weaving = weaving
      }
    }
    this.keptBuildings.sweep()
  }

  // ---- animals and monsters

  private updateAnimals(animals: readonly AnimalView[], now: number, pxPerTile: number): void {
    let hovered: AnimalView | undefined
    let ropes = 0
    const rope = this.ropes.geometry.getAttribute('position') as THREE.BufferAttribute
    for (const animal of animals) {
      const key = `${animal.kind}|${animal.male}`
      const kept = this.keptAnimals.keep(animal.id, key, () =>
        keptCreature(
          creatureModel(`animal|${key}`, () => animalModel(animal.kind, animal.male)),
          animal,
        ),
      )
      const scale = animalScale(animal)
      placeCreature(kept, animal, scale, now)
      poseAnimal(kept, animal, scale, now)
      if (animal.hovered) hovered = animal
      // A hostile one after a player: a red mark bobbing over it, and a red ring under it.
      if (animal.angry) this.markAngry(animal, 1.35 * scale, now, pxPerTile)
      if (animal.health !== undefined) this.creatureBars.push({ x: animal.x, y: animal.y, height: 1.15 * scale, fraction: animal.health })
      // One on a rope: the rope, from the hand of whoever leads it to its neck.
      if (animal.leader && ropes < MAX_ROPES) {
        rope.setXYZ(ropes * 2, animal.leader.x, 0.55, animal.leader.y)
        rope.setXYZ(ropes * 2 + 1, animal.x, 0.55 * scale, animal.y)
        ropes++
      }
    }
    this.keptAnimals.sweep()
    // The boats' ropes are added after these (see updateBoats).
    this.ropesDrawn = ropes
    this.hoverRing.visible = hovered !== undefined
    if (hovered) {
      const radius = Math.max(0.35, hovered.size * (hovered.baby ? BABY_SCALE : 1) * 0.6)
      this.hoverRing.position.set(hovered.x, 0.03, hovered.y)
      this.hoverRing.scale.setScalar(radius)
    }
  }

  private updateMonsters(monsters: readonly MonsterView[], now: number, pxPerTile: number): void {
    this.cores.clear()
    for (const monster of monsters) {
      const kept = this.keptMonsters.keep(monster.id, monster.kind, () =>
        keptCreature(
          creatureModel(`monster|${monster.kind}`, () => monsterModel(monster.kind)),
          monster,
        ),
      )
      const scale = monster.size / (MONSTER_MODEL_SIZE[monster.kind] ?? 1)
      // A wisp floats, and so do bees, their wings a blur.
      placeCreature(kept, monster, scale, now, FLOATS.has(monster.kind))
      poseMonster(kept, monster, now)
      const core = monster.kind === 'golem' ? kept.object.getObjectByName('core') : undefined
      if (core) this.cores.set(monster.id, core.getWorldPosition(new THREE.Vector3()))
      if (monster.angry) this.markAngry(monster, 1.35 * scale, now, pxPerTile)
      if (monster.health !== undefined) this.creatureBars.push({ x: monster.x, y: monster.y, height: 1.15 * scale, fraction: monster.health })
    }
    this.keptMonsters.sweep()
  }

  // The pets: each standing (or flying) where it is, walking, hitting, crouching, jumping in and being petted as it
  // does (see posePet); and the ring under the player's own one under the mouse (its menu is a right click away),
  // unless an animal has it.
  private updatePets(pets: readonly PetView[], now: number): void {
    for (const pet of pets) {
      const kept = this.keptPets.keep(pet.id, pet.kind, () =>
        keptCreature(
          creatureModel(`pet|${pet.kind}`, () => models.pet(pet.kind)),
          { ...pet, hurt: false },
        ),
      )
      const scale = pet.size
      placeCreature(kept, { ...pet, hurt: false }, scale, now, pet.flies)
      posePet(kept, pet, scale, now)
      if (pet.hovered && !this.hoverRing.visible) {
        this.hoverRing.visible = true
        this.hoverRing.position.set(pet.x, 0.03, pet.y)
        this.hoverRing.scale.setScalar(Math.max(0.35, pet.size * 0.6))
      }
    }
    this.keptPets.sweep()
  }

  // The bugs: each on the ground where it is, its size, facing the way it last went.
  private updateBugs(bugs: readonly BugView[]): void {
    for (const bug of bugs) {
      const kept = this.keptBugs.keep(bug.id, bug.kind, () => ({ object: creatureModel(`bug|${bug.kind}`, () => models.bug(bug.kind)) }))
      kept.object.position.set(bug.x, 0, bug.y)
      kept.object.rotation.y = -bug.facing
      kept.object.scale.setScalar(bug.size)
    }
    this.keptBugs.sweep()
  }

  // A red mark bobbing over a hostile creature after a player, `height` up, and a red ring under it.
  private markAngry(creature: { id: number; x: number; y: number; size: number }, height: number, now: number, pxPerTile: number): void {
    const { label, ring } = this.angryMarks.next()
    label.fit(pxPerTile)
    label.sprite.position.set(creature.x, height + 0.1 * Math.sin(now * 0.008 + creature.id), creature.y)
    ring.position.set(creature.x, 0.04, creature.y)
    ring.scale.setScalar(Math.max(0.45, creature.size * 0.6) * (1 + 0.08 * Math.sin(now * 0.01)))
  }

  // ---- the dungeon's spike traps

  // The spikes of every trap going off: from the floor, a few to a tile, straight up; from a wall, long and level,
  // across the floor it covers. Set off and not yet up, their tips just show.
  private updateTraps(traps: readonly TrapView[], now: number): void {
    const up = UP
    let count = 0
    const spike = (x: number, y: number, z: number, along: THREE.Vector3, length: number, width: number): void => {
      if (count >= MAX_SPIKES || length <= 0.001) return
      scratch.turn.setFromUnitVectors(up, along)
      scratch.matrix.compose(scratch.at.set(x, y, z), scratch.turn, scratch.size.set(width, length, width))
      this.spikes.setMatrixAt(count++, scratch.matrix)
    }
    for (const trap of traps) {
      const shown = trap.arming ? 0.06 + 0.03 * Math.sin(now * 0.08) : trap.up
      if (trap.wall) {
        const dir = new THREE.Vector3(trap.wall.dir.x, 0, trap.wall.dir.y)
        const reach = Math.max(1, trap.tiles.length / Math.max(1, trap.wall.tiles.length))
        for (const wall of trap.wall.tiles) {
          // From the face of the wall, out across the floor.
          const fx = wall.x + 0.5 + trap.wall.dir.x * 0.5
          const fz = wall.y + 0.5 + trap.wall.dir.y * 0.5
          for (const [side, height] of WALL_SPIKES) {
            const sx = trap.wall.dir.y !== 0 ? side : 0
            const sz = trap.wall.dir.x !== 0 ? side : 0
            spike(fx + sx, height, fz + sz, dir, reach * shown, 0.12)
          }
        }
      } else {
        for (const tile of trap.tiles) {
          for (const ox of [0.2, 0.5, 0.8]) for (const oz of [0.2, 0.5, 0.8]) spike(tile.x + ox, 0, tile.y + oz, up, 0.55 * shown, 0.13)
        }
      }
    }
    this.spikes.count = count
    this.spikes.instanceMatrix.needsUpdate = true
  }

  // ---- players

  private updatePlayers(players: readonly PlayerView[], pxPerTile: number): void {
    const anglers: Array<{ player: PlayerView; object: THREE.Object3D }> = []
    for (const player of players) {
      const kept = this.keptPlayers.keep(player.id, 'caveman', () => {
        const name = new Label({ color: '#f0e6d2', size: 14, bold: true })
        this.labels.add(name.sprite)
        return {
          object: models.caveman(),
          name,
          angle: player.facing,
          last: { x: player.x, y: player.y },
          walk: 0,
          stride: 0,
          hurt: false,
          dressed: '',
          holding: '',
        }
      })
      dressPlayer(kept, player)
      posePlayer(kept, player)
      kept.name.set(player.name, player.local ? '#f0b04a' : '#f0e6d2')
      kept.name.fit(pxPerTile)
      kept.name.sprite.position.set(player.x, 1.32, player.y)
      if (player.fishing) anglers.push({ player, object: kept.object })
    }
    this.keptPlayers.sweep()
    this.updateFishing(anglers)
  }

  // Each fishing line: from the tip of the rod (as the player holding it is posed) to its float on the water: a bobber,
  // or the fish on it: facing the way it is running (and between runs the way it last ran; at first, away from the
  // player). Being cast, the bobber is at the rod's tip as it is swung back, then flies in an arc to where it lands
  // (see CAST_WIND).
  private updateFishing(anglers: ReadonlyArray<{ player: PlayerView; object: THREE.Object3D }>): void {
    const line = this.fishingLines.geometry.getAttribute('position') as THREE.BufferAttribute
    const tip = new THREE.Vector3()
    const at = new THREE.Vector3()
    let lines = 0
    const fishing = new Set<number>()
    for (const { player, object } of anglers) {
      const out = player.fishing
      if (!out || lines >= MAX_LINES) continue
      fishing.add(player.id)
      object.updateMatrixWorld(true)
      const rodTip = object.getObjectByName('rod-tip')
      if (rodTip) rodTip.getWorldPosition(tip)
      else tip.set(player.x, 1.2, player.y)
      at.set(out.x, FLOAT_HEIGHT, out.y)
      if (out.cast !== undefined) {
        const flown = Math.max(0, (out.cast - CAST_WIND) / (1 - CAST_WIND))
        at.lerpVectors(tip, at, flown)
        at.y += CAST_ARC * 4 * flown * (1 - flown)
      }
      line.setXYZ(lines * 2, tip.x, tip.y, tip.z)
      line.setXYZ(lines * 2 + 1, at.x, at.y, at.z)
      lines++
      let float = this.floats.get(player.id)
      if (!float) {
        float = models.fishingFloat()
        this.floats.set(player.id, float)
        this.floatsGroup.add(float)
      }
      float.position.copy(at)
      if (out.run !== undefined) float.userData.heading = out.run
      if (!out.hooked || float.userData.heading === undefined) float.userData.heading = Math.atan2(out.y - player.y, out.x - player.x)
      float.rotation.y = -(float.userData.heading as number)
      const bobber = float.getObjectByName('bobber')
      const fish = float.getObjectByName('fish')
      if (bobber) bobber.visible = !out.hooked
      if (fish) fish.visible = out.hooked
    }
    line.needsUpdate = true
    this.fishingLines.geometry.setDrawRange(0, lines * 2)
    for (const [id, float] of this.floats) {
      if (fishing.has(id)) continue
      this.floatsGroup.remove(float)
      this.floats.delete(id)
    }
  }

  // The swishes in the air behind swinging weapons: pale, see-through ribbons at the height a weapon swings, tracing
  // what each attack covers as it goes, the tail fading behind the weapon's edge.
  private updateSwishes(frame: WorldFrame): void {
    for (const swish of frame.attacks.swishes) {
      const geometry = this.swishMeshes.next().geometry
      const position = geometry.getAttribute('position') as THREE.BufferAttribute
      const color = geometry.getAttribute('color') as THREE.BufferAttribute
      const vertices = swishGeometry(swish, position.array as Float32Array, color.array as Float32Array)
      position.needsUpdate = true
      color.needsUpdate = true
      geometry.setDrawRange(0, vertices)
    }
    this.swishMeshes.finish()
  }

  // ---- items on the ground and in flight

  private updateDrops(frame: WorldFrame): void {
    const matrix = scratch.matrix
    let shadows = 0
    for (const drop of frame.drops) {
      // Each its own picture, tinted as bright as the light where it lies.
      const sprite = this.keptDrops.keep(drop.id, `${drop.item}`, () => ({ object: new THREE.Sprite(itemMaterial(drop.item).clone()) })).object
      sprite.material.color.copy(this.light(drop.x, drop.y))
      const landing = Math.min(1, Math.max(0, drop.age / LANDING_TICKS))
      const hop = Math.sin(landing * Math.PI) * HOP
      const bob = landing >= 1 ? (Math.sin(frame.now * BOB_SPEED + drop.id) + 1) * BOB : 0
      const size = DROP_SIZE * (0.5 + landing * 0.5)
      sprite.scale.set(size, size, 1)
      sprite.position.set(drop.x, size / 2 + 0.04 + hop + bob, drop.y)
      if (shadows < MAX_DROP_SHADOWS) {
        matrix.makeScale(size * 0.8, 1, size * 0.5).setPosition(drop.x, 0.02, drop.y)
        this.dropShadows.setMatrixAt(shadows++, matrix)
      }
    }
    this.keptDrops.sweep()
    this.dropShadows.count = shadows
    this.dropShadows.instanceMatrix.needsUpdate = true
  }

  private updateShots(frame: WorldFrame): void {
    for (const shot of frame.attacks.shots) {
      const kind = projectileKind(shot.item)
      // Each a model, pointing the way it flies.
      const { object } = this.keptShots.keep(shot.id, kind, () => {
        return { object: models.projectile(kind) }
      })
      // An icicle falls from high above, faster and faster; something lobbed goes up and over as high as it is; anything
      // else flies at about head height.
      // (A twister stands on the ground, whirling.)
      const height = kind === 'twister' ? 0 : shot.fall !== undefined ? 4.5 * (1 - shot.fall * shot.fall) : shot.lift !== undefined ? 0.5 + shot.lift : 0.7
      object.position.set(shot.x, height, shot.y)
      object.rotation.y = kind === 'twister' ? (frame.now * 0.015) % (Math.PI * 2) : -shot.angle
      // A boulder tumbles end over end as it flies.
      if (kind === 'boulder') object.rotation.z = -(frame.now * 0.012) % (Math.PI * 2)
    }
    this.keptShots.sweep()
  }

  // ---- what is being placed

  private updateGhosts(overlay: OverlayView): void {
    const wanted: Array<{ view: GhostView; opacity: number }> = [
      ...overlay.pending.map((view) => ({ view, opacity: 0.45 })),
      ...(overlay.ghost ? [{ view: overlay.ghost, opacity: 0.55 }] : []),
    ]
    wanted.forEach(({ view, opacity }, i) => {
      const drawn = newBuildingView(view.kind, view.x, view.y, view.dir)
      const key = `${buildingKey(drawn)}|${view.valid}|${opacity}`
      let kept = this.keptGhosts[i]
      if (!kept || kept.key !== key) {
        if (kept) this.ghosts.remove(kept.object)
        const object = ghostOf(buildingModel(drawn), view.valid, opacity)
        kept = { object, key }
        this.keptGhosts[i] = kept
        this.ghosts.add(object)
      }
      kept.object.visible = true
      kept.object.position.set(view.x + 0.5, 0, view.y + 0.5)
      kept.object.rotation.y = turnOf(view.kind, view.dir)
    })
    for (let i = wanted.length; i < this.keptGhosts.length; i++) this.keptGhosts[i].object.visible = false
  }

  // ---- boats

  // Each boat where it floats, turned the way it is; and, under the mouse, the boat about to be put down, see-through,
  // red where it cannot go.
  private updateBoats(frame: WorldFrame): void {
    // Their ropes, after the animals' (see updateAnimals): from the hand or fence post to where it is tied on the boat.
    const rope = this.ropes.geometry.getAttribute('position') as THREE.BufferAttribute
    let ropes = this.ropesDrawn
    for (const boat of frame.boats) {
      const { object } = this.keptBoats.keep(boat.id, boat.kind, () => ({ object: models.boatModel(boat.kind) }))
      object.position.set(boat.x, 0, boat.y)
      // (Leaning over to its right about its own length, then turned.)
      object.rotation.set(boat.sails?.lean ?? 0, -boat.angle, 0, 'YXZ')
      if (boat.sails) models.trimSails(object, boat.sails, frame.now)
      if (boat.rope && ropes < MAX_ROPES) {
        const { x, height } = models.ROPE_AT[boat.kind]
        rope.setXYZ(ropes * 2, boat.rope.x, 0.55, boat.rope.y)
        rope.setXYZ(ropes * 2 + 1, boat.x + Math.cos(boat.angle) * x, height, boat.y + Math.sin(boat.angle) * x)
        ropes++
      }
    }
    this.keptBoats.sweep()
    rope.needsUpdate = true
    this.ropes.geometry.setDrawRange(0, ropes * 2)
    const wanted = frame.overlay.boatGhost
    const key = wanted && `${wanted.kind} ${wanted.valid}`
    if (this.boatGhost && this.boatGhost.key !== key) {
      this.ghosts.remove(this.boatGhost.object)
      this.boatGhost = undefined
    }
    if (!wanted || !key) return
    if (!this.boatGhost) {
      const model = models.boatModel(wanted.kind)
      models.furlSails(model)
      const object = ghostOf(model, wanted.valid, 0.55)
      this.boatGhost = { object, key }
      this.ghosts.add(object)
    }
    this.boatGhost.object.position.set(wanted.x, 0, wanted.y)
    this.boatGhost.object.rotation.y = -wanted.angle
  }

  // ---- painted on the ground

  // The name over a hovered chest.
  private readonly hoverLabel = new Label({ color: '#f0e6d2', size: 15, bold: true })

  private updateHoverLabel(overlay: OverlayView, pxPerTile: number): void {
    const sprite = this.hoverLabel.sprite
    if (!sprite.parent) this.labels.add(sprite)
    sprite.visible = overlay.label !== undefined
    if (!overlay.label) return
    this.hoverLabel.set(overlay.label.text)
    this.hoverLabel.fit(pxPerTile)
    sprite.position.set(overlay.label.x + 0.5, 1.05, overlay.label.y + 0.5)
  }

  private paintOverlay(overlay: OverlayView, pxPerTile: number): void {
    const line = 2 / pxPerTile
    const paint = this.paint
    if (overlay.target) paint.tile(overlay.target.x, overlay.target.y, ACCENT, 1, line)
    else if (overlay.ghost) paint.tile(overlay.ghost.x, overlay.ghost.y, overlay.ghost.valid ? ACCENT : INVALID, 1, line)
    else if (overlay.hover) paint.tile(overlay.hover.x, overlay.hover.y, HOVER, 0.6, line)
    if (overlay.selected) paint.tile(overlay.selected.x, overlay.selected.y, ACCENT, 1, line * 1.5)
    for (const tile of overlay.removing) {
      const inset = 0.2
      paint.line({ x: tile.x + inset, y: tile.y + inset }, { x: tile.x + 1 - inset, y: tile.y + 1 - inset }, REMOVE, 1, line * 2)
      paint.line({ x: tile.x + 1 - inset, y: tile.y + inset }, { x: tile.x + inset, y: tile.y + 1 - inset }, REMOVE, 1, line * 2)
    }
  }

  private paintAttacks(frame: WorldFrame, pxPerTile: number): void {
    const width = 2 / pxPerTile
    for (const mark of frame.attacks.marks) {
      const paint = mark.under ? this.paintUnder : this.paint
      for (const polygon of mark.polygons) {
        paint.fill(polygon, mark.color, mark.fill)
        paint.stroke(polygon, mark.color, mark.stroke, width)
      }
    }
  }

  private paintDebug(frame: WorldFrame, pxPerTile: number): void {
    const debug = frame.debug!
    const line = 1.5 / pxPerTile
    for (const chunk of debug.chunks) {
      const { cx, cy } = chunkCoords(chunk)
      const corners = [
        { x: cx * CHUNK_SIZE, y: cy * CHUNK_SIZE },
        { x: (cx + 1) * CHUNK_SIZE, y: cy * CHUNK_SIZE },
        { x: (cx + 1) * CHUNK_SIZE, y: (cy + 1) * CHUNK_SIZE },
        { x: cx * CHUNK_SIZE, y: (cy + 1) * CHUNK_SIZE },
      ]
      if (debug.desynced.includes(chunk)) this.paint.fill(corners, 0xe5533d, 0.18)
      this.paint.stroke(corners, 0x58b4c8, 0.7, line * 2)
    }
    for (const link of debug.links) {
      const color = link.blocked ? 0xe5533d : link.remote ? 0x58b4c8 : 0x8bc34a
      this.paint.line({ x: link.from.x + 0.5, y: link.from.y + 0.5 }, { x: link.to.x + 0.5, y: link.to.y + 0.5 }, color, 0.9, line * 2)
    }
  }

  // ---- over everything: health bars, sparks, damage numbers

  private updateEffects(frame: WorldFrame, camera: THREE.OrthographicCamera, pxPerTile: number): void {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)

    // Health bars: a fixed size on screen, over what was hurt: what stands on a tile, and animals and monsters (over
    // their heads, where they are).
    const barWidth = 44 / pxPerTile
    const barHeight = 6 / pxPerTile
    const hurt = [
      ...frame.overlay.bars.map((bar) => ({ x: bar.x + 0.5, y: bar.y + 0.5, height: bar.tall ? 2.5 : 1.1, fraction: bar.fraction })),
      ...this.creatureBars,
    ]
    this.creatureBars = []
    for (const bar of hurt) {
      const { back, fill } = this.bars.next()
      const fraction = Math.max(0, Math.min(1, bar.fraction))
      const middle = scratch.at.set(bar.x, bar.height, bar.y)
      back.quaternion.copy(camera.quaternion)
      fill.quaternion.copy(camera.quaternion)
      back.position.copy(middle)
      back.scale.set(barWidth + 2 / pxPerTile, barHeight + 2 / pxPerTile, 1)
      fill.position.copy(middle).addScaledVector(right, (-(1 - fraction) * barWidth) / 2)
      fill.scale.set(Math.max(0.0001, barWidth * fraction), barHeight, 1)
    }
    this.bars.finish()

    // Sparks: rings that grow and fade where something was hit, facing the screen.
    for (const spark of frame.attacks.sparks) {
      const mesh = this.sparkMeshes.next()
      mesh.material.color.setHex(spark.color)
      mesh.material.opacity = 1 - spark.age
      mesh.quaternion.copy(camera.quaternion)
      mesh.position.set(spark.x, 0.5, spark.y)
      mesh.scale.setScalar(0.12 + 0.3 * spark.age)
    }
    this.sparkMeshes.finish()

    // Clouds: frost, poison, snow.
    this.puffs.update(frame.attacks.puffs)

    // Damage numbers rise off what was hurt and fade.
    for (const number of frame.attacks.numbers) {
      const label = this.numberLabels.next()
      label.set(number.text, number.color)
      label.fit(pxPerTile)
      label.sprite.material.opacity = 1 - number.age
      label.sprite.position.set(number.x, 1, number.y).addScaledVector(up, number.age * 0.8)
    }
    this.numberLabels.finish()
  }

  dispose(): void {
    for (const kept of this.keptPlayers.values()) kept.name.dispose()
    for (const label of this.numberLabels.all()) label.dispose()
    for (const mark of this.angryMarks.all()) mark.label.dispose()
    this.hoverLabel.dispose()
  }
}

// ---- which model (see building-looks.ts)

const WHITE = new THREE.Color(1, 1, 1)

// A building's model taken away: its baked parts let go of (see bake.ts), and the picture of its own of what floats
// over it, if any.
function forgetModel(object: THREE.Object3D): void {
  const floating = object.getObjectByName('floating')
  if (floating instanceof THREE.Mesh && floating.userData.ownMaterial) (floating.material as THREE.Material).dispose()
  unbake(object)
}

// How a building is turned about its middle, the way it faces (`dir`), if its kind turns (see `rotatable`): a quarter
// turn clockwise (as seen from above) for each step of it, 0 being as its model is made (east to south: as R turns it,
// and as its bounds turn: see `boundsOf`).
function turnOf(kind: BuildingKind, dir: Direction): number {
  return BUILDINGS[kind].rotatable ? (-dir * Math.PI) / 2 : 0
}

function projectileKind(
  item: number,
): 'arrow' | 'bolt' | 'spear' | 'stone' | 'shard' | 'icicle' | 'ice-spear' | 'hex' | 'twister' | 'boulder' | 'rock' | 'gravel' {
  const key = getItem(item as ItemId).key
  if (key === 'twister') return 'twister'
  if (key === 'gravel') return 'gravel'
  if (key === 'boulder') return 'boulder'
  if (key === 'falling-rock') return 'rock'
  // (A staff's: the ice spear coming down, and the icicle it shoots, drawn as a shard.)
  if (key === 'ice-spear') return 'ice-spear'
  if (key === 'icicle-shot') return 'shard'
  if (key === 'hex-bolt') return 'hex'
  if (key.endsWith('spear')) return 'spear'
  if (key === 'ice-shard') return 'shard'
  if (key === 'icicle') return 'icicle'
  if (key === 'arrow' || key === 'poison-arrow') return 'arrow'
  if (key === 'bolt' || key === 'poison-bolt') return 'bolt'
  return 'stone'
}

// A puff of smoke off a fire, `now` ms into the game: each rises from the fire over SMOKE_RISE_MS, drifting and
// spreading as it goes, and fades away, the next one following on (each a share of the way behind the last).
const SMOKE_RISE_MS = 2600
function smokePuff(puff: THREE.Mesh, now: number): void {
  const offset = (puff.userData.offset as number | undefined) ?? 0
  const t = (now / SMOKE_RISE_MS + offset) % 1
  puff.position.set(Math.sin(t * 5 + offset * 9) * 0.12 * t + t * 0.15, 0.45 + t * 1.7, Math.cos(t * 4 + offset * 7) * 0.1 * t)
  puff.scale.setScalar(0.14 + t * 0.4)
  ;(puff.material as THREE.MeshStandardMaterial).opacity = 0.55 * (1 - t) * Math.min(1, t * 6)
}

// The height (tiles) a swish is drawn at: about where a weapon swings; how many steps a swing's arc and a strike's ring
// are drawn in; and so the most corners of triangles a swish has (two triangles a step).
const SWISH_HEIGHT = 0.55
const ARC_STEPS = 16
const RING_STEPS = 24
const SWISH_VERTICES = Math.max(ARC_STEPS, RING_STEPS) * 6

// A swish's ribbon as triangles (positions, and colours with alpha), in the world, written into `positions` and
// `colors` (room for SWISH_VERTICES corners): the swept part of a swing's arc (brightest at the leading edge, fading
// back along it), a thrust's streak growing out, or a strike's ring spreading. Gives how many corners it wrote.
function swishGeometry(swish: Swish, positions: Float32Array, colors: Float32Array): number {
  let vertices = 0
  const fade = Math.max(0, 1 - swish.progress)
  const at = (angle: number, distance: number): [number, number, number] => [
    swish.x + Math.cos(angle) * distance,
    SWISH_HEIGHT,
    swish.y + Math.sin(angle) * distance,
  ]
  const tint = swish.tint ?? 0xffffff
  const r = ((tint >> 16) & 255) / 255
  const g = ((tint >> 8) & 255) / 255
  const b = (tint & 255) / 255
  const tri = (a: [number, number, number], b2: [number, number, number], c: [number, number, number], alphas: [number, number, number]): void => {
    ;[a, b2, c].forEach((point, i) => {
      positions.set(point, vertices * 3)
      colors.set([r, g, b, alphas[i]], vertices * 4)
      vertices++
    })
  }
  if (swish.shape === 'arc') {
    // How far round the sweep has come (eased as the arm is), and a tail behind it.
    const sweep = Math.min(1, swish.progress / 0.75)
    const eased = smooth(sweep)
    const start = swish.angle + swish.arc / 2
    const edge = start - swish.arc * eased
    const steps = ARC_STEPS
    for (let i = 0; i < steps; i++) {
      const a0 = start + (edge - start) * (i / steps)
      const a1 = start + (edge - start) * ((i + 1) / steps)
      // Brighter towards the leading edge.
      const b0 = (0.15 + 0.55 * (i / steps)) * fade
      const b1 = (0.15 + 0.55 * ((i + 1) / steps)) * fade
      tri(at(a0, swish.inner), at(a0, swish.outer), at(a1, swish.outer), [b0 * 0.3, b0, b1])
      tri(at(a0, swish.inner), at(a1, swish.outer), at(a1, swish.inner), [b0 * 0.3, b1, b1 * 0.3])
    }
  } else if (swish.shape === 'band') {
    // A streak straight out, as long as the thrust has reached; or, pulled (an oar), from its far end back in towards
    // the player as far as the pull has come, brightest where the oar is.
    const reach = swish.outer * Math.min(1, swish.progress / (swish.pull ? 0.85 : 0.5))
    const side = swish.angle + Math.PI / 2
    const half = Math.max(0.08, swish.width / 2)
    const point = (along: number, across: number): [number, number, number] => [
      swish.x + Math.cos(swish.angle) * along + Math.cos(side) * across,
      SWISH_HEIGHT,
      swish.y + Math.sin(swish.angle) * along + Math.sin(side) * across,
    ]
    const a = 0.6 * fade
    if (swish.pull) {
      const near = swish.outer - reach
      tri(point(swish.outer, -half), point(near, -half), point(near, half), [0.05, a, a])
      tri(point(swish.outer, -half), point(near, half), point(swish.outer, half), [0.05, a, 0.05])
    } else {
      tri(point(0, -half), point(reach, -half), point(reach, half), [0.05, a, a])
      tri(point(0, -half), point(reach, half), point(0, half), [0.05, a, 0.05])
    }
  } else {
    // A ring at the spot, spreading out to the strike's reach as it lands.
    const middle = { x: swish.x + Math.cos(swish.angle) * swish.distance, y: swish.y + Math.sin(swish.angle) * swish.distance }
    const grow = Math.min(1, swish.progress / 0.6)
    const outer = swish.outer * (0.4 + 0.6 * grow)
    const inner = outer * 0.6
    const steps = RING_STEPS
    const ring = (angle: number, r: number): [number, number, number] => [middle.x + Math.cos(angle) * r, 0.08, middle.y + Math.sin(angle) * r]
    const a = 0.65 * fade * (swish.progress > 0.3 ? 1 : swish.progress / 0.3)
    for (let i = 0; i < steps; i++) {
      const a0 = (i / steps) * Math.PI * 2
      const a1 = ((i + 1) / steps) * Math.PI * 2
      tri(ring(a0, inner), ring(a0, outer), ring(a1, outer), [0, a, a])
      tri(ring(a0, inner), ring(a1, outer), ring(a1, inner), [0, a, 0])
    }
  }
  return vertices
}

// Scratch objects for working out where things go, reused rather than made anew each time.
const UP = new THREE.Vector3(0, 1, 0)
const scratch = { matrix: new THREE.Matrix4(), turn: new THREE.Quaternion(), at: new THREE.Vector3(), size: new THREE.Vector3() }
