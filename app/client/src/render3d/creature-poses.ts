import * as THREE from 'three'
import type { AnimalView, MonsterView, PetView } from './frame.ts'
import { bakeMoving } from './bake.ts'
import * as models from './models.ts'
import { ANIMAL_MODELS, MONSTER_MODELS } from './creature-looks.ts'
import { rememberMaterials, tint, type Tint } from './tints.ts'

// The animals', monsters' and pets' models as they are drawn: each kind's model made and baked once and copied for
// each one (see bakeMoving), set where it is and turned the way it goes, sized, and posed for what it is doing (its
// gait, a bite, a roll, a skeleton's swing, the golem's leap...), from the CreatureView each frame hands it.

// A baby is drawn this much the size of a grown one; a player turns this much of the way to its new facing each frame.
export const BABY_SCALE = 0.6
export const TURN_RATE = 0.35
// The frost lich's staff as it casts (tiles up, of the model; radians): lifted STAFF_LIFT for most spells, held
// STAFF_HIGH overhead for icicles, and for shards lifted STAFF_LEVELLED_LIFT and tipped STAFF_LEVEL forward, from
// upright to pointing a little down, at the player it faces.
const STAFF_LIFT = 0.25
const STAFF_HIGH = 0.6
const STAFF_LEVELLED_LIFT = 0.15
const STAFF_LEVEL = 1.75

// How the models' natural sizes (in tiles) compare with the animals' sizes in their files in data/mobs.
const ANIMAL_MODEL_SIZE: Readonly<Record<string, number>> = { cow: 1, chicken: 0.55, deer: 1, wolf: 0.9, spider: 0.7, scarab: 0.75 }
// The same for the monsters' models; and the most spikes of the dungeon's traps drawn at once.
export const MONSTER_MODEL_SIZE: Readonly<Record<string, number>> = {
  skeleton: 1,
  'skeleton-archer': 1,
  'frost-lich': 1.1,
  'frost-wisp': 0.6,
  goblin: 0.85,
  'goblin-archer': 0.85,
  'goblin-shaman': 0.85,
  'dust-elemental': 1,
  mummy: 1,
  bee: 0.35,
  'queen-bee': 0.5,
  golem: models.GOLEM_SIZE,
}
// What floats rather than walks (bobbing in the air).
export const FLOATS: ReadonlySet<string> = new Set(['frost-wisp', 'bee', 'queen-bee', 'dust-elemental'])

// How much bigger a male is drawn than a female, by kind.
const MALE_SCALE: Readonly<Record<string, number>> = { cow: 1.08, deer: 1.06, wolf: 1.14, chicken: 1.05, spider: 0.85, scarab: 1.08 }

// How a deer walks and runs (see gaitDeer): how far through a stride each tile (of its own size) takes it walking and
// running; the pace (tiles a second) by which it is fully striding, and between which it goes from walking to running;
// how far its legs swing either way walking and running (radians); and how quickly its pace eases to how fast it is going (per second).
const DEER_WALK_STRIDE = 4.5
const DEER_RUN_STRIDE = 1.4
const DEER_MOVING_PACE = 0.5
const DEER_RUN_FROM = 3
const DEER_RUN_TO = 5.5
const DEER_WALK_SWING = 0.35
const DEER_RUN_SWING = 0.8
const DEER_PACE_EASE = 6
// Each leg's place in a stride (a fraction of one): walking, one foot at a time (hind left, fore left, hind right,
// fore right); running, bounding, the forelegs together and the hind legs together, half a stride apart.
const DEER_LEGS: ReadonlyArray<{ name: string; walk: number; run: number }> = [
  { name: 'leg-hl', walk: 0, run: 0.5 },
  { name: 'leg-fl', walk: 0.25, run: 0 },
  { name: 'leg-hr', walk: 0.5, run: 0.58 },
  { name: 'leg-fr', walk: 0.75, run: 1.08 },
]

// An animal or a monster's model as kept from frame to frame: whether it is lit up as hurt, which way it is turned
// (radians, turning smoothly towards where it faces), and where it was on the last frame (to bob as it walks).
export type KeptCreature = { object: THREE.Object3D; tint: Tint; angle: number; last: { x: number; y: number }; gait?: Gait }
// A deer's gait as kept from frame to frame (see gaitDeer): where it was and when, how fast it has been going (tiles a
// second, smoothed), and how far through its strides it is (radians: 2π is a whole stride, a step with each foot).
type Gait = { x: number; y: number; at: number; pace: number; phase: number }
// What walks on many legs (see gaitCrawler), and how many it has a side.
const CRAWLERS: Readonly<Record<string, number>> = { spider: 4, scarab: 3 }
// A crawler's step: how far through its strides it gets for each tile it walks (radians, at its model's size), how far
// each leg swings forward and back about its hip and is lifted as it swings forward (radians), and how fast (tiles a
// second) it has to be going to step fully (slower, its steps are smaller).
const CRAWLER_STRIDE = 10
const CRAWLER_SWING = 0.35
const CRAWLER_LIFT = 0.4
const CRAWLER_MOVING_PACE = 0.6
// How far a rolling scarab's body is raised (model units), so its shell tumbling over clears the ground.
const ROLL_LIFT = 0.12
// The golem (see poseGolem): how far its arms hang forward from straight down standing (radians), and how high it
// leaps (tiles, at the top of its arc).
const GOLEM_ARM_REST = 0.2
// How high it lifts its leg to stomp (radians, forward from hanging straight down).
const GOLEM_STOMP_LIFT = 1.6
// How far it puts its arm out to its side to sweep (radians, up from hanging), and turns its body back with it.
const GOLEM_SWEEP_OUT = 1.25
const GOLEM_SWEEP_TURN = 0.8
const GOLEM_LEAP_HEIGHT = 1.8
// How far a mummy's arms turn up from straight out (radians): raised for a slam, and brought down past level.
const MUMMY_ARMS_UP = 2.2
const MUMMY_ARMS_DOWN = -0.6
// A mummy's plain blow: how far its arms flick up before they chop down (radians), and how far it lurches into it
// (model units).
const MUMMY_SWIPE_UP = 0.6
const MUMMY_LURCH = 0.16
// A hunter's bite (a wolf, a scarab): how far it lunges forward (model units) and dips its head into it (radians).
const BITE_LUNGE = 0.22
const BITE_DIP = 0.22
// How fast a rolling scarab tumbles over (radians a millisecond).
const ROLL_SPIN = 0.03

export function monsterModel(kind: string): THREE.Group {
  return (MONSTER_MODELS[kind] ?? models.skeleton)()
}

// The models of animals and monsters, made and baked (see bakeMoving: a few meshes each, where they are made of many
// parts) once for each kind, and copied for each one drawn, the copies sharing their shapes and surfaces.
const creatureModels = new Map<string, THREE.Object3D>()
export function creatureModel(key: string, make: () => THREE.Object3D): THREE.Object3D {
  let model = creatureModels.get(key)
  if (!model) {
    model = bakeMoving(make())
    creatureModels.set(key, model)
  }
  return model.clone()
}

export function animalModel(kind: string, male: boolean): THREE.Group {
  const make = ANIMAL_MODELS[kind]
  return make ? make(male) : models.machine(0xb0a080)
}

// ---- animals and monsters

// A skeleton's pose for what it is doing (see `skeleton` in models/monsters.ts): raising its sword up and back over its shoulder
// to swing, shaking just before it comes round; crouched low and leaning in, the sword drawn back at its side, eyes
// ablaze and trembling, to charge; leaning hard into the dash with the sword thrust out; else standing.
function poseSkeleton(body: THREE.Object3D, arm: THREE.Object3D, fury: THREE.Object3D | undefined, act: MonsterView['act'], now: number): void {
  const ease = (t: number): number => t * t * (3 - 2 * t)
  body.rotation.set(0, 0, 0)
  body.position.set(0, 0, 0)
  arm.rotation.set(0, 0, 0)
  arm.position.x = 0.02
  if (fury) fury.visible = false
  if (!act) return
  if (act.k === 'swing') {
    const t = ease(Math.min(1, act.progress / 0.7))
    const shake = act.progress > 0.8 ? 0.06 * Math.sin(now * 0.08) : 0
    arm.rotation.set(0, -1.7 * t, 0.9 * t + shake)
    body.rotation.y = -0.35 * t
    return
  }
  if (act.k === 'charge' || act.k === 'dash') {
    const dashing = act.k === 'dash'
    const t = dashing ? 1 : ease(Math.min(1, act.progress / 0.5))
    body.rotation.z = (dashing ? -0.6 : -0.32) * t
    body.position.y = -0.07 * t
    body.position.z = dashing ? 0 : 0.02 * Math.sin(now * 0.07) * t
    arm.position.x = dashing ? 0.18 : 0.02 - 0.18 * t
    arm.rotation.set(0, dashing ? 0 : 0.35 * t, dashing ? -0.15 : -0.25 * t)
    if (fury) {
      fury.visible = true
      fury.scale.setScalar(1 + 0.25 * Math.sin(now * (dashing ? 0.05 : 0.02 + 0.03 * act.progress)))
    }
  }
}

// A goblin's spear arm (see `goblin` in models/monsters.ts), from where it rests (the spear levelled low, forward): drawn back a
// little to jab, then thrust out; or raised up and back to throw, then flung forward.
// A mummy's arms: raised up over its head as it winds up a slam (`slam`), then brought down hard in front of it, a
// little past level, and back (`smash`); for a plain blow, flicked up a little and chopped down, and back (`swipe`);
// else held straight out in front.
function poseMummyArms(object: THREE.Object3D, act: MonsterView['act']): void {
  const p = Math.min(1, Math.max(0, act?.progress ?? 0))
  let lift = 0
  if (act?.k === 'slam') lift = MUMMY_ARMS_UP * (1 - (1 - p) ** 3)
  // Drawing back for a plain blow: its arms raised a little, ready to swipe.
  if (act?.k === 'jab') lift = MUMMY_SWIPE_UP * (1 - (1 - p) ** 2)
  if (act?.k === 'smash') lift = p < 0.3 ? MUMMY_ARMS_UP + (MUMMY_ARMS_DOWN - MUMMY_ARMS_UP) * (p / 0.3) : MUMMY_ARMS_DOWN * (1 - (p - 0.3) / 0.7)
  if (act?.k === 'swipe')
    lift =
      p < 0.2
        ? MUMMY_SWIPE_UP * (p / 0.2)
        : p < 0.45
          ? MUMMY_SWIPE_UP + (MUMMY_ARMS_DOWN - MUMMY_SWIPE_UP) * ((p - 0.2) / 0.25)
          : MUMMY_ARMS_DOWN * (1 - (p - 0.45) / 0.55)
  for (const name of ['arm-l', 'arm-r']) {
    const arm = object.getObjectByName(name)
    if (arm) arm.rotation.z = lift
  }
}

// The golem's pose (see `golem` in models/monsters.ts) for what it is doing, `progress` 0 to 1 through it; gives how high it is
// off the ground (tiles):
// - stomp: its right foot raised, quickly, leaning back; stamp: brought down hard, the body jolting;
// - pound: its right fist raised up and back over its shoulder, shaking at the top; pounded: slammed down in front,
//   leaning into it;
// - sweep: its right arm drawn out to its side and back, the body turned away with it, shaking; swept: swung round low
//   across its front and out the other side, the body turning with it;
// - launch: a boulder in its right fist, drawn back, the body turned with it, trembling; launched: the arm thrust
//   straight out as it throws, then drawn back again with another boulder for the next;
// - leap: crouched low, both arms swung back; airborne: up in the air (GOLEM_LEAP_HEIGHT at the top), arms raised;
//   landed: crashing down, squashed, arms forward;
// - rockfall: both fists raised overhead, shaking; smash: both brought down in front, leaning into it.
// Otherwise standing, its arms hanging a little forward (GOLEM_ARM_REST).
function poseGolem(object: THREE.Object3D, act: MonsterView['act'], now: number): number {
  const body = object.getObjectByName('body')
  const left = object.getObjectByName('arm-l')
  const right = object.getObjectByName('arm-r')
  const fist = object.getObjectByName('fist')
  const leg = object.getObjectByName('leg-r')
  const held = object.getObjectByName('held-boulder')
  if (!body || !left || !right || !fist || !leg) return 0
  if (held) held.visible = act?.k === 'launch' || (act?.k === 'launched' && act.progress > 0.45)
  body.rotation.set(0, 0, 0)
  body.position.set(0, 0, 0)
  left.rotation.set(0, 0, GOLEM_ARM_REST)
  right.rotation.set(0, 0, GOLEM_ARM_REST)
  leg.rotation.set(0, 0, 0)
  fist.visible = true
  if (!act) return 0
  const ease = (t: number): number => t * t * (3 - 2 * t)
  const p = Math.min(1, Math.max(0, act.progress))
  const shake = (from: number): number => (p > from ? 0.05 * Math.sin(now * 0.08) : 0)
  // From `up` down to `down` over the first quarter, then back to standing.
  const slam = (up: number, down: number): number => (p < 0.25 ? up + (down - up) * (p / 0.25) : down + (GOLEM_ARM_REST - down) * ((p - 0.25) / 0.75))
  const lean = (amount: number): number => amount * Math.sin(Math.PI * Math.min(1, p * 1.3))
  switch (act.k) {
    case 'stomp': {
      // The foot raised high in front, leaning back to do it, so it is plain a stomp is coming.
      const t = ease(Math.min(1, p / 0.8))
      leg.rotation.z = GOLEM_STOMP_LIFT * t
      body.rotation.z = 0.22 * t
      return 0
    }
    case 'stamp':
      leg.rotation.z = GOLEM_STOMP_LIFT * Math.max(0, 1 - p * 4)
      body.position.y = -0.04 * Math.sin(Math.PI * Math.min(1, p * 2))
      return 0
    case 'pound': {
      const t = ease(Math.min(1, p / 0.75))
      right.rotation.z = GOLEM_ARM_REST + (2.9 - GOLEM_ARM_REST) * t + shake(0.75)
      body.rotation.z = 0.1 * t
      body.rotation.y = -0.2 * t
      return 0
    }
    case 'pounded':
      right.rotation.z = slam(2.9, 0.9)
      body.rotation.z = lean(-0.5)
      return 0
    case 'sweep': {
      // The arm out to the side (about x: its fist away from the body) and the body turned so it goes back.
      const t = ease(Math.min(1, p / 0.75))
      right.rotation.x = -GOLEM_SWEEP_OUT * t
      right.rotation.z = GOLEM_ARM_REST + 0.3 * t
      body.rotation.y = -GOLEM_SWEEP_TURN * t + shake(0.75) * 0.6
      body.position.y = -0.03 * t
      return 0
    }
    case 'swept': {
      // Round from behind across the front (over the first half), then back to standing.
      const across = ease(Math.min(1, p / 0.5))
      const back = ease(Math.max(0, (p - 0.5) / 0.5))
      right.rotation.x = -GOLEM_SWEEP_OUT * (1 - back)
      right.rotation.z = GOLEM_ARM_REST + 0.3 + (1.1 - 0.3) * across * (1 - back)
      body.rotation.y = (-GOLEM_SWEEP_TURN + (GOLEM_SWEEP_TURN + 0.9) * across) * (1 - back)
      body.position.y = -0.03 * (1 - back)
      return 0
    }
    case 'launch': {
      const t = ease(p)
      right.rotation.z = GOLEM_ARM_REST + (-0.9 - GOLEM_ARM_REST) * t
      body.rotation.y = 0.35 * t
      body.position.x = 0.012 * Math.sin(now * 0.09) * t
      return 0
    }
    case 'launched': {
      // Thrust out at once, then drawn back again over the rest.
      const back = ease(Math.max(0, (p - 0.2) / 0.8))
      right.rotation.z = Math.PI / 2 + (-0.9 - Math.PI / 2) * back
      body.rotation.y = -0.15 + 0.5 * back
      return 0
    }
    case 'leap': {
      const t = ease(p)
      body.position.y = -0.1 * t
      body.rotation.z = -0.25 * t
      left.rotation.z = right.rotation.z = GOLEM_ARM_REST + (-0.7 - GOLEM_ARM_REST) * t
      return 0
    }
    case 'airborne':
      left.rotation.z = right.rotation.z = 2.6
      body.rotation.z = 0.1
      return GOLEM_LEAP_HEIGHT * Math.sin(Math.PI * p)
    case 'landed':
      body.position.y = -0.1 * (1 - p)
      left.rotation.z = right.rotation.z = 1.1 + (GOLEM_ARM_REST - 1.1) * p
      return 0
    case 'rockfall': {
      const t = ease(Math.min(1, p / 0.7))
      left.rotation.z = right.rotation.z = GOLEM_ARM_REST + (2.9 - GOLEM_ARM_REST) * t + shake(0.7)
      body.rotation.z = 0.12 * t
      return 0
    }
    case 'smash':
      left.rotation.z = right.rotation.z = slam(2.9, 0.9)
      body.rotation.z = lean(-0.45)
      return 0
    default:
      return 0
  }
}

function poseSpearArm(arm: THREE.Object3D, act: MonsterView['act']): void {
  const rest = (arm.userData.rest ??= { x: arm.position.x, y: arm.position.y }) as { x: number; y: number }
  arm.position.set(rest.x, rest.y, arm.position.z)
  arm.rotation.set(0, 0, 0)
  if (!act) return
  const ease = (t: number): number => t * t * (3 - 2 * t)
  const p = Math.min(1, Math.max(0, act.progress))
  switch (act.k) {
    case 'jab':
      arm.position.x = rest.x - 0.08 * ease(p)
      break
    case 'throw': {
      const t = ease(p)
      arm.position.set(rest.x - 0.12 * t, rest.y + 0.16 * t, arm.position.z)
      arm.rotation.z = 0.55 * t
      break
    }
    case 'hurl':
      arm.position.set(rest.x - 0.12 + 0.32 * ease(p), rest.y + 0.16 * (1 - p), arm.position.z)
      arm.rotation.z = 0.55 * (1 - p) - 0.2 * Math.sin(Math.PI * p)
      break
    // A goblin's blow landing: the spear swung across in front of it, from one side to the other.
    case 'swipe': {
      const t = ease(Math.min(1, p * 1.6))
      arm.position.x = rest.x + 0.12 * Math.sin(Math.PI * Math.min(1, p * 1.6))
      arm.rotation.y = 0.9 - 1.8 * t
      arm.rotation.z = 0.25 * Math.sin(Math.PI * Math.min(1, p * 1.6))
      break
    }
  }
}

// A pet's step: how far through its strides it gets for each tile it walks (radians, at its size), how fast (tiles a
// second) it has to be going to step fully, and how high a flying one hovers (tiles, over what floats do).
const PET_STRIDE = 8
const PET_MOVING_PACE = 1.5
const PET_HOVER = 0.45

// A pet, posed for what it is doing (see the pets' models in models/animals.ts): walking, each its own way (a straw golem
// waddles on its stubby legs, swinging its arms; a wolf pup trots, its tail wagging); hitting what it is after (a lunge,
// and the golem's arms swung forward in a punch, the pup's bite); the pup crouched low, waiting to dart in; being petted
// (squashing happily: the golem's arms up, the pup sat down wagging hard); and jumping in beside its owner, in an arc,
// growing as it comes.
export function posePet(kept: KeptCreature, pet: PetView, scale: number, now: number): void {
  const object = kept.object
  const gait = (kept.gait ??= { x: pet.x, y: pet.y, at: now, pace: 0, phase: 0 })
  const seconds = Math.min(0.25, Math.max(0, (now - gait.at) / 1000))
  const moved = Math.min(1, Math.hypot(pet.x - gait.x, pet.y - gait.y))
  gait.x = pet.x
  gait.y = pet.y
  gait.at = now
  const speed = seconds > 0 ? moved / seconds : 0
  gait.pace += (speed - gait.pace) * (1 - Math.exp(-seconds * 10))
  const walk = Math.min(1, gait.pace / PET_MOVING_PACE)
  gait.phase = (gait.phase + (moved / scale) * PET_STRIDE) % (Math.PI * 2)
  const phase = gait.phase
  const act = pet.act
  const ease = (t: number): number => t * t * (3 - 2 * t)
  const body = object.getObjectByName('body')
  if (!body) return
  // (Its own step instead of placeCreature's bob; one that flies hovers higher.)
  object.position.y = pet.flies ? object.position.y + PET_HOVER : 0
  body.position.set(0, 0, 0)
  body.rotation.set(0, 0, 0)
  body.scale.set(1, 1, 1)
  const petted = act?.k === 'petted' ? act.progress : undefined
  const hit = act?.k === 'attack' ? Math.sin(Math.PI * act.progress) : undefined
  if (act?.k === 'jump') {
    object.position.y += 0.7 * scale * Math.sin(Math.PI * act.progress)
    object.scale.setScalar(scale * (0.35 + 0.65 * ease(Math.min(1, act.progress * 1.5))))
  }
  if (hit !== undefined) {
    object.position.x += Math.cos(kept.angle) * 0.18 * scale * hit
    object.position.z += Math.sin(kept.angle) * 0.18 * scale * hit
  }
  if (petted !== undefined) {
    const squash = 0.06 * Math.sin(now * 0.02)
    body.scale.set(1 + squash, 1 - squash, 1 + squash)
  }
  const named = (name: string): THREE.Object3D | undefined => object.getObjectByName(name)
  if (pet.kind === 'straw-golem') {
    const step = Math.sin(phase) * walk
    body.rotation.x = 0.14 * step
    body.position.y = 0.03 * Math.abs(Math.cos(phase)) * walk
    const [legL, legR, armL, armR] = ['leg-l', 'leg-r', 'arm-l', 'arm-r'].map(named)
    if (legL) legL.rotation.z = 0.6 * step
    if (legR) legR.rotation.z = -0.6 * step
    for (const [arm, side] of [
      [armL, -1],
      [armR, 1],
    ] as const) {
      if (!arm) continue
      arm.rotation.set(0, 0, 0.5 * step * side)
      // A punch: both arms swung forward.
      if (hit !== undefined) arm.rotation.z = 1.4 * hit
      // Petted: arms up and out, waving.
      if (petted !== undefined) arm.rotation.x = side * (0.7 + 0.25 * Math.sin(now * 0.015))
    }
    if (hit !== undefined) body.rotation.z = -0.25 * hit
  } else if (pet.kind === 'pet-wolf') {
    const step = Math.sin(phase) * 0.7 * walk
    const [legFL, legFR, legBL, legBR, tail, head] = ['leg-fl', 'leg-fr', 'leg-bl', 'leg-br', 'tail', 'head'].map(named)
    for (const leg of [legFL, legBR]) if (leg) leg.rotation.z = step
    for (const leg of [legFR, legBL]) if (leg) leg.rotation.z = -step
    body.position.y = 0.02 * Math.abs(Math.cos(phase)) * walk
    if (tail) tail.rotation.set(0, Math.sin(now * (petted !== undefined ? 0.045 : 0.012)) * (petted !== undefined ? 0.75 : 0.35), 0)
    if (head) head.rotation.set(0, 0, 0)
    if (act?.k === 'crouch') {
      // Low and still, head down and tail low, ready to spring.
      body.position.y = -0.07
      body.rotation.z = -0.1
      if (head) head.rotation.z = -0.15
      if (tail) tail.rotation.z = 0.5
    }
    if (hit !== undefined && head) head.rotation.z = -0.45 * hit
    if (petted !== undefined) {
      // Sat down, looking up, its head tilting.
      body.rotation.z = 0.3
      body.position.y = -0.03
      for (const leg of [legBL, legBR]) if (leg) leg.rotation.z = 0.9
      if (head) head.rotation.set(0.2 * Math.sin(now * 0.008), 0, -0.25)
    }
  }
}

// What placeCreature needs of an animal or a monster (or a pet).
type CreatureLook = Pick<AnimalView & MonsterView, 'id' | 'x' | 'y' | 'facing' | 'hurt' | 'dying' | 'poisoned'>

// A new animal or monster's model, kept from frame to frame (see placeCreature).
export function keptCreature(object: THREE.Object3D, creature: CreatureLook): KeptCreature {
  object.rotation.order = 'YXZ'
  rememberMaterials(object)
  return { object, tint: '', angle: creature.facing, last: { x: creature.x, y: creature.y } }
}

// Stands an animal or monster's model where it is: turned smoothly towards where it faces, bobbing as it walks (or,
// `floats`, bobbing in the air), `scale` times the model's size, lit up red while it has just been hurt, and, killed,
// keeling over onto its side and in the last moment shrinking away (into its drops). Poisoned, it is drawn green.
export function placeCreature(kept: KeptCreature, creature: CreatureLook, scale: number, now: number, floats = false): void {
  const object = kept.object
  object.userData.spot = { x: creature.x, y: creature.y }
  const moving = Math.hypot(creature.x - kept.last.x, creature.y - kept.last.y) > 0.0005
  kept.last = { x: creature.x, y: creature.y }
  kept.angle += shortestTurn(kept.angle, creature.facing) * TURN_RATE
  object.rotation.y = -kept.angle
  const lift = floats ? 0.15 + 0.08 * Math.sin(now * 0.006 + creature.id) : moving ? Math.abs(Math.sin(now * 0.014 + creature.id)) * 0.05 : 0
  object.position.set(creature.x, lift, creature.y)
  const dying = creature.dying
  const fall = dying === undefined ? 0 : Math.min(1, dying / 0.6)
  object.rotation.x = (1 - (1 - fall) * (1 - fall)) * (Math.PI / 2)
  const shrink = dying !== undefined && dying > 0.75 ? Math.max(0.05, 1 - (dying - 0.75) / 0.25) : 1
  object.scale.setScalar(scale * shrink)
  const how: Tint = creature.hurt ? 'hurt' : creature.poisoned ? 'poison' : ''
  if (kept.tint !== how) {
    kept.tint = how
    tint(object, how)
  }
}

// Poses a deer (see `deer` in models/animals.ts) for how fast it is going, its legs straight, swinging from hip and shoulder:
// standing still; walking, a foot at a time, its head
// nodding with each step; or, going fast, running in bounds, forelegs and hind legs together, stretched out and
// sprung up off the ground, then gathered under it, its body rocking, head reaching forward and white tail raised.
// Walking blends into running as it speeds up. Replaces the bob placeCreature gives it.
function gaitDeer(kept: KeptCreature, deer: CreatureLook, scale: number, now: number): void {
  const object = kept.object
  const body = object.getObjectByName('body')
  if (!body) return
  const gait = (kept.gait ??= { x: deer.x, y: deer.y, at: now, pace: 0, phase: 0 })
  const seconds = Math.min(0.25, Math.max(0, (now - gait.at) / 1000))
  const moved = Math.min(1, Math.hypot(deer.x - gait.x, deer.y - gait.y))
  gait.x = deer.x
  gait.y = deer.y
  gait.at = now
  const speed = deer.dying === undefined && seconds > 0 ? moved / seconds : 0
  gait.pace += (speed - gait.pace) * (1 - Math.exp(-seconds * DEER_PACE_EASE))
  const amount = Math.min(1, gait.pace / DEER_MOVING_PACE)
  const t = Math.min(1, Math.max(0, (gait.pace - DEER_RUN_FROM) / (DEER_RUN_TO - DEER_RUN_FROM)))
  const run = t * t * (3 - 2 * t)
  const walk = 1 - run
  gait.phase = (gait.phase + (moved / scale) * (DEER_WALK_STRIDE * walk + DEER_RUN_STRIDE * run)) % (Math.PI * 2)
  const phase = gait.phase
  const swing = (DEER_WALK_SWING * walk + DEER_RUN_SWING * run) * amount
  for (const leg of DEER_LEGS) {
    const hip = body.getObjectByName(leg.name)
    if (!hip) continue
    const at = phase + Math.PI * 2 * (leg.walk * walk + leg.run * run)
    hip.rotation.z = Math.sin(at) * swing
  }
  // Walking, a little rise with each step; running, sprung up as its legs stretch out, and rocking as they gather in.
  const rise = 0.015 * walk * amount * Math.abs(Math.cos(phase * 2)) + 0.12 * run * amount * Math.max(0, Math.sin(phase))
  body.position.y = 0.66 + rise
  body.rotation.z = 0.1 * run * amount * Math.cos(phase)
  object.position.y = 0
  const head = body.getObjectByName('head')
  if (head) head.rotation.z = -0.07 * walk * amount * Math.sin(phase * 2) - (0.25 + 0.08 * Math.sin(phase)) * run * amount
  const tail = body.getObjectByName('tail')
  if (tail) tail.rotation.z = -1.5 * run * amount
}

// Walks one on many legs (a spider, a scarab: its legs pivots named `leg-<l|r>-<i>`, front first, `legs` a side) for
// how fast it is going: its legs in two sets, every other one, a side's front leg with the other side's second, and so
// on, one set stepping while the other stands, each leg swinging forward about its hip lifted, and back down on the
// ground; standing still, its legs still. Replaces the bob placeCreature gives it.
function gaitCrawler(kept: KeptCreature, crawler: CreatureLook, scale: number, now: number, legs: number): void {
  const gait = (kept.gait ??= { x: crawler.x, y: crawler.y, at: now, pace: 0, phase: 0 })
  const seconds = Math.min(0.25, Math.max(0, (now - gait.at) / 1000))
  const moved = Math.min(1, Math.hypot(crawler.x - gait.x, crawler.y - gait.y))
  gait.x = crawler.x
  gait.y = crawler.y
  gait.at = now
  const speed = crawler.dying === undefined && seconds > 0 ? moved / seconds : 0
  gait.pace += (speed - gait.pace) * (1 - Math.exp(-seconds * DEER_PACE_EASE))
  const amount = Math.min(1, gait.pace / CRAWLER_MOVING_PACE)
  gait.phase = (gait.phase + (moved / scale) * CRAWLER_STRIDE) % (Math.PI * 2)
  kept.object.position.y = 0
  for (const [side, toward] of [
    ['l', -1],
    ['r', 1],
  ] as const) {
    for (let i = 0; i < legs; i++) {
      const leg = kept.object.getObjectByName(`leg-${side}-${i}`)
      if (!leg) continue
      const at = gait.phase + ((i + (side === 'r' ? 1 : 0)) % 2) * Math.PI
      // Its foot forward of where it stands by -cos (so going forward while sin is above 0, when it is lifted).
      leg.rotation.y = toward * -Math.cos(at) * CRAWLER_SWING * amount
      leg.rotation.x = -toward * Math.max(0, Math.sin(at)) * CRAWLER_LIFT * amount
    }
  }
}

// A hunter biting (a wolf, a scarab): it lunges forward and back, dipping its head down into the bite as it goes; and
// before that, drawing back for it (its windup), its head raised.
function poseBite(kept: KeptCreature, animal: AnimalView, scale: number): void {
  const object = kept.object
  if (animal.act?.k === 'windup' && animal.dying === undefined) {
    const back = Math.min(1, animal.act.progress * 1.5)
    object.position.x -= Math.cos(kept.angle) * BITE_LUNGE * 0.5 * scale * back
    object.position.z -= Math.sin(kept.angle) * BITE_LUNGE * 0.5 * scale * back
    object.rotation.z = BITE_DIP * 0.6 * back
    return
  }
  if (animal.bite === undefined || animal.dying !== undefined) {
    object.rotation.z = 0
    return
  }
  const lunge = Math.sin(Math.PI * Math.min(1, animal.bite))
  object.position.x += Math.cos(kept.angle) * BITE_LUNGE * scale * lunge
  object.position.z += Math.sin(kept.angle) * BITE_LUNGE * scale * lunge
  object.rotation.z = -BITE_DIP * lunge
}

// A scarab curling up to roll: its legs drawn in, rearing back and shaking; rolling, its legs in out of sight and its
// body tumbling over and over the way it goes, lifted (ROLL_LIFT) so it does not go through the ground; else as it is.
function poseRoller(kept: KeptCreature, roller: AnimalView, now: number): void {
  const body = kept.object.getObjectByName('body')
  if (!body) return
  const act = roller.act
  const tuck = act?.k === 'roll' ? 1 : act?.k === 'curl' ? Math.min(1, act.progress * 2) : 0
  for (const child of kept.object.children) {
    if (!child.name.startsWith('leg-')) continue
    child.scale.setScalar(1 - 0.7 * tuck)
    child.visible = tuck < 1
  }
  const base = (body.userData.base ??= body.position.clone()) as THREE.Vector3
  body.rotation.z = act?.k === 'roll' ? -((now * ROLL_SPIN) % (Math.PI * 2)) : 0.35 * tuck
  body.position.x = base.x + (act?.k === 'curl' ? Math.sin(now * 0.09) * 0.015 : 0)
  body.position.y = base.y + (act?.k === 'roll' ? ROLL_LIFT : 0)
}

// The smallest turn from one angle to another, between -π and π.
export function shortestTurn(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2)
  return turn > Math.PI ? turn - Math.PI * 2 : turn < -Math.PI ? turn + Math.PI * 2 : turn
}

// How big an animal's model is drawn: its size in the data, a baby's smaller, a male's bigger (see MALE_SCALE).
export function animalScale(animal: AnimalView): number {
  return (animal.size / (ANIMAL_MODEL_SIZE[animal.kind] ?? 1)) * (animal.baby ? BABY_SCALE : 1) * (animal.male ? (MALE_SCALE[animal.kind] ?? 1) : 1)
}

// An animal posed for how it goes and what it is doing: a deer's legs at a walk or a run, a crawler's many legs, a
// scarab curled up or rolling, and a bite.
export function poseAnimal(kept: KeptCreature, animal: AnimalView, scale: number, now: number): void {
  if (animal.kind === 'deer') gaitDeer(kept, animal, scale, now)
  const legs = CRAWLERS[animal.kind]
  if (legs !== undefined) gaitCrawler(kept, animal, scale, now, legs)
  if (animal.kind === 'scarab') poseRoller(kept, animal, now)
  poseBite(kept, animal, scale)
}

// A monster posed for what it is doing (its model's named parts moved: see models/monsters.ts), `scale` times its
// model's size.
export function poseMonster(kept: KeptCreature, monster: MonsterView, scale: number, now: number): void {
  // A dust elemental whirls, faster as it gathers a twister.
  const swirl = kept.object.getObjectByName('swirl')
  if (swirl) swirl.rotation.y = (now * (monster.act?.k === 'aim' ? 0.03 : 0.012)) % (Math.PI * 2)
  if (monster.kind === 'bee' || monster.kind === 'queen-bee') {
    const wings = (kept.object.userData.wings ??= kept.object.getObjectsByProperty('name', 'wing')) as THREE.Object3D[]
    wings.forEach((wing, i) => (wing.rotation.x = (i === 0 ? -1 : 1) * (0.2 + 0.6 * Math.abs(Math.sin(now * 0.09 + monster.id)))))
  }
  // What it is doing: a skeleton raising its sword up and back to swing, or crouching low with its sword drawn back
  // and its eyes ablaze to charge, leaning hard into the dash; an archer's arrow on the string; the lich's staff
  // raised, its crystal glowing brighter as the spell comes: held high overhead for icicles (they come down from
  // above), levelled at the player for shards (it faces the player as it casts), lifted a little for the rest.
  const object = kept.object
  const act = monster.act
  const arm = object.getObjectByName('weapon-arm')
  const body = object.getObjectByName('body')
  if (arm && body) poseSkeleton(body, arm, object.getObjectByName('fury'), act, now)
  const nocked = object.getObjectByName('nocked')
  if (nocked) nocked.visible = act?.k === 'aim'
  const spearArm = object.getObjectByName('spear-arm')
  if (spearArm) poseSpearArm(spearArm, act)
  // A goblin's blow: a lurch forward into it, as a mummy's.
  if (spearArm && act?.k === 'swipe') {
    const lurch = Math.sin(Math.PI * Math.min(1, act.progress)) * MUMMY_LURCH * scale
    object.position.x += Math.cos(kept.angle) * lurch
    object.position.z += Math.sin(kept.angle) * lurch
  }
  if (monster.kind === 'mummy') {
    poseMummyArms(object, act)
    // Its blow: a lurch forward into it.
    if (act?.k === 'swipe') {
      const lurch = Math.sin(Math.PI * Math.min(1, act.progress)) * MUMMY_LURCH * scale
      object.position.x += Math.cos(kept.angle) * lurch
      object.position.z += Math.sin(kept.angle) * lurch
    }
  }
  // The golem: posed for its attack, and up in the air in a leap.
  if (monster.kind === 'golem') object.position.y += poseGolem(object, act, now)
  const staff = object.getObjectByName('staff')
  const glow = object.getObjectByName('glow')
  if (staff) {
    const spell = act?.k === 'cast' ? act.spell : undefined
    const rise = act?.k === 'cast' ? Math.min(1, act.progress * 3) : 0
    const lift = spell === 'icicles' ? STAFF_HIGH : spell === 'shards' ? STAFF_LEVELLED_LIFT : STAFF_LIFT
    staff.position.y = (staff.userData.baseY ?? 0) + lift * rise
    staff.rotation.z = spell === 'shards' ? -STAFF_LEVEL * rise : 0
  }
  if (glow) {
    glow.visible = act?.k === 'cast'
    if (act?.k === 'cast') glow.scale.setScalar(0.35 + 0.35 * act.progress + 0.05 * Math.sin(now * 0.03))
  }
}
