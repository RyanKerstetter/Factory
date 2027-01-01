import {
  attackTiming,
  ATTACK_SLOW_TICKS,
  CHARGE_TICKS,
  chargedIs,
  comboStep,
  ammoFor,
  glideLength,
  KEY_CHARGE,
  KEY_DOWN,
  KEY_GLIDE,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_SLOW,
  KEY_UP,
  lungeOf,
  lungeSteps,
  mobDef,
  nextComboStep,
  PLAYER_HALF_SIZE,
  REFUSALS,
  SUB,
  TICK_MS,
  tilesHitBy,
  travelTicks,
  weaponIn,
  weaponOf,
  withPush,
  type AttackArea,
  type ComboState,
  type ItemId,
  type Weapon,
} from '@factory/shared'
import { arrivalSound, attackSound, chargedSound, hitColor, hitSound } from './attack-feedback.ts'
import { attackArea, attackDurationMs, attackPose, attackSwish, chargePose, hitMs, motionStartMs, windupMs } from './attack-shapes.ts'
import type { PlayerPose, Swish } from '../../render3d/frame.ts'
import { tilesOf, type Game } from '../context.ts'
import type { Effects } from './effects.ts'

// How far short of touching what is in its way a melee attack's step forward stops (units: see `lungeRoom`).
const LUNGE_SHORT = Math.round(0.1 * SUB)
// How long the attack button can be down and still only be clicked (ms): until then the player is not slowed as one
// charging an attack is.
const CLICK_MS = 150
// How high a player leaping (a bronze hammer's charged attack) goes at the top, in tiles (see `liftOf`).
const LEAP_HEIGHT = 1.1

// How long the attack button has to be held for the held weapon's charged attack: a little over its `charge` (see
// CHARGE_TICKS), so the server, counting in ticks, always agrees it was held long enough.
const chargeMs = (weapon: Weapon): number => (weapon.charged?.charge ?? CHARGE_TICKS) * TICK_MS + 40

// An attack being made, for its player's arms' swing and the swish behind the weapon: whose, with what, which way, and
// since when (page time). `charged`: a charged attack, drawn from where it was made, `from` (tiles). `hit`: how long
// after it was made it hits (ms), for one whose weapon was drawn back already, the button held down.
type Flash = { id: number; weapon: Weapon; angle: number; at: number; charged?: boolean; from?: { x: number; y: number }; hit?: number }

// How far into its attack one is at `now`, as attack-shapes.ts times it (ms): drawn back already, it starts from as far
// into it as that, and comes round to its hit in the time it has left.
function intoFlash({ weapon, charged, at, hit }: Flash, now: number): number {
  const elapsed = now - at
  const full = hitMs(weapon, charged)
  if (hit === undefined || hit >= full) return elapsed
  const start = drawnTo(weapon, hit)
  return elapsed < hit ? start + ((full - start) * elapsed) / hit : full + elapsed - hit
}
const drawnTo = (weapon: Weapon, hit: number): number => Math.min(hitMs(weapon) - hit, motionStartMs(weapon))

// An attack as it was entered: with what, in which slot, whether charged, and where it was aimed (from the player, in
// units: see `aimOffset`), so moving the mouse after does not turn it.
type Entered = { slot: number; weapon: Weapon; charged: boolean; aim: { x: number; y: number } }

// Whether a weapon's plain attack lets something fly.
const isRanged = (weapon: Weapon): boolean => weapon.style === 'shot' || weapon.style === 'cast'

// Attacking (see weapons.ts): the left button attacks with what is held, aimed at the mouse, each click the next of its
// weapon's combo. A weapon with a charged attack is drawn back as the button goes down, and attacks as it is let go:
// soon, plainly, and held for long enough, with its charged attack. Any other attacks at once, and goes on attacking
// while the button is held. What it hits is the server's to say: the page draws the swing and plays its sound at once.
// (The right button never attacks: it is for using things, whatever is held: see use.ts.) And the attacks the other
// players make, as the server tells of them.
export class Attacks {
  // When an attack that does not go on with a combo can be made (page time: see `readyFor`).
  private readyAt = 0
  // When the last attack was made (page time).
  private lastAt = 0
  // Until when the player is slowed by having just attacked (see ATTACK_SLOW_TICKS).
  private slowUntil = 0
  // Until when the player does not walk, making an attack (until a moment after its hit); whether they glide on from how
  // they were going meanwhile (a weapon's; with a tool they stop), and whether the keys are still to send them on (on
  // its first tick: see KEY_GLIDE).
  private stillUntil = 0
  private glides = false
  private sendsOn = false
  // When the player was last told they have nothing to shoot.
  private noAmmoToldAt = Number.NEGATIVE_INFINITY
  // Where the player is in their weapon's combo (page time: see weapons.ts).
  private combo: ComboState | undefined
  // The attack button held down, since it was pressed: in which slot, and whether that press has made its attack yet
  // (one pressed too soon makes it as soon as it can be, if it is still held).
  private pressed: { slot: number; made: boolean } | undefined
  // Charging the held weapon's charged attack: with what, in which slot, since when (page time), and whether it is
  // ready (its sound has played).
  private charging: { slot: number; weapon: Weapon; since: number; ready: boolean } | undefined
  // Since when what is held has been being charged or drawn (page time), as the server counts it (see `chargeFrom` in
  // the room's server-player.ts): until the next attack.
  private drawnSince: number | undefined
  // An attack entered before it could be made. It is made the moment it can be (see `update`), unless another slot is
  // picked first.
  private buffered: Entered | undefined
  // What attacks do to the player each tick (see lungeOf: a lunge, a dash), played with the movement: a step, or none
  // yet.
  private pushes: Array<{ angle: number; speed: number } | undefined> = []
  // The attacks being made, by this player and the others, each for as long as it takes (see attackDurationMs).
  private readonly flashes: Flash[] = []

  constructor(
    private readonly game: Game,
    private readonly effects: Effects,
  ) {}

  // What the player attacks with: what is held, if it is a weapon or a tool; with anything else, or nothing, a punch (see
  // weaponOf).
  heldWeapon(): Weapon {
    return weaponIn(this.game.predictedInventory(), this.game.selection.slot)
  }

  // The left button pressed: a weapon with a charged attack is drawn back while it is down, to attack when it is let
  // go; with any other, the attack is made (or kept until it can be).
  press(): void {
    const weapon = this.heldWeapon()
    const { slot } = this.game.selection
    if (weapon.charged) {
      this.pressed = { slot, made: true }
      return this.startCharge()
    }
    this.pressed = { slot, made: this.attack(weapon) }
  }

  // The left button let go: what was drawn back attacks, held long enough, with its charged attack,
  // else plainly.
  release(): void {
    const held = this.charging
    this.charging = undefined
    this.pressed = undefined
    if (!held || held.slot !== this.game.selection.slot) return
    this.attack(held.weapon, performance.now() - held.since >= chargeMs(held.weapon))
  }

  // A charge given up, and an attack kept to be made, with no attack (the game paused, the page left behind).
  cancelCharge(): void {
    this.charging = undefined
    this.pressed = undefined
    this.buffered = undefined
  }

  // Each frame: what was being charged or kept to be made is given up once another slot is picked; an attack entered
  // too soon is made once it can be; and, while the left button is held (`held`), once the next attack could be made, a
  // weapon with a charged attack starts to charge it (with a sound once it is ready to let go), and any other attacks
  // again. (Crops are harvested by what the attack covers, like anything else.)
  update(now: number, held: boolean): void {
    const { slot } = this.game.selection
    if (this.charging && this.charging.slot !== slot) this.charging = undefined
    if (this.pressed && this.pressed.slot !== slot) this.pressed = undefined
    if (this.buffered && this.buffered.slot !== slot) this.buffered = undefined
    if (
      this.charging &&
      !this.charging.ready &&
      now - this.charging.since >= chargeMs(this.charging.weapon) &&
      now >= this.readyFor(this.charging.weapon, true, now)
    ) {
      this.charging.ready = true
      this.game.sounds.play('charge/ready')
    }
    if (this.buffered && now >= this.readyFor(this.buffered.weapon, this.buffered.charged, now)) {
      const { weapon, charged, aim } = this.buffered
      this.buffered = undefined
      if (this.attack(weapon, charged, aim) && this.pressed) this.pressed.made = true
    }
    if (!held || !this.pressed || this.charging || this.buffered) return
    const weapon = this.heldWeapon()
    if (now < this.readyFor(weapon, false, now)) return
    if (this.pressed.made && weapon.charged) this.startCharge()
    else this.pressed.made = this.attack(weapon) || this.pressed.made
  }

  // When an attack with `held` (`charged`, or not) can be made: the next of its combo, or a charged attack out of it, a
  // moment after the last one's hit (its `chain`); anything else, starting the combo over too, once the cooldown is
  // over.
  private readyFor(held: Weapon, charged: boolean, now: number): number {
    const combo = this.combo
    return combo && combo.key === held.key && (charged || nextComboStep(held, combo, now) > 0) ? combo.at : this.readyAt
  }

  // The movement keys as a tick is played (see LocalPlayer.step), from those held: attacking, the player does not walk
  // until a moment after the hit, but for the step it takes them, and (with a weapon) gliding on from how they were
  // going; just after, they are slowed, so a fight cannot be run from with the weapon swinging, and slowed more while
  // charging an attack.
  playedKeys(keys: number, now: number): number {
    const push = this.pushes.shift()
    if (!push && now >= this.stillUntil) {
      const charges = this.charging && now - this.charging.since > CLICK_MS
      return keys | (now < this.slowUntil ? KEY_SLOW : 0) | (charges ? KEY_CHARGE : 0)
    }
    const played = this.glides ? KEY_GLIDE | (this.sendsOn ? keys & (KEY_UP | KEY_DOWN | KEY_LEFT | KEY_RIGHT) : 0) : 0
    this.sendsOn = false
    return push ? withPush(played, push.angle, push.speed) : played
  }

  // Another player's attack, as the server tells of it: drawn, and heard from where they are, under the other players'
  // volume.
  swung({ id, item, angle, charged, step }: { id: number; item: number; angle: number; charged?: 1; step?: number }): void {
    const { remotes, sounds } = this.game
    // Which of its weapon's attacks it was (the first, if the server does not say).
    const held = weaponOf(item as ItemId)
    const weapon = charged === 1 ? held : comboStep(held, step ?? 0)
    const them = remotes.positionOf(id, this.game.remoteTick)
    this.flashes.push({ id, weapon, angle, at: performance.now(), charged: charged === 1, ...(them ? { from: tilesOf(them) } : {}) })
    if (!them) return
    const from = { ...tilesOf(them), other: true }
    if (charged === 1) {
      sounds.play(chargedSound(weapon), from)
      // A rush's swipe, or a leap coming down, is heard where they get to.
      const landing = arrivalSound(weapon)
      if (landing && weapon.charged) {
        this.game.later((weapon.charged.windup + travelTicks(weapon.charged)) * TICK_MS, () => {
          const there = remotes.positionOf(id, this.game.remoteTick)
          if (there) sounds.play(landing, { ...tilesOf(there), other: true })
        })
      }
    } else if (isRanged(weapon)) {
      if (weapon.style === 'shot') sounds.play('attack/draw', from)
      this.game.later(weapon.windup * TICK_MS, () => sounds.play('attack/shoot', from))
    } else this.game.later(motionStartMs(weapon), () => sounds.play(attackSound(weapon), from))
  }

  // A player's pose while their latest attack is still being made (and this player's while they charge one).
  poseOf(id: number, now: number): PlayerPose | undefined {
    const flash = this.lastFlashOf(id)
    const into = flash ? intoFlash(flash, now) : 0
    if (flash && into < attackDurationMs(flash.weapon, flash.charged)) return attackPose(flash.weapon, into, flash.charged)
    const charging = this.charging
    if (id === this.game.mirror.playerId && charging) return chargePose(charging.weapon, now - charging.since, chargeMs(charging.weapon))
    return undefined
  }

  // How high a player is off the ground, leaping (a bronze hammer's charged attack): up and down again over its time in
  // the air, LEAP_HEIGHT tiles at the top.
  liftOf(id: number, now: number): number {
    const flash = this.lastFlashOf(id)
    const leap = flash?.charged && flash.weapon.charged?.kind === 'leap' ? flash.weapon.charged : undefined
    if (!flash || !leap) return 0
    const t = (now - flash.at - windupMs(flash.weapon, true)) / (travelTicks(leap) * TICK_MS)
    return t > 0 && t < 1 ? LEAP_HEIGHT * 4 * t * (1 - t) : 0
  }

  // The last attack a player made, of those still kept (see `drawSwishes`).
  private lastFlashOf(id: number): Flash | undefined {
    for (let i = this.flashes.length - 1; i >= 0; i--) if (this.flashes[i].id === id) return this.flashes[i]
    return undefined
  }

  // Into a frame's swishes: the one behind each weapon as it swings (forgetting the attacks that are over), tracing what
  // the attack covers, from where its player is now (this player at x, y, in tiles; the others as drawn at `tick`).
  drawSwishes(swishes: Swish[], now: number, x: number, y: number, tick: number): void {
    const flashes = this.flashes
    for (let i = flashes.length - 1; i >= 0; i--) if (intoFlash(flashes[i], now) > attackDurationMs(flashes[i].weapon, flashes[i].charged)) flashes.splice(i, 1)
    const where = new Map(this.game.remotes.positionsAt(tick).map((remote) => [remote.id, tilesOf(remote)]))
    where.set(this.game.mirror.playerId, { x, y })
    for (const flash of flashes) {
      // A charged attack from where it was made (a dash leaves its streak behind); anything else following its player,
      // as a rush's swipe and a leap's slam do (they come where the player gets to), and so does a charged attack that
      // steps them forward (its cone sliding along with them as they lunge).
      const chargedKind = flash.weapon.charged?.kind
      const goes = chargedKind === 'rush' || chargedKind === 'leap' || (chargedKind !== 'dash' && (flash.weapon.charged?.lunge ?? 0) > 0)
      const from = (flash.charged && !goes ? flash.from : undefined) ?? where.get(flash.id)
      const swish = from ? attackSwish(flash.weapon, from.x, from.y, flash.angle, intoFlash(flash, now), flash.charged) : undefined
      if (swish) swishes.push(swish)
    }
  }

  // Starts charging what is held, or drawing it (the server is told, to time it), slowing the player while it is held.
  // It is all timing, with nothing drawn to show it but the pose (and a soft cue in the sound when it is ready).
  private startCharge(): void {
    const weapon = this.heldWeapon()
    if (!this.game.session.welcomed || !weapon.charged) return
    if (weapon.style === 'shot' && ammoFor(weapon, this.game.predictedInventory()) === undefined) return void this.attack(weapon)
    const now = performance.now()
    this.charging = { slot: this.game.selection.slot, weapon, since: now, ready: false }
    this.drawnSince = now
    this.game.send({ k: 'charge', slot: this.game.selection.slot })
  }

  // An attack with `held`: whether it was made, or kept to be made the moment it can be. `aimed`: where it was aimed
  // when it was entered (from the player: see `aimOffset`), for one kept until it could be made.
  private attack(held: Weapon, charged = false, aimed = this.aimOffset()): boolean {
    const { hud, local, sounds } = this.game
    if (!this.game.session.welcomed) return false
    const now = performance.now()
    const { slot } = this.game.selection
    const ready = this.readyFor(held, charged, now)
    if (now < ready) {
      // Too soon: the latest entered is kept, and made as soon as it can be (see `update`), if that is the next of a
      // combo, or in the second half of the wait since the attack before.
      const goesOn = nextComboStep(held, this.combo, now) > 0
      if (!goesOn && now - this.lastAt < (ready - this.lastAt) / 2) return false
      this.buffered = { slot, weapon: held, charged, aim: aimed }
      return true
    }
    this.buffered = undefined
    if (held.style === 'shot' && ammoFor(held, this.game.predictedInventory()) === undefined) {
      if (now - this.noAmmoToldAt > 2_000) hud.toast(REFUSALS.noAmmo, 'error')
      this.noAmmoToldAt = now
      this.lastAt = now
      this.readyAt = now + 400
      this.combo = undefined
      return true
    }
    // A plain attack is the next of its weapon's combo; a charged attack, or another weapon's, starts it over.
    const step = charged ? 0 : nextComboStep(held, this.combo, now)
    const weapon = comboStep(held, step)
    const blow = (charged ? weapon.charged : undefined) ?? weapon
    const aim = { x: Math.round(local.position.x + aimed.x), y: Math.round(local.position.y + aimed.y) }
    const angle = Math.atan2(aim.y - local.position.y, aim.x - local.position.x)
    // How it steps the player forward: a lunge stopping short of what is in its way; a dash, a rush or a leap running
    // through it (the last two to the spot aimed at, no further than their range).
    const lunge = lungeOf(weapon, charged, Math.hypot(aim.x - local.position.x, aim.y - local.position.y))
    const distance = lunge ? (lunge.even ? lunge.distance : this.lungeRoom(angle, lunge.distance)) : 0
    // With the tick the creatures are drawn at, so the server judges the attack against where they are seen; and the
    // input it is made at, the last one made, so the server makes it from where the player stands now (see the attack
    // command). (Stepping forward, the point aimed at is sent well out ahead the same way, so a step past the mouse
    // never turns it round.)
    const far = Math.max(Math.hypot(aim.x - local.position.x, aim.y - local.position.y), distance + 2 * SUB)
    const sent =
      lunge && !lunge.even ? { x: Math.round(local.position.x + Math.cos(angle) * far), y: Math.round(local.position.y + Math.sin(angle) * far) } : aim
    this.game.send({
      k: 'attack',
      slot,
      x: sent.x,
      y: sent.y,
      seen: Math.max(0, Math.round(this.game.remoteTick)),
      at: local.lastInput,
      ...(charged ? { charged: 1 as const } : {}),
      ...(step ? { step } : {}),
    })
    // When it hits, or its shot flies: what it was drawn already, with the button held, it does not wait for again (as
    // the server has it: a shot, all of that; a blow, from when it could first have been made).
    const ranged = isRanged(weapon)
    const drawn = this.drawnSince === undefined ? 0 : Math.max(0, Math.floor((now - (ranged ? this.drawnSince : Math.max(this.drawnSince, ready))) / TICK_MS))
    const timing = attackTiming(weapon, charged, ranged || charged ? 0 : drawn)
    const hit = Math.max(0, timing.hit - (ranged ? drawn : 0)) * TICK_MS
    this.drawnSince = undefined
    this.lastAt = now
    this.readyAt = now + hit + blow.cooldown * TICK_MS
    const steps = held.combo?.steps.length ?? 1
    const chainAt = step + 1 < steps ? now + hit + weapon.chain * TICK_MS : this.readyAt
    this.combo = charged || !held.combo ? undefined : { key: held.key, step, at: chainAt, until: chainAt + held.combo.window * TICK_MS }
    // The player does not walk until a moment after the hit (its `endLag`), but for the steps it takes them, and what
    // they glide.
    this.glides = held.combo !== undefined && !(charged && chargedIs(weapon.charged?.kind, 'moves'))
    this.sendsOn = true
    this.stillUntil = now + hit + blow.endLag * TICK_MS
    this.slowUntil = this.stillUntil + ATTACK_SLOW_TICKS * TICK_MS
    this.pushes = []
    if (lunge && distance > 0) {
      this.pushes = Array.from({ length: timing.start }, () => undefined)
      for (const speed of lungeSteps(distance, lunge.ticks, lunge.even)) this.pushes.push({ angle, speed })
    }
    local.facing = angle
    this.flashes.push({ id: this.game.mirror.playerId, weapon, angle, at: now, charged, from: tilesOf(local.position), hit })
    const after = (wait: number, go: () => void): void => {
      if (wait <= 0) go()
      else this.game.later(wait, go)
    }
    // What it hits shows, and is heard, as it hits.
    const lands = (): void => {
      const area = attackArea(weapon, charged)
      if (area) this.showHits(area, angle, performance.now())
    }
    if (charged) {
      const landing = arrivalSound(weapon)
      after(landing ? 0 : windupMs(weapon, true), () => sounds.play(chargedSound(weapon)))
      after(hit, () => {
        if (landing) sounds.play(landing)
        lands()
      })
    } else if (ranged) {
      if (weapon.style === 'shot' && hit > 0) sounds.play('attack/draw')
      after(hit, () => sounds.play('attack/shoot'))
    } else {
      const full = hitMs(weapon)
      const start = hit < full ? drawnTo(weapon, hit) : 0
      after(((motionStartMs(weapon) - start) * hit) / Math.max(1, full - start), () => sounds.play(attackSound(weapon)))
      after(hit, lands)
    }
    return true
  }

  // Where the mouse points, from the player, in units (straight ahead of the player without a mouse).
  private aimOffset(): { x: number; y: number } {
    const { local, pointer, view } = this.game
    if (!pointer.at) return { x: Math.cos(local.facing) * SUB, y: Math.sin(local.facing) * SUB }
    // The ground under the mouse itself, not the middle of a tree or rock there, so the attack goes exactly that way.
    const world = view.aim(pointer.at)
    return { x: Math.round(world.x * SUB) - local.position.x, y: Math.round(world.y * SUB) - local.position.y }
  }

  // How far a melee attack's step forward (its `distance`, along `angle`) can go before it would take the player into a
  // creature: it stops LUNGE_SHORT short of touching it, so it brings them right up to what they are after and never
  // past it, with how far they glide that way besides. Judged where the creatures are drawn.
  private lungeRoom(angle: number, distance: number): number {
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const { position: from, moving } = this.game.local
    const going = Math.hypot(moving.x, moving.y)
    const glide = going > 0 ? (glideLength(moving) * Math.max(0, moving.x * ux + moving.y * uy)) / going : 0
    let room = distance
    for (const { info, x, y } of this.game.mobTracks.drawn()) {
      const dx = x - from.x
      const dy = y - from.y
      const along = dx * ux + dy * uy
      if (along <= 0) continue
      const across = Math.abs(dx * uy - dy * ux)
      const near = mobDef(info.kind).halfSize + PLAYER_HALF_SIZE + LUNGE_SHORT
      if (across < near) room = Math.min(room, Math.max(0, along - Math.sqrt(near * near - across * across) - glide))
    }
    return room
  }

  // What a swing is about to hit, shown at once (the server has the last word, a moment later): everything it reaches
  // shakes and throws up a spark, with the sound of what it is. Animals are not guessed at: they flash, spark and show
  // their damage only once the server says they were hurt (see Animals.heard), so the flash and the number always agree.
  private showHits(area: AttackArea, angle: number, now: number): void {
    const targets = tilesHitBy(this.game.mirror.world, area, this.game.local.position, angle)
    for (const target of targets) {
      this.effects.shake(target.id, now)
      this.effects.spark(target.x + 0.5, target.y + 0.5, hitColor(target.kind), now)
    }
    const first = targets[0]
    if (first) this.game.sounds.play(hitSound(first.kind))
  }
}
