import * as THREE from 'three'
import { getItem, smooth, type ItemId } from '@factory/shared'
import { CAST_WIND, SPIN_ARM, STRIKE_DOWN, SWING_ROUND, type PlayerView } from './frame.ts'
import { unbake } from './bake.ts'
import * as models from './models.ts'
import { Label } from './paint.ts'
import { tint, rememberMaterials } from './tints.ts'
import { itemMaterial } from './item-pictures.ts'
import { type KeptCreature, shortestTurn, TURN_RATE } from './creature-poses.ts'

// The players' models as they are drawn: dressed in what they wear and holding what they hold, walking (legs and
// arms swinging, a lean into the stride), turned, lying in a bed, and their arms posed for what they are doing
// (a swing, a thrust, a bow drawn, a charge held, carrying, petting), from the PlayerView each frame hands it.

// How a walking player moves (see `stride`): how far through a stride each tile walked takes them (in radians: 2π is
// a whole stride, a step with each foot), how far their legs swing either way from the hip, how far a knee bends as
// its foot comes forward, how far their arms swing (radians), how far they lean into it and twist with each step, and
// how much of the way they ease in or out each frame as the player starts or stops walking.
const STRIDE_PER_TILE = 2.3
const LEG_SWING = 0.62
const KNEE_BEND = 0.9
const ARM_SWING = 0.55
// Lying in a bed: how far (tiles) a player is moved along it from their feet, so they lie down the middle of it, and how
// far their back is behind them (what they are lifted by, on top of the bed, flat on their back).
const LIE_SHIFT = 0.5
const LIE_BACK = 0.12
// Sitting in a seat: how far (tiles) a player sits back from its middle, towards its back; and half a thigh's thickness
// (tiles), which rests on the seat.
const SIT_BACK = 0.05
const THIGH_HALF = 0.04
const STRIDE_LEAN = 0.12
const STRIDE_TWIST = 0.14
const STRIDE_EASE = 0.15
// Attacking: how far the shoulders turn into a swing, a thrust or a jab, back as it is drawn and round as it comes
// (radians), and how far the body leans into it (radians).
const SWING_TWIST = 0.5
const THRUST_TWIST = 0.4
const ATTACK_LEAN = 0.2
// How a weapon or tool is held, turned in the fist from pointing straight on along the arm (radians): at rest, raised
// forward and up (a spear more upright, it being long), and while attacking, nearly along the arm, a little raised.
const REST_GRIP = 1.55
const SPEAR_GRIP = 2.0
const SWING_GRIP = 0.35
// How far forward the arm holding something is held at rest (radians from hanging straight down).
const CARRY_ARM = 0.6
// Fishing: how far a rod bends toward its line at the most (radians, from its grip to its tip, spread over its joints
// more toward the tip: see `bendRod`), and how far the arms (and the rod) turn to the side the line is pulled to.
const ROD_BEND = 2
const SIDE_TURN = 0.6

// Bends a fishing rod held (see `heldModel`) toward its line, `amount` (0 straight to 1 bent as far as it goes): its
// joints (`rod-bend-1` up to its tip) each a share of ROD_BEND, a bigger share the nearer the tip. Anything else held
// has no joints, and is left as it is.
function bendRod(held: THREE.Object3D | undefined, amount: number): void {
  if (!held) return
  const joints: THREE.Object3D[] = []
  for (let joint = held.getObjectByName('rod-bend-1'), i = 2; joint; joint = held.getObjectByName(`rod-bend-${i++}`)) joints.push(joint)
  const shares = (joints.length * (joints.length + 1)) / 2
  joints.forEach((joint, i) => (joint.rotation.z = (-ROD_BEND * amount * (i + 1)) / shares))
}

// A player's: the same, the name over them, how far through a stride they are and how much they are striding (their
// arms swing as they walk), and what they wear and hold (put on, and in hand, when it changes).
// `last` is on the deck of the boat they were aboard (`aboard`), if they were on one.
export type KeptPlayer = Omit<KeptCreature, 'tint'> & {
  hurt: boolean
  name: Label
  walk: number
  stride: number
  dressed: string
  holding: string
  aboard?: number
  // How they were last posed (see `easePose`): doing what, how far through it, and each of JOINTS as it was drawn.
  posed: { key: string; progress: number; tool: boolean; joints: number[]; from?: number[]; since: number; at: number }
}

export const unposed = (): KeptPlayer['posed'] => ({ key: '', progress: 0, tool: false, joints: [], since: 0, at: 0 })

// Going from one pose to another (a swing after a step, the next hit of a combo, back to rest), the joints it moves are
// eased over from how they were, this long (milliseconds), rather than jumping there. A tool's swing starts at once.
const EASE_MS = 70
const JOINTS = [
  ['', 'rotation', 'y'],
  ['body', 'rotation', 'y'],
  ['body', 'rotation', 'z'],
  ['arm-left', 'rotation', 'y'],
  ['arm-left', 'position', 'x'],
  ['arm-left-pitch', 'rotation', 'z'],
  ['arm-right', 'rotation', 'y'],
  ['arm-right', 'position', 'x'],
  ['arm-right-pitch', 'rotation', 'z'],
  ['hand-right', 'rotation', 'y'],
  ['hand-right', 'rotation', 'z'],
  ['leg-left', 'rotation', 'z'],
  ['leg-right', 'rotation', 'z'],
  ['knee-left', 'rotation', 'z'],
  ['knee-right', 'rotation', 'z'],
] as const
const HITS: ReadonlySet<string> = new Set(['swing', 'thrust', 'strike'])

function easePose({ object, posed }: KeptPlayer, { pose }: PlayerView, now: number): void {
  const key = pose ? `${pose.kind}${'left' in pose && pose.left ? ' left' : ''}` : ''
  const progress = pose?.progress ?? 0
  const tool = pose !== undefined && HITS.has(pose.kind) && !('body' in pose && pose.body)
  // (The same again from its start: the next hit.)
  const next = pose !== undefined && HITS.has(pose.kind) && progress < posed.progress - 0.2
  if ((key !== posed.key || next) && posed.joints.length > 0) {
    posed.from = tool || posed.tool ? undefined : [...posed.joints]
    // (From when they were last drawn: it has changed since then.)
    posed.since = posed.at
  }
  Object.assign(posed, { key, progress, tool, at: now })
  const t = (now - posed.since) / EASE_MS
  if (t >= 1) posed.from = undefined
  JOINTS.forEach(([name, how, axis], i) => {
    const joint = name === '' ? object : object.getObjectByName(name)
    if (!joint) return
    const to = joint[how][axis]
    const from = posed.from?.[i]
    if (from !== undefined) joint[how][axis] = to - (how === 'rotation' ? shortestTurn(from, to) : to - from) * (1 - smooth(t))
    posed.joints[i] = joint[how][axis]
  })
}

// Whether a held item is a bow (held in the left hand, its string drawn back with the right).
function isBow(key: string): boolean {
  return key === 'bow' || key === 'bone-longbow'
}

// Poses the arms for what the player is doing (see PlayerPose): at rest they swing as it walks (`stride`), held a
// little forward with something in hand; attacking, they follow the attack's path.
export function poseArms(object: THREE.Object3D, player: PlayerView, stride: number): void {
  const leftArm = object.getObjectByName('arm-left')
  const rightArm = object.getObjectByName('arm-right')
  const left = object.getObjectByName('arm-left-pitch')
  const right = object.getObjectByName('arm-right-pitch')
  const rightHand = object.getObjectByName('hand-right')
  const leftHand = object.getObjectByName('hand-left')
  if (!leftArm || !rightArm || !left || !right || !rightHand || !leftHand) return
  const held = rightHand.getObjectByName('held') ?? leftHand.getObjectByName('held')
  // Back to rest, then the pose on top.
  for (const arm of [leftArm, rightArm]) {
    arm.rotation.set(0, 0, 0)
    arm.position.x = 0
  }
  rightHand.rotation.set(0, 0, 0)
  leftHand.rotation.set(0, 0, 0)
  if (held) held.visible = true
  bendRod(held, 0)
  const heldKey = player.held ? getItem(player.held as ItemId).key : ''
  // (Fist wraps are worn, not held: the arms hang as with bare fists.)
  const carrying = heldKey !== '' && !isWorn(heldKey)
  // A weapon or tool held in the right fist (not a bow, held in the left; not an item's picture, nor fist wraps).
  const wielded = held instanceof THREE.Group && !isBow(heldKey) && !isWorn(heldKey)
  const sling = heldKey === 'sling'
  left.rotation.z = stride
  right.rotation.z = carrying ? CARRY_ARM - stride * 0.25 : -stride
  // At rest it is raised in the fist (a sling's cords hang from it; a crossbow is carried pointing ahead).
  let grip =
    wielded && !sling
      ? heldKey.endsWith('spear') || heldKey === 'oar' || heldKey === 'skewer' || heldKey === 'permafrost' || heldKey === 'bronze-crossbow'
        ? SPEAR_GRIP
        : REST_GRIP
      : 0
  // Whether a sling's cords stand out to be whirled (or hang), and whether its stone has gone.
  let slingOut = false
  let slung = false
  const string = leftHand.getObjectByName('bow-string')
  let draw = 0
  let crouch = 0
  let lean = 0
  // How far the shoulders are turned (to the left over 0); how much of the way back to rest what is being done has got.
  let twist = 0
  let settled = 0
  const rest = { left: left.rotation.z, right: right.rotation.z, grip }
  const pose = player.pose
  if (pose) {
    grip = wielded && !sling ? SWING_GRIP : 0
    switch (pose.kind) {
      case 'swing': {
        // Drawn back on one side, then round to the other, arm out level, the shoulders turning with it and the weapon
        // following through: from the right, or (`left`) back across from the left.
        const t = smooth(Math.min(1, pose.progress / SWING_ROUND))
        const way = pose.left ? -1 : 1
        const half = Math.min(pose.arc, Math.PI * 1.6) / 2
        const wound = pose.wind === undefined ? 1 : smooth(pose.wind)
        const across = way * (2 * t - 1) * wound
        if (pose.body) twist = across * SWING_TWIST
        right.rotation.z = Math.PI / 2 - 0.1
        rightArm.rotation.y = across * half - twist
        if (pose.body) {
          lean = ATTACK_LEAN * Math.sin(Math.PI * t)
          settled = settling(pose.progress)
        }
        break
      }
      case 'thrust': {
        // Straight out and back, the weapon along the arm; a punch with the left fist, every other one.
        // (Drawn back first, the shoulders turned away; as it goes, they turn into it.)
        const out = Math.sin(Math.min(1, pose.progress / 0.8) * Math.PI)
        const back = pose.wind === undefined ? Math.max(0, 1 - pose.progress / 0.2) : smooth(pose.wind)
        const reach = 0.3 * out - 0.16 * back
        twist = (pose.left ? -1 : 1) * THRUST_TWIST * (out - 0.8 * back)
        if (pose.left) {
          left.rotation.z = Math.PI / 2
          leftArm.position.x = reach
          leftArm.rotation.y = -twist
          right.rotation.z = 1.1
        } else {
          right.rotation.z = Math.PI / 2
          rightArm.position.x = reach
          rightArm.rotation.y = -twist
          if (!wielded) left.rotation.z = 1.1
        }
        lean = ATTACK_LEAN * out
        grip = 0
        settled = settling(pose.progress)
        break
      }
      case 'charge': {
        // Raised up and back over the shoulder, gathering; shaking once it is ready to let go.
        const t = smooth(Math.min(1, pose.progress / 0.4))
        const shake = pose.progress >= 1 ? 0.05 * Math.sin(performance.now() * 0.09) : 0
        right.rotation.z = Math.PI / 2 + (Math.PI / 2 - 0.35) * t + shake
        rightArm.rotation.y = 0.6 * t
        break
      }
      case 'brace': {
        // Gathering for a dash: crouched low and leaning in, the weapon drawn back low at the side and levelled the
        // way it will go, the other hand out in front; trembling once it is ready.
        const t = smooth(Math.min(1, pose.progress / 0.4))
        const shake = pose.progress >= 1 ? 0.04 * Math.sin(performance.now() * 0.09) : 0
        right.rotation.z = 0.35 + 0.75 * t
        rightArm.position.x = -0.14 * t
        grip = wielded ? Math.PI / 2 - right.rotation.z + shake : 0
        left.rotation.z = 0.9 * t
        crouch = t
        lean = 0.32 * t
        break
      }
      case 'lunge':
        // The dash: thrown forward, leaning hard into it, the weapon held straight out in front.
        right.rotation.z = Math.PI / 2
        rightArm.position.x = 0.25
        grip = 0
        left.rotation.z = 0.6
        crouch = 0.6
        lean = 0.55
        break
      case 'spin':
        // Arm out to the side, level, as the whole player turns (see `spunFacing` in game/player/players.ts).
        right.rotation.z = Math.PI / 2 - 0.1
        rightArm.rotation.y = -SPIN_ARM
        break
      case 'strike': {
        // Up overhead, then down hard in front, the head of it coming over (by STRIKE_DOWN of the swing).
        // (Raised first, leaning back; then the body comes down with it. From the left, over that shoulder.)
        const t = smooth(Math.min(1, pose.progress / STRIKE_DOWN))
        const raised = pose.wind === undefined ? 1 : smooth(pose.wind)
        right.rotation.z = rest.right + (Math.PI - 0.25 - rest.right) * raised - (Math.PI / 2 + 0.15) * t
        grip = wielded ? 0.6 * (1 - t) + 0.2 : 0
        if (pose.body) {
          rightArm.rotation.y = (pose.left ? 0.5 : -0.2) * (1 - t) * raised
          lean = 1.6 * ATTACK_LEAN * t - 0.5 * ATTACK_LEAN * raised * (1 - t)
          settled = settling(pose.progress)
        }
        break
      }
      case 'draw':
        // The bow out in the left hand; the right pulls the string back.
        left.rotation.z = Math.PI / 2
        right.rotation.z = Math.PI / 2
        rightArm.position.x = -0.2 * pose.progress
        rightArm.rotation.y = 0.35
        draw = pose.progress
        break
      case 'fish': {
        // Both hands on the rod, held out over the water; the arms drawn in and the rod tipped up and back the more the
        // line's tension, and bent toward the line (`rod`: which way it points from the fist, 0 straight down, a quarter
        // turn straight out in front, half a turn straight up); turned to the side it is being pulled to. Being cast,
        // swung back up over the shoulder (CAST_WIND of the way through) and whipped out in front again.
        const pull = Math.min(1, Math.max(0, pose.progress))
        const cast = pose.cast
        const back = cast === undefined ? 0 : cast < CAST_WIND ? smooth(cast / CAST_WIND) : 1 - smooth((cast - CAST_WIND) / (1 - CAST_WIND))
        const arm = 1.15 - 0.65 * pull + 1.45 * back
        const rod = 1.95 + 0.75 * pull + 1.55 * back
        right.rotation.z = arm
        left.rotation.z = arm * 0.9
        grip = wielded ? rod - arm : 0
        const turn = -(pose.side ?? 0) * SIDE_TURN
        rightArm.rotation.y = turn
        leftArm.rotation.y = turn
        bendRod(held, pull)
        break
      }
      case 'row': {
        // A pull and nothing else: from the start the oar is out the way it is aimed, its blade in the water out in
        // front, and it is dragged back in towards the player and on past them, the blade sweeping under and behind as
        // the arms draw back. `arm` is how far forward the arms are raised, `oar` which way the oar points from the
        // fist (0 straight down, a quarter turn straight out in front, less than 0 back behind).
        const pull = smooth(pose.progress)
        const arm = 1.4 - 1.4 * pull
        const oar = 1.15 - 1.8 * pull
        right.rotation.z = arm
        left.rotation.z = arm * 0.8
        rightArm.position.x = 0.15 - 0.45 * pull
        grip = wielded ? oar - arm : 0
        break
      }
      case 'whirl':
        // Raised over the head, the sling's cords straight out from the fist and going round and round over it at a
        // steady speed, never pausing between turns (starting from behind, so it comes round to be flung forward).
        right.rotation.z = Math.PI - 0.35
        rightHand.rotation.y = Math.PI + pose.progress * Math.PI * 2
        slingOut = true
        break
      case 'release': {
        // The arm whips forward, letting fly (a sling's cords flung out after the stone); a bow is still held out in
        // front; a crossbow kicks up a little in both hands.
        right.rotation.z = Math.PI / 2 + 0.3 * (1 - pose.progress)
        if (isBow(heldKey)) left.rotation.z = Math.PI / 2
        if (heldKey === 'bronze-crossbow') {
          right.rotation.z = Math.PI / 2 + 0.25 * (1 - pose.progress)
          left.rotation.z = right.rotation.z - 0.15
          leftArm.rotation.y = -0.45
          grip = Math.PI / 2 - right.rotation.z
        }
        slingOut = pose.progress < 0.5
        slung = true
        break
      }
      case 'aim': {
        // A crossbow raised level to the shoulder, the right hand on its stock and the left under it, out in front;
        // steady once it is ready.
        const t = smooth(Math.min(1, pose.progress / 0.35))
        right.rotation.z = (Math.PI / 2) * t + CARRY_ARM * (1 - t)
        left.rotation.z = right.rotation.z - 0.15
        leftArm.rotation.y = -0.45 * t
        grip = wielded ? Math.PI / 2 - right.rotation.z : 0
        break
      }
      case 'pet': {
        // Petting their pet: bent down to it, the right hand out, stroking it.
        const stroke = Math.sin(pose.progress * Math.PI * 8)
        right.rotation.z = 1.05 + 0.12 * stroke
        rightArm.position.x = 0.06 * stroke
        grip = 0
        crouch = 0.45
        lean = 0.3
        break
      }
      case 'leap': {
        // Up in the air (the whole player is lifted: see `lift`), the weapon held high overhead in both hands, legs
        // tucked up under; at the end of it, brought down hard as they land.
        const t = pose.progress
        const down = t < 0.7 ? 0 : smooth((t - 0.7) / 0.3)
        right.rotation.z = Math.PI - 0.25 - (Math.PI / 2 + 0.15) * down
        left.rotation.z = right.rotation.z - 0.1
        leftArm.rotation.y = -0.35
        grip = wielded ? 0.6 * (1 - down) + 0.2 : 0
        crouch = 0.9 * Math.sin(Math.PI * Math.min(1, t / 0.9))
        break
      }
    }
  }
  // The end of an attack: easing back to rest.
  if (settled > 0) {
    const ease = (from: number, to: number): number => from + (to - from) * settled
    right.rotation.z = ease(right.rotation.z, rest.right)
    left.rotation.z = ease(left.rotation.z, rest.left)
    grip = ease(grip, rest.grip)
    for (const arm of [leftArm, rightArm]) {
      arm.rotation.y = ease(arm.rotation.y, 0)
      arm.position.x = ease(arm.position.x, 0)
    }
    twist = ease(twist, 0)
    lean = ease(lean, 0)
  }
  if (twist !== 0 || lean !== 0) {
    const body = object.getObjectByName('body')
    if (body) {
      body.rotation.y += twist
      body.rotation.z = -lean
    }
  }
  rightHand.rotation.z += grip
  // A sling's cords: straight out from the fist to be whirled, else hanging straight down from it, swaying a little
  // behind as the arm swings.
  const cords = sling ? rightHand.getObjectByName('sling-cords') : undefined
  if (cords) {
    cords.rotation.set(0, 0, slingOut ? Math.PI / 2 : -(right.rotation.z + rightHand.rotation.z) - stride * 0.4)
    const stone = cords.getObjectByName('sling-stone')
    if (stone) stone.visible = !slung
  }
  // The bow's string, straight between its tips at rest, its middle drawn back as far as it is pulled.
  if (string) models.pullString(string, [0, ((string.userData.rest as number | undefined) ?? 0) + 0.3 * draw, 0])
  // Crouched and leaning in, gathering for a dash or dashing (as a skeleton charges): the body forward from the hips,
  // the knees bent and the whole player lowered so the feet stay on the ground. (Leaping, the legs are tucked up the same
  // way, up in the air.)
  if (crouch > 0) {
    for (const side of ['left', 'right']) {
      const leg = object.getObjectByName(`leg-${side}`)
      const knee = object.getObjectByName(`knee-${side}`)
      if (leg) leg.rotation.z = 0.45 * crouch
      if (knee) knee.rotation.z = -0.9 * crouch
    }
    if (!player.lift) object.position.y -= 0.045 * crouch
  }
}

// How much of the way back to rest (0 to 1) an attack has eased, `progress` of the way through it: nothing until it has
// come all the way round.
const settling = (progress: number): number => smooth(Math.min(1, Math.max(0, progress - SWING_ROUND) / (1 - SWING_ROUND)))

// Poses a caveman's legs and body for `walk` (how far through its strides, radians) and `amount` (0 standing to 1
// striding): each leg swings from the hip, its knee bending as the foot comes forward (and
// straight as it pushes off behind); the body leans into it and twists against the legs. Gives how far to lower the
// whole model (tiles, 0 or less), so the planted foot stays on the ground as the legs spread, with a little spring up
// as they pass.
export function stride(object: THREE.Object3D, walk: number, amount: number): number {
  const swing = Math.sin(walk)
  const forward = Math.cos(walk)
  for (const [side, sign] of [
    ['right', 1],
    ['left', -1],
  ] as const) {
    const leg = object.getObjectByName(`leg-${side}`)
    const knee = object.getObjectByName(`knee-${side}`)
    if (leg) leg.rotation.z = sign * swing * LEG_SWING * amount
    // Bent as the foot swings forward (its leg's swing growing), straight as it pushes back.
    if (knee) knee.rotation.z = -Math.max(0, sign * forward) * KNEE_BEND * amount
  }
  const body = object.getObjectByName('body')
  // The shoulders turn against the hips: the right one back as the right foot goes forward.
  if (body) body.rotation.set(swing * 0.03 * amount, -swing * STRIDE_TWIST * amount, -STRIDE_LEAN * amount)
  const spread = LEG_SWING * swing * amount
  return -models.HIP_HEIGHT * (1 - Math.cos(spread)) * 0.8 + Math.abs(forward) * 0.025 * amount
}

// Whether what is held is worn on both hands rather than held (fist wraps).
function isWorn(key: string): boolean {
  return key === 'fist-wraps'
}

// A player dressed in what they wear and holding what they hold, put on and in hand when either changes.
export function dressPlayer(kept: KeptPlayer, player: PlayerView): void {
  const object = kept.object
  // What they wear and hold, put on and in hand when it changes.
  const armor = player.armor ?? [0, 0, 0]
  const dressed = armor.join(',')
  const held = player.held ?? 0
  const holding = `${held}`
  if (dressed !== kept.dressed || holding !== kept.holding) {
    // Back to their own colours first, so the new parts' colours are the ones remembered.
    if (kept.hurt) tint(object, false)
    kept.hurt = false
    if (dressed !== kept.dressed) {
      kept.dressed = dressed
      wearArmor(object, armor)
    }
    if (holding !== kept.holding) {
      kept.holding = holding
      holdItem(object, held)
    }
    rememberMaterials(object)
  }
}

// Sits a player down: thighs straight out in front of them along the seat, shins hanging straight down from the knees,
// and the body upright.
function sitDown(object: THREE.Object3D): void {
  for (const side of ['left', 'right']) {
    const leg = object.getObjectByName(`leg-${side}`)
    const knee = object.getObjectByName(`knee-${side}`)
    if (leg) leg.rotation.z = Math.PI / 2
    if (knee) knee.rotation.z = -Math.PI / 2
  }
  object.getObjectByName('body')?.rotation.set(0, 0, 0)
}

// A player posed for this frame: walking (or standing), turned, up in the air in a leap, flickering while they cannot be
// hurt, their arms for what they are doing, lying in a bed, sitting in a seat, and lit up red while hurt.
export function posePlayer(kept: KeptPlayer, player: PlayerView): void {
  const object = kept.object
  // How far they walked: over the ground, or about the deck of the boat they are aboard.
  const { x, y } = player.deck ?? player
  const moved = player.deck?.boat === kept.aboard ? Math.hypot(x - kept.last.x, y - kept.last.y) : 0
  kept.last = { x, y }
  kept.aboard = player.deck?.boat
  kept.walk += moved * STRIDE_PER_TILE
  kept.stride += ((moved > 0.001 ? 1 : 0) - kept.stride) * STRIDE_EASE
  // Facing where they attack at once (an attack is aimed), else turning towards where they walk.
  kept.angle += shortestTurn(kept.angle, player.facing) * (player.pose ? 1 : TURN_RATE)
  // (Up in the air, leaping: see PlayerView's `lift`.)
  object.position.set(player.x, stride(object, kept.walk, kept.stride) + (player.lift ?? 0), player.y)
  // Flickering while they cannot be hurt again.
  object.visible = !player.blink
  object.rotation.set(0, -kept.angle, 0)
  poseArms(object, player, Math.sin(kept.walk) * ARM_SWING * kept.stride)
  if (player.asleep || player.seated) kept.posed = unposed()
  else easePose(kept, player, performance.now())
  // Lying in a bed: tipped over backwards from the feet onto its back, its head to the bed's head, and moved along so
  // it lies down the middle of the bed, on top of it (getting down and up again as `lie` goes from 0 to 1 and back).
  const asleep = player.asleep
  if (asleep) {
    const feet = asleep.head + Math.PI
    object.rotation.set(0, -feet, (asleep.lie * Math.PI) / 2)
    object.position.set(
      player.x + Math.cos(feet) * LIE_SHIFT * asleep.lie,
      (asleep.height + LIE_BACK) * asleep.lie,
      player.y + Math.sin(feet) * LIE_SHIFT * asleep.lie,
    )
  }
  // Sitting in a seat: facing its way, a little back from its middle, its thighs on its seat.
  const seated = player.seated
  if (seated) {
    kept.angle = seated.facing
    object.rotation.set(0, -seated.facing, 0)
    object.position.set(
      player.x - Math.cos(seated.facing) * SIT_BACK,
      seated.height + THIGH_HALF - models.HIP_HEIGHT,
      player.y - Math.sin(seated.facing) * SIT_BACK,
    )
    sitDown(object)
  }
  // Lit up red while it has just been hurt.
  const hurt = player.hurt === true
  if (kept.hurt !== hurt) {
    kept.hurt = hurt
    tint(object, hurt)
  }
}

// Puts on a player what they wear (head, body and feet: an item each, 0 for none), each over what was worn there.
export function wearArmor(object: THREE.Object3D, armor: readonly number[]): void {
  ;(['head', 'body', 'feet'] as const).forEach((slot, i) => {
    const item = armor[i] ? getItem(armor[i] as ItemId) : undefined
    models.wear(object, slot, item?.key, item ? new THREE.Color(item.color).getHex() : undefined)
  })
}

// Puts what a player holds in their hand: a weapon or tool's model (a bow in the left hand), or else the item's
// picture, small, in the right.
export function holdItem(object: THREE.Object3D, item: number): void {
  const right = object.getObjectByName('hand-right')
  const left = object.getObjectByName('hand-left')
  for (const hand of [right, left]) {
    if (!hand) continue
    unbake(hand)
    hand.clear()
  }
  if (!item) return
  const key = getItem(item as ItemId).key
  const model = models.heldModel(key)
  if (model) {
    model.name = 'held'
    ;(isBow(key) ? left : right)?.add(model)
    // Fist wraps are worn on both hands.
    if (isWorn(key)) {
      const other = models.heldModel(key)!
      other.name = 'held'
      left?.add(other)
    }
    return
  }
  const picture = new THREE.Sprite(itemMaterial(item))
  picture.name = 'held'
  picture.scale.set(0.3, 0.3, 0.3)
  picture.position.set(0.05, -0.08, 0)
  right?.add(picture)
}
