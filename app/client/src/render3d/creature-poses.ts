import * as THREE from 'three'
import { smooth } from '@factory/shared'
import type { AnimalView, MonsterView, PetView } from './frame.ts'
import { bakeMoving } from './bake.ts'
import * as models from './models.ts'
import { ANIMAL_MODELS, MONSTER_MODELS } from './creature-looks.ts'
import { rememberMaterials, tint, type Tint } from './tints.ts'

// The animals', monsters' and pets' models as they are drawn: each kind's model made and baked once and copied for
// each one (see bakeMoving), set where it is and turned the way it goes, sized, and posed for what it is doing (its
// gait, a bite, a roll, a skeleton's swing, the golem's stomp...), from the CreatureView each frame hands it.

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

// How the models' natural sizes (in tiles) compare with the animals' sizes in their files in data/creatures/mobs.
const ANIMAL_MODEL_SIZE: Readonly<Record<string, number>> = { cow: 1, chicken: 0.55, deer: 1, wolf: 0.9, scarab: 0.75 }
// The same for the monsters' models.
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
const MALE_SCALE: Readonly<Record<string, number>> = { cow: 1.08, deer: 1.06, wolf: 1.14, chicken: 1.05, scarab: 1.08 }

// How a deer walks and runs (see gaitDeer): how far through a stride each tile (of its own size) takes it walking and
// running; the pace (tiles a second) by which it is fully striding, and between which it goes from walking to running;
// and how far its legs swing either way walking and running (radians).
const DEER_WALK_STRIDE = 4.5
const DEER_RUN_STRIDE = 1.4
const DEER_MOVING_PACE = 0.5
const DEER_RUN_FROM = 3
const DEER_RUN_TO = 5.5
const DEER_WALK_SWING = 0.35
const DEER_RUN_SWING = 0.8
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
// A creature's gait as kept from frame to frame (see paceOf): where it was and when, how fast it has been going (tiles a
// second, smoothed), and how far through its strides it is (radians: 2π is a whole stride, a step with each foot).
type Gait = { x: number; y: number; at: number; pace: number; phase: number }
// How quickly an animal's pace eases to how fast it is going (per second).
const PACE_EASE = 6
// What walks on many legs (see gaitCrawler), and how many it has a side.
const CRAWLERS: Readonly<Record<string, number>> = { scarab: 3 }
// A crawler's step: how far through its strides it gets for each tile it walks (radians, at its model's size), how far
// each leg swings forward and back about its hip and is lifted as it swings forward (radians), and how fast (tiles a
// second) it has to be going to step fully (slower, its steps are smaller).
const CRAWLER_STRIDE = 10
const CRAWLER_SWING = 0.35
const CRAWLER_LIFT = 0.4
const CRAWLER_MOVING_PACE = 0.6
// How far a rolling scarab's body is raised (model units), so its shell tumbling over clears the ground.
const ROLL_LIFT = 0.12
// The golem (see poseGolem): how far its arms hang forward from straight down standing (radians).
const GOLEM_ARM_REST = 0.2
// How high it raises its leg to stomp (radians, forward from straight down).
const GOLEM_LEG_UP = 1.15
// How far its arms spread out to its sides as its laser fires (radians), and how much bigger its core glows then.
const GOLEM_LASER_SPREAD = 0.9
const GOLEM_CORE_BLAZE = 0.06
// How far a mummy's arms turn up from straight out (radians): raised for a slam, and brought down past level.
const MUMMY_ARMS_UP = 2.2
const MUMMY_ARMS_DOWN = -0.6
// A mummy's plain blow: how far its arms flick up before they chop down (radians). And how far it, or a goblin, lurches
// into its blow (model units).
const MUMMY_SWIPE_UP = 0.6
// A goblin's plain blow: how far to its side its spear is drawn before it is swung across (radians), and how far back
// (model units).
const SPEAR_ASIDE = 0.9
const SPEAR_BACK = 0.08
const BLOW_LURCH = 0.16
// A hunter's bite (a wolf, a scarab), or a bull's butt: how far it draws back for it (model units), its head raised
// (radians), and how far it then lunges forward and dips its head into it.
const BITE_BACK = 0.11
const BITE_RAISE = 0.13
const BITE_LUNGE = 0.22
const BITE_DIP = 0.22
// How fast a rolling scarab tumbles over (radians a millisecond).
const ROLL_SPIN = 0.03

export function monsterModel(kind: string): THREE.Group {
  return (MONSTER_MODELS[kind] ?? models.skeleton)()
}

// The models of animals and monsters (and of what flies), made and baked (see bakeMoving: a few meshes each, where they are made of many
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

// A skeleton's pose for what it is doing (see `skeleton` in models/monsters.ts): raising its sword up and back over its
// shoulder to swing, shaking just before it comes round; crouched low and leaning in, the sword drawn back at its side,
// eyes ablaze and trembling, to charge; leaning hard into the dash with the sword thrust out; else standing.
function poseSkeleton(body: THREE.Object3D, arm: THREE.Object3D, fury: THREE.Object3D | undefined, act: MonsterView['act'], now: number): void {
  body.rotation.set(0, 0, 0)
  body.position.set(0, 0, 0)
  arm.rotation.set(0, 0, 0)
  arm.position.x = 0.02
  if (fury) fury.visible = false
  if (!act) return
  if (act.k === 'swing') {
    const t = smooth(Math.min(1, act.progress / 0.7))
    const shake = act.progress > 0.8 ? 0.06 * Math.sin(now * 0.08) : 0
    arm.rotation.set(0, -1.7 * t, 0.9 * t + shake)
    body.rotation.y = -0.35 * t
    return
  }
  if (act.k === 'charge' || act.k === 'dash') {
    const dashing = act.k === 'dash'
    const t = dashing ? 1 : smooth(Math.min(1, act.progress / 0.5))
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

// A mummy's arms: raised up over its head as it winds up a slam (`slam`), then brought down hard in front of it, a
// little past level, and back (`smash`); for a plain blow, raised a little as it winds up (`jab`), then chopped down,
// and back (`swipe`); else held straight out in front.
function poseMummyArms(object: THREE.Object3D, act: MonsterView['act']): void {
  const p = Math.min(1, Math.max(0, act?.progress ?? 0))
  let lift = 0
  if (act?.k === 'slam') lift = MUMMY_ARMS_UP * (1 - (1 - p) ** 3)
  if (act?.k === 'jab') lift = MUMMY_SWIPE_UP * (1 - (1 - p) ** 2)
  if (act?.k === 'smash') lift = p < 0.3 ? MUMMY_ARMS_UP + (MUMMY_ARMS_DOWN - MUMMY_ARMS_UP) * (p / 0.3) : MUMMY_ARMS_DOWN * (1 - (p - 0.3) / 0.7)
  if (act?.k === 'swipe') lift = p < 0.3 ? MUMMY_SWIPE_UP + (MUMMY_ARMS_DOWN - MUMMY_SWIPE_UP) * (p / 0.3) : MUMMY_ARMS_DOWN * (1 - (p - 0.3) / 0.7)
  for (const name of ['arm-l', 'arm-r']) {
    const arm = object.getObjectByName(name)
    if (arm) arm.rotation.z = lift
  }
}

// The golem's pose (see `golem` in models/monsters.ts) for what it is doing, `progress` 0 to 1 through it; gives how
// high it is off the ground (tiles):
// - gravel: crouched and leaning in, its right arm drawn back low and then dragged forward through the ground,
//   scooping; flung: thrown forward and up, then back to standing;
// - stomp: its right leg raised high in front, leaning back from it, its arms out for balance, shaking at the top;
//   quake: the leg stamped down, slumped into it, then trembling as the ground splits, and up again;
// - launch: a boulder in its right fist, drawn back, the body turned with it, trembling; launched: the arm thrust
//   straight out as it throws, then drawn back again with another boulder for the next;
// - laser: leaning back, its arms spreading out to its sides, its core swelling a little (GOLEM_CORE_BLAZE);
//   lasing: leaning into it, arms out, its core blazing and flickering as the beam fires (it faces the beam: see monsters.ts);
// - rockfall: both fists raised overhead, shaking; smash: both brought down in front, leaning into it.
// Otherwise standing, its arms hanging a little forward (GOLEM_ARM_REST).
function poseGolem(object: THREE.Object3D, act: MonsterView['act'], now: number): number {
  const body = object.getObjectByName('body')
  const left = object.getObjectByName('arm-l')
  const right = object.getObjectByName('arm-r')
  const fist = object.getObjectByName('fist')
  const leg = object.getObjectByName('leg-r')
  const held = object.getObjectByName('held-boulder')
  const core = object.getObjectByName('core')
  if (!body || !left || !right || !fist || !leg) return 0
  core?.scale.setScalar(1)
  if (held) held.visible = act?.k === 'launch' || (act?.k === 'launched' && act.progress > 0.45)
  body.rotation.set(0, 0, 0)
  body.position.set(0, 0, 0)
  left.rotation.set(0, 0, GOLEM_ARM_REST)
  right.rotation.set(0, 0, GOLEM_ARM_REST)
  leg.rotation.set(0, 0, 0)
  fist.visible = true
  if (!act) return 0
  const p = Math.min(1, Math.max(0, act.progress))
  const shake = (from: number): number => (p > from ? 0.05 * Math.sin(now * 0.08) : 0)
  // From `up` down to `down` over the first quarter, then back to standing.
  const slam = (up: number, down: number): number => (p < 0.25 ? up + (down - up) * (p / 0.25) : down + (GOLEM_ARM_REST - down) * ((p - 0.25) / 0.75))
  const lean = (amount: number): number => amount * Math.sin(Math.PI * Math.min(1, p * 1.3))
  switch (act.k) {
    case 'gravel': {
      // Drawn back low over the first half, then dragged forward through the ground, scooping, leaning in all the
      // while.
      const down = smooth(Math.min(1, p / 0.5))
      const drag = smooth(Math.max(0, (p - 0.5) / 0.5))
      body.position.y = -0.07 * down
      body.rotation.z = -0.35 * down
      right.rotation.z = GOLEM_ARM_REST + (-0.7 - GOLEM_ARM_REST) * down + 1.1 * drag
      left.rotation.z = GOLEM_ARM_REST + 0.25 * down
      return 0
    }
    case 'flung': {
      // Thrown forward and up at once, then back to standing over the rest.
      const back = smooth(Math.max(0, (p - 0.25) / 0.75))
      const up = smooth(Math.min(1, p / 0.25))
      right.rotation.z = 0.4 + (2.2 - 0.4) * up * (1 - back) + (GOLEM_ARM_REST - 0.4) * back
      body.rotation.z = -0.35 * (1 - up) + 0.1 * up * (1 - back)
      body.position.y = -0.07 * (1 - up)
      return 0
    }
    case 'stomp': {
      const t = smooth(Math.min(1, p / 0.7))
      leg.rotation.z = GOLEM_LEG_UP * t + shake(0.7)
      body.rotation.z = 0.16 * t
      left.rotation.x = 0.5 * t
      right.rotation.x = -0.5 * t
      return 0
    }
    case 'quake': {
      // Down within the first tenth; slumped and trembling; then up again over the last quarter.
      const down = Math.min(1, p / 0.1)
      const back = smooth(Math.max(0, (p - 0.75) / 0.25))
      leg.rotation.z = GOLEM_LEG_UP * (1 - down)
      body.rotation.z = 0.16 * (1 - down) - 0.22 * down * (1 - back)
      body.position.y = -0.06 * down * (1 - back)
      body.position.x = 0.012 * Math.sin(now * 0.09) * down * (1 - back)
      left.rotation.x = 0.5 * (1 - back)
      right.rotation.x = -0.5 * (1 - back)
      return 0
    }
    case 'launch': {
      const t = smooth(p)
      right.rotation.z = GOLEM_ARM_REST + (-0.9 - GOLEM_ARM_REST) * t
      body.rotation.y = 0.35 * t
      body.position.x = 0.012 * Math.sin(now * 0.09) * t
      return 0
    }
    case 'launched': {
      // Thrust out at once, then drawn back again over the rest.
      const back = smooth(Math.max(0, (p - 0.2) / 0.8))
      right.rotation.z = Math.PI / 2 + (-0.9 - Math.PI / 2) * back
      body.rotation.y = -0.15 + 0.5 * back
      return 0
    }
    case 'laser': {
      const t = smooth(p)
      body.rotation.z = 0.15 * t
      left.rotation.x = GOLEM_LASER_SPREAD * t
      right.rotation.x = -GOLEM_LASER_SPREAD * t
      core?.scale.setScalar(1 + GOLEM_CORE_BLAZE * t + 0.4 * shake(0.6))
      return 0
    }
    case 'lasing': {
      // Thrown forward into the beam as it fires, and held there, trembling.
      const into = smooth(Math.min(1, p / 0.08))
      body.rotation.z = 0.15 - 0.27 * into + 0.01 * Math.sin(now * 0.06)
      body.position.y = -0.03 * into
      left.rotation.x = GOLEM_LASER_SPREAD
      right.rotation.x = -GOLEM_LASER_SPREAD
      core?.scale.setScalar(1 + GOLEM_CORE_BLAZE + 0.02 * Math.sin(now * 0.05))
      return 0
    }
    case 'rockfall': {
      const t = smooth(Math.min(1, p / 0.7))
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

// A goblin's spear arm (see `goblin` in models/monsters.ts), from where it rests (the spear levelled low, forward):
// drawn back to its side for a blow, then swung across in front of it; or raised up and back to throw, then flung
// forward.
function poseSpearArm(arm: THREE.Object3D, act: MonsterView['act']): void {
  const rest = (arm.userData.rest ??= { x: arm.position.x, y: arm.position.y }) as { x: number; y: number }
  arm.position.set(rest.x, rest.y, arm.position.z)
  arm.rotation.set(0, 0, 0)
  if (!act) return
  const p = Math.min(1, Math.max(0, act.progress))
  switch (act.k) {
    case 'jab':
      arm.position.x = rest.x - SPEAR_BACK * smooth(p)
      arm.rotation.y = SPEAR_ASIDE * smooth(p)
      break
    case 'throw': {
      const t = smooth(p)
      arm.position.set(rest.x - 0.12 * t, rest.y + 0.16 * t, arm.position.z)
      arm.rotation.z = 0.55 * t
      break
    }
    case 'hurl':
      arm.position.set(rest.x - 0.12 + 0.32 * smooth(p), rest.y + 0.16 * (1 - p), arm.position.z)
      arm.rotation.z = 0.55 * (1 - p) - 0.2 * Math.sin(Math.PI * p)
      break
    // A goblin's blow landing: the spear swung across in front of it, from one side to the other, and back to rest.
    case 'swipe': {
      const across = Math.min(1, p * 1.8)
      const back = smooth(Math.max(0, (p - 1 / 1.8) / (1 - 1 / 1.8)))
      arm.position.x = rest.x - SPEAR_BACK * (1 - across) + 0.12 * Math.sin(Math.PI * across)
      arm.rotation.y = SPEAR_ASIDE * (1 - 2 * smooth(across)) * (1 - back)
      arm.rotation.z = 0.25 * Math.sin(Math.PI * across)
      break
    }
  }
}

// A pet's step: how far through its strides it gets for each tile it walks (radians, at its size), how fast (tiles a
// second) it has to be going to step fully, and how high a flying one hovers (tiles, over what floats do).
const PET_STRIDE = 8
const PET_MOVING_PACE = 1.5
const PET_HOVER = 0.45
// How quickly a pet's pace eases to how fast it is going (per second).
const PET_PACE_EASE = 10

// A pet, posed for what it is doing (see the pets' models in models/animals.ts): walking, each its own way (a straw golem
// waddles on its stubby legs, swinging its arms; a wolf pup trots, its tail wagging); hitting what it is after (a lunge,
// and the golem's arms swung forward in a punch, the pup's bite); the pup crouched low, waiting to dart in; being petted
// (squashing happily: the golem's arms up, the pup sat down wagging hard); and jumping in beside its owner, in an arc,
// growing as it comes.
export function posePet(kept: KeptCreature, pet: PetView, scale: number, now: number): void {
  const object = kept.object
  const { gait, moved } = paceOf(kept, pet, now, PET_PACE_EASE)
  const walk = Math.min(1, gait.pace / PET_MOVING_PACE)
  gait.phase = (gait.phase + (moved / scale) * PET_STRIDE) % (Math.PI * 2)
  const phase = gait.phase
  const act = pet.act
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
    object.scale.setScalar(scale * (0.35 + 0.65 * smooth(Math.min(1, act.progress * 1.5))))
  }
  if (hit !== undefined) {
    moveForward(kept, 0.18 * scale * hit)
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

// Moves a creature, as drawn, `by` tiles the way it is turned (a lunge into a blow; back, below 0).
function moveForward(kept: KeptCreature, by: number): void {
  kept.object.position.x += Math.cos(kept.angle) * by
  kept.object.position.z += Math.sin(kept.angle) * by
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

// Notes how far a creature has moved since the last frame (tiles), its pace easing to how fast that is (by `easing` a
// second; to a stop as it dies). Its strides go on from there (`phase`): each kind's own.
function paceOf(kept: KeptCreature, creature: { x: number; y: number; dying?: number }, now: number, easing: number): { gait: Gait; moved: number } {
  const gait = (kept.gait ??= { x: creature.x, y: creature.y, at: now, pace: 0, phase: 0 })
  const seconds = Math.min(0.25, Math.max(0, (now - gait.at) / 1000))
  const moved = Math.min(1, Math.hypot(creature.x - gait.x, creature.y - gait.y))
  gait.x = creature.x
  gait.y = creature.y
  gait.at = now
  const speed = creature.dying === undefined && seconds > 0 ? moved / seconds : 0
  gait.pace += (speed - gait.pace) * (1 - Math.exp(-seconds * easing))
  return { gait, moved }
}

// Poses a deer (see `deer` in models/animals.ts) for how fast it is going, its legs straight, swinging from hip and
// shoulder: standing still; walking, a foot at a time, its head nodding with each step; or, going fast, running in
// bounds, forelegs and hind legs together, stretched out and sprung up off the ground, then gathered under it, its body
// rocking, head reaching forward and white tail raised. Walking blends into running as it speeds up. Replaces the bob
// placeCreature gives it.
function gaitDeer(kept: KeptCreature, deer: CreatureLook, scale: number, now: number): void {
  const object = kept.object
  const body = object.getObjectByName('body')
  if (!body) return
  const { gait, moved } = paceOf(kept, deer, now, PACE_EASE)
  const amount = Math.min(1, gait.pace / DEER_MOVING_PACE)
  const t = Math.min(1, Math.max(0, (gait.pace - DEER_RUN_FROM) / (DEER_RUN_TO - DEER_RUN_FROM)))
  const run = smooth(t)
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

// Walks one on many legs (a scarab: its legs pivots named `leg-<l|r>-<i>`, front first, `legs` a side) for
// how fast it is going: its legs in two sets, every other one, a side's front leg with the other side's second, and so
// on, one set stepping while the other stands, each leg swinging forward about its hip lifted, and back down on the
// ground; standing still, its legs still. Replaces the bob placeCreature gives it.
function gaitCrawler(kept: KeptCreature, crawler: CreatureLook, scale: number, now: number, legs: number): void {
  const { gait, moved } = paceOf(kept, crawler, now, PACE_EASE)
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

// A hunter biting (a wolf, a scarab), or an angry bull butting: drawing back for it (its windup), its head raised; then
// it lunges forward from there, dipping its head down into the bite as it goes, and back.
function poseBite(kept: KeptCreature, animal: AnimalView, scale: number): void {
  const object = kept.object
  if (animal.act?.k === 'windup' && animal.dying === undefined) {
    const back = Math.min(1, animal.act.progress * 1.5)
    moveForward(kept, -BITE_BACK * scale * back)
    object.rotation.z = BITE_RAISE * back
    return
  }
  if (animal.bite === undefined || animal.dying !== undefined) {
    object.rotation.z = 0
    return
  }
  const p = Math.min(1, animal.bite)
  const lunge = Math.sin(Math.PI * p)
  const back = Math.max(0, 1 - p * 4)
  moveForward(kept, (BITE_LUNGE * lunge - BITE_BACK * back) * scale)
  object.rotation.z = BITE_RAISE * back - BITE_DIP * lunge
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
  if (monster.kind === 'mummy') poseMummyArms(object, act)
  // A goblin's or a mummy's blow: a lurch forward into it.
  if ((spearArm || monster.kind === 'mummy') && act?.k === 'swipe') moveForward(kept, Math.sin(Math.PI * Math.min(1, act.progress)) * BLOW_LURCH * scale)
  // The golem: posed for its attack.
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
