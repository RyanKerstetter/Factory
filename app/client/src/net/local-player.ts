import {
  boardingBoat,
  fromBoat,
  keysDirection,
  moveBox,
  PLAYER_HALF_SIZE,
  PLAYER_MASS,
  pushApart,
  PLAYER_SPAWN,
  ropeForce,
  ropeMove,
  ropeStep,
  STANDING,
  stepAboard,
  stepMoving,
  stepPlayer,
  KEY_GLIDE,
  RISE_TICKS,
  stepSeated,
  SUB,
  tileMiddle,
  type Aboard,
  type BoatPose,
  type IsSlow,
  type IsSolid,
  type Moving,
  type PlayerPosition,
  type Seat,
} from '@factory/shared'

// The page's own player, predicted so it moves the moment a key is pressed. Each tick's keys are an input with a
// number; the input moves the player here at once and is sent to the server, which plays it on its own copy. When
// the server says where the player is and which input it has played up to, the inputs it has not played yet are played
// again on top of where it says, which lands where the page had the player unless something was lost on the way.
// This is rollback, for one entity only.
//
// Aboard a boat, what is predicted is where the player stands on it (`aboard`); where that is in the world follows the
// boat as the page draws it (`follow`), so the player rides it smoothly, turning with it.
//
// What is round the player, as the page knows it, is handed to it when it is made (see Surroundings).
const MAX_UNANSWERED = 120
// Where the player is and how they are going, on which boat, how fast a rope is pulling them along, the seat they sit in,
// and how many more ticks they are held still, just up from one, as one input leaves them.
type PlayState = { position: PlayerPosition; moving: Moving; aboard?: Aboard; rope: { x: number; y: number }; seat?: Seat; rising?: number }
// What the server says of the player after an input, besides where they are (see StateMessage; what it leaves out is
// none of it: standing, on their feet on land).
export type ServerWord = Partial<Omit<PlayState, 'position'>>
// How many of the latest inputs go in each message, so a lost message does not lose its input.
const REDUNDANT_INPUTS = 12
// When the server puts the player right, they are not drawn jumping there: they are drawn where they were, and eased
// onto where they are, the difference shrinking to a third every SMOOTHING_MS. A correction bigger than SMOOTHING_SNAP
// units (a teleport: into the dungeon, waking up at a bed) is drawn at once.
const SMOOTHING_MS = 110
const SMOOTHING_SNAP = 3 * SUB

// What is round the player, as the page knows it (each, if not given, is nothing: the tests give only what they need).
export type Surroundings = {
  // What the player cannot walk into. The page's world is a few ticks behind the server's, so near a building that has
  // just gone up or come down the server can disagree, and `reconcile` puts it right.
  readonly solid?: IsSolid
  // What slows the player down (bushes).
  readonly slow?: IsSlow
  // How fast the player can go where it is, in percent (slower when freezing: see cold.ts).
  readonly speedPercent?: (position: PlayerPosition) => number
  // Whether the player flies, and how fast (percent of walking speed; 0: not flying): over and through everything, as
  // on the server (see PlayerMoves.move).
  readonly flying?: () => number
  // Whether the player is rooted where they stand (fishing: see the room's fishing.ts): they do not move, as on the
  // server, though their keys are still sent (they pull the fish).
  readonly rooted?: () => boolean
  // The animals the player leads on a rope, where the page reckons they are now: the rope pulls the player here as it
  // does on the server (see `ropeForce`), so being dragged does not wait for the server to say so.
  readonly tethers?: () => ReadonlyArray<{ x: number; y: number }>
  // The animals and other players near the player, where the page last saw them: the player is pushed off them here as
  // it is on the server (see `pushApart`). `half` is how far each reaches from its middle, in units.
  readonly crowd?: () => ReadonlyArray<{ x: number; y: number; half: number; mass: number }>
  // The boats near the player, where the page draws them (to step aboard, and ride).
  readonly boats?: () => ReadonlyArray<{ id: number; pose: BoatPose }>
  // Whether the player can stand with their middle at a point (land, to step off a boat onto, or get up from a seat
  // onto).
  readonly canLand?: (point: PlayerPosition) => boolean
  // The tile of the seat with an ID, as the page has the world, if it is there (see seats.ts).
  readonly seatAt?: (id: number) => { x: number; y: number } | undefined
}

export class LocalPlayer {
  constructor(private readonly around: Surroundings = {}) {}

  // What the player cannot walk into (for the debug view's hitboxes), and what slows them (for their footsteps).
  get solid(): IsSolid | undefined {
    return this.around.solid
  }
  get slow(): IsSlow | undefined {
    return this.around.slow
  }

  position: PlayerPosition = { ...PLAYER_SPAWN }
  // Where it was a tick ago, for drawing it moving smoothly between ticks.
  previous: PlayerPosition = { ...PLAYER_SPAWN }
  // Which way the player faces, in radians (0 is east, a quarter turn clockwise is south): the way the keys last
  // pointed, so it turns at once, and keeps facing that way when it stops or walks into a wall.
  facing = Math.PI / 2
  // The boat the player is aboard, and where on it they stand (and stood a tick ago), if they are on one.
  aboard: Aboard | undefined
  previousAboard: Aboard | undefined
  // How they are going, on their feet (see `stepMoving`).
  moving: Moving = STANDING
  // How fast the ropes the player holds are pulling them along (units a tick: see `ropeStep`).
  rope = { x: 0, y: 0 }
  // The seat the player sits in, if they do (see seats.ts); just stood up from one, how many more ticks they are held
  // still.
  seat: Seat | undefined
  rising: number | undefined
  private nextSeq = 1
  private unanswered: Array<[number, number]> = []
  // The boat followed last, and which way it was turned then (to turn the player with it).
  private followed: { boat: number; angle: number } | undefined
  // How far from where it is the player is still drawn after a correction (units), and when that was worked out.
  private offset = { x: 0, y: 0 }
  private offsetAt = 0

  // The number of the last input made.
  get lastInput(): number {
    return this.nextSeq - 1
  }

  // Plays a tick of the keys, and gives the inputs to send (the newest few, so the server can fill in a lost one).
  step(keys: number): Array<[number, number]> {
    const input: [number, number] = [this.nextSeq++, keys]
    this.unanswered.push(input)
    if (this.unanswered.length > MAX_UNANSWERED) this.unanswered.shift()
    this.previous = this.position
    this.previousAboard = this.aboard
    const { position, moving, aboard, rope, seat, rising } = this
    this.leave(this.play({ position, moving, aboard, rope, seat, rising }, keys))
    // (Making an attack, they face where it is aimed.)
    const { dx, dy } = keysDirection(this.around.rooted?.() || keys & KEY_GLIDE ? 0 : keys)
    if (dx !== 0 || dy !== 0) this.facing = Math.atan2(dy, dx)
    return this.unanswered.slice(-REDUNDANT_INPUTS)
  }

  private leave(state: PlayState): void {
    this.position = state.position
    this.moving = state.moving
    this.aboard = state.aboard
    this.rope = state.rope
    this.seat = state.seat
    this.rising = state.rising
  }

  // The server's word: where the player was after it played input `played`, and the rest of how they were then.
  reconcile(server: PlayerPosition, played: number, word: ServerWord = {}): void {
    while (this.unanswered.length > 0 && this.unanswered[0][0] <= played) this.unanswered.shift()
    let state: PlayState = { moving: STANDING, rope: { x: 0, y: 0 }, ...word, position: server }
    for (const [, sent] of this.unanswered) state = this.play(state, sent)
    const position = state.position
    // Move where it was drawn from by the same amount, so a correction does not make it jump back and forth.
    const dx = position.x - this.position.x
    const dy = position.y - this.position.y
    if (dx !== 0 || dy !== 0) this.previous = { x: this.previous.x + dx, y: this.previous.y + dy }
    // Still drawn where it was, eased onto where it is now (see `smoothing`): by how far the server put them right.
    // On a boat, that is only how far their place on its deck changed (the boat moving on between the two is not a
    // correction: where they are drawn follows it every frame anyway). Stepping aboard, off, or from one boat to
    // another, it is not eased at all.
    const was = this.aboard
    const now = state.aboard
    let correction: { x: number; y: number } | undefined
    if (!was && !now) correction = { x: dx, y: dy }
    else if (was && now && was.boat === now.boat) {
      const pose = this.boatPose(now.boat)
      if (pose) {
        const from = fromBoat(pose, was)
        const to = fromBoat(pose, now)
        correction = { x: to.x - from.x, y: to.y - from.y }
      }
    }
    if (!correction) this.offset = { x: 0, y: 0 }
    else if (correction.x !== 0 || correction.y !== 0) {
      const at = performance.now()
      const left = this.smoothing(at)
      this.offset = { x: left.x - correction.x, y: left.y - correction.y }
      this.offsetAt = at
      if (Math.hypot(this.offset.x, this.offset.y) > SMOOTHING_SNAP) this.offset = { x: 0, y: 0 }
    }
    if (state.aboard?.boat !== this.aboard?.boat) this.previousAboard = state.aboard
    this.leave(state)
  }

  // Where the player is, aboard a boat, as the boat is drawn now (and where they were a tick ago, on it as it is now, to
  // draw them between): they go where it goes, and turn as it turns.
  follow(): void {
    const aboard = this.aboard
    const pose = aboard ? this.boatPose(aboard.boat) : undefined
    if (!aboard || !pose) {
      this.followed = undefined
      return
    }
    this.position = fromBoat(pose, aboard)
    // Where it was a tick ago on the boat; on the tick it stepped aboard, where it stepped from (as the tick left it),
    // so the step on is drawn as smoothly as any other.
    if (this.previousAboard?.boat === aboard.boat) this.previous = fromBoat(pose, this.previousAboard)
    if (this.followed?.boat === aboard.boat) this.facing += pose.angle - this.followed.angle
    this.followed = { boat: aboard.boat, angle: pose.angle }
  }

  private boatPose(id: number): BoatPose | undefined {
    return this.around.boats?.().find((boat) => boat.id === id)?.pose
  }

  // One tick of keys: sitting, on the seat until a key stands them up; aboard a boat, about its deck (or across onto
  // another boat, or off it onto land); else stepping aboard a boat walked onto, or walking, and then the pull of any
  // rope.
  private play(state: PlayState, sent: number): PlayState {
    // (Rooted, the keys move nothing, as the server plays them.)
    const keys = this.around.rooted?.() ? 0 : sent
    const fly = this.around.flying?.() ?? 0
    // Off their feet, going nowhere of their own, on no rope: only where they are, and what they are on.
    const off = { moving: STANDING, rope: { x: 0, y: 0 } }
    if (fly > 0) return { ...off, position: stepPlayer(state.position, keys, undefined, undefined, fly) }
    // Just up from a seat, held still; sitting, as on the server (see PlayerMoves.move): a seat gone is standing where
    // it was.
    if (state.rising) return { ...state, ...off, rising: state.rising > 1 ? state.rising - 1 : undefined }
    const seat = state.seat ? this.around.seatAt?.(state.seat.id) : undefined
    if (state.seat && seat) {
      const next = stepSeated(state.seat, seat, keys, this.around.canLand ?? (() => false))
      if ('off' in next) return { ...off, position: next.off, rising: RISE_TICKS }
      return { ...off, position: tileMiddle(seat.x, seat.y), seat: next.seat }
    }
    const speed = this.around.speedPercent?.(state.position) ?? 100
    // Aboard a boat, no rope pulls them (they keep to its deck, as on the server).
    if (state.aboard) {
      const pose = this.boatPose(state.aboard.boat)
      // A boat the page has not been told of yet: stay put on it until it has.
      if (!pose) return { ...state, ...off, seat: undefined }
      const others = (this.around.boats?.() ?? []).filter((other) => other.id !== state.aboard!.boat)
      const next = stepAboard(state.aboard, keys, pose, this.around.canLand ?? (() => false), speed, others)
      if ('off' in next) return { ...off, position: next.off }
      if ('board' in next) {
        const onto = this.boatPose(next.board.boat)
        return onto ? { ...off, position: fromBoat(onto, next.board), aboard: next.board } : { ...state, ...off, seat: undefined }
      }
      const aboard = { ...state.aboard, x: next.x, y: next.y }
      return { ...off, position: fromBoat(pose, aboard), aboard }
    }
    const boarding = boardingBoat(state.position, keys, this.around.boats?.() ?? [], speed)
    const boarded = boarding ? this.boatPose(boarding.boat) : undefined
    if (boarding && boarded) return { ...off, position: fromBoat(boarded, boarding), aboard: boarding }
    return this.walk(state, keys, speed)
  }

  // A tick on their feet on land, and then the pull of any rope (a spring: see `ropeStep`) and the shove of anyone in
  // the way.
  private walk(state: PlayState, keys: number, speed: number): PlayState {
    const { position, moving } = stepMoving(state.position, state.moving, keys, this.around.solid, this.around.slow, speed)
    let next = position
    const force = { x: 0, y: 0 }
    for (const animal of this.around.tethers?.() ?? []) {
      const pull = ropeForce(next, animal)
      force.x += pull.x
      force.y += pull.y
    }
    const pulled = ropeMove(next, ropeStep(state.rope, force, PLAYER_MASS), (dx, dy) => this.nudge(next, dx, dy))
    next = pulled.position
    for (const other of this.around.crowd?.() ?? []) {
      const push = pushApart(next, PLAYER_HALF_SIZE, PLAYER_MASS, other, other.half, other.mass)
      if (push) next = this.nudge(next, push.a.x, push.a.y)
    }
    return { position: next, moving, rope: pulled.speed }
  }

  private nudge(position: PlayerPosition, dx: number, dy: number): PlayerPosition {
    return this.around.solid ? moveBox(position, dx, dy, PLAYER_HALF_SIZE, this.around.solid) : { x: position.x + dx, y: position.y + dy }
  }

  // How far from where it is the player is drawn at `now` (page time), easing onto it after a correction (units).
  smoothing(now: number): { x: number; y: number } {
    if (this.offset.x === 0 && this.offset.y === 0) return this.offset
    const left = Math.pow(1 / 3, Math.max(0, now - this.offsetAt) / SMOOTHING_MS)
    if (Math.hypot(this.offset.x, this.offset.y) * left < 1) {
      this.offset = { x: 0, y: 0 }
      return this.offset
    }
    return { x: this.offset.x * left, y: this.offset.y * left }
  }

  // Puts the player where the server first says it is (and on the boat it says they are aboard).
  place(position: PlayerPosition, aboard?: Aboard): void {
    this.offset = { x: 0, y: 0 }
    this.leave({ position: { ...position }, moving: STANDING, aboard, rope: { x: 0, y: 0 } })
    this.previous = { ...position }
    this.previousAboard = aboard
  }
}
