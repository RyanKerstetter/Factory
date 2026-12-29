import {
  chargedIs,
  ATTACK_SLOW_TICKS,
  attackTicks,
  chainTicks,
  CHARGE_TICKS,
  comboStep,
  ammoFor,
  KEY_CHARGE,
  KEY_SLOW,
  lungeOf,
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
  type AttackArea,
  type ComboState,
  type ItemId,
  type Weapon,
} from '@factory/shared'
import { arrivalSound, attackSound, chargedSound, hitColor, hitSound } from './attack-feedback.ts'
import { attackArea, attackDurationMs, attackPose, attackSwish, chargePose, comesOutMs, windupMs } from './attack-shapes.ts'
import type { PlayerPose, Swish } from '../../render3d/frame.ts'
import { tilesOf, type Game } from '../context.ts'
import type { Effects } from './effects.ts'

// How far short of a contact hit's reach a melee lunge stops (units: see `lungeRoom`).
const LUNGE_SHORT = Math.round(0.1 * SUB)
// How high a player leaping (a bronze hammer's charged attack) goes at the top, in tiles (see `liftOf`).
const LEAP_HEIGHT = 1.1

// How long the attack button has to be held for the held weapon's charged attack: a little over its `charge` (see
// CHARGE_TICKS), so the server, counting in ticks, always agrees it was held long enough.
const chargeMs = (weapon: Weapon): number => (weapon.charged?.charge ?? CHARGE_TICKS) * TICK_MS + 40

// An attack being made, for its player's arms' swing and the swish behind the weapon: whose, with what, which way, and
// since when (page time). `charged`: a charged attack, drawn from where it was made, `from` (tiles); `left`: a jab with
// the left fist.
type Flash = { id: number; weapon: Weapon; angle: number; at: number; charged?: boolean; from?: { x: number; y: number }; left?: boolean }

// Attacking (see weapons.ts): the left button attacks with what is held, aimed at the mouse, and holding it keeps
// attacking as the cooldown allows. A shot (bow, sling) has a short windup first (the bow drawn, the sling whirled once
// round), which the server waits out too before it lets fly. Every attack shares one cooldown. What it hits is the
// server's to say: the page draws the swing and plays its sound at once. (The right button never attacks: it is for
// using things, whatever is held: see use.ts.) And the attacks the other players make, as the server tells of them.
export class Attacks {
  // When the next attack can be made (page time), but for the next step of an attack sequence (see `readyFor`).
  private readyAt = 0
  // When the last attack was made (page time): an attack is kept to be made next only in the second half of the wait
  // from then until the next can be made (see `attack`).
  private lastAt = 0
  // Until when the player is slowed by having just attacked (see ATTACK_SLOW_TICKS).
  private slowUntil = 0
  // Until when the player stands still, making an attack (until it comes out).
  private stillUntil = 0
  // When the player was last told they have nothing to shoot.
  private noAmmoToldAt = Number.NEGATIVE_INFINITY
  // Where the player is in their weapon's attack sequence (page time: see `combo` in weapons.ts).
  private combo: ComboState | undefined
  // The attack button held down to charge the held weapon's charged attack: with what, in which slot, since when (page
  // time), and whether it is ready (its sound has played).
  private charging: { slot: number; weapon: Weapon; since: number; ready: boolean } | undefined
  // An attack entered before the next could be made (in the second half of the wait for it; not a ranged one): with
  // what, in which slot, whether charged, and where it was aimed (from the player, in units: see `aimOffset`), so
  // moving the mouse after does not turn it. It is made the moment it can be (see `update`), unless another slot is
  // picked first.
  private buffered: { slot: number; weapon: Weapon; charged: boolean; aim: { x: number; y: number } } | undefined
  // The steps attacks take the player (see lungeOf: a lunge, a dash), one a tick, played with the movement.
  private readonly pushes: Array<{ angle: number; speed: number }> = []
  // The attacks being made, by this player and the others, each for as long as it takes (see attackDurationMs).
  private readonly flashes: Flash[] = []
  // Each player's punches (jabs) so far, so they come from the right fist and the left in turn.
  private readonly punches = new Map<number, number>()

  constructor(
    private readonly game: Game,
    private readonly effects: Effects,
  ) {}

  // What the player attacks with: what is held, if it is a weapon or a tool; with anything else, or nothing, a punch (see
  // weaponOf).
  heldWeapon(): Weapon {
    return weaponIn(this.game.predictedInventory(), this.game.selection.slot)
  }

  // The left button pressed: a weapon with a charged attack charges while it is down and attacks when it is let go (see
  // `startCharge`); anything else attacks at once.
  press(): void {
    if (this.heldWeapon().charged) this.startCharge()
    else this.pressAttack()
  }

  // The left button let go: a charge held long enough goes as the charged attack, one let go sooner (a click) as the
  // plain attack (either kept for a moment, if it is a little too soon: see `attack`).
  release(): void {
    const held = this.charging
    this.charging = undefined
    if (!held || held.slot !== this.game.selection.slot) return
    this.attack(held.weapon, performance.now() - held.since >= chargeMs(held.weapon))
  }

  // A charge given up, and an attack kept to be made, with no attack (the game paused, the page left behind).
  cancelCharge(): void {
    this.charging = undefined
    this.buffered = undefined
  }

  // Each frame: a charge given up once another slot is picked, and its sound once it is ready to let go; an attack
  // entered too soon made once it can be (given up once another slot is picked); and, while the left button is
  // held (`held`) with nothing to charge (fists, a tool), attacking again as the cooldown allows. (Crops are harvested
  // by what the attack covers, like anything else.)
  update(now: number, held: boolean): void {
    if (this.charging && this.charging.slot !== this.game.selection.slot) this.charging = undefined
    if (this.charging && !this.charging.ready && this.chargeIsReady(now)) {
      this.charging.ready = true
      this.game.sounds.play('charge/ready')
    }
    if (this.buffered && this.buffered.slot !== this.game.selection.slot) this.buffered = undefined
    if (this.buffered && now >= this.readyFor(this.buffered.weapon, this.buffered.charged, now)) {
      const { weapon, charged, aim } = this.buffered
      this.buffered = undefined
      this.attack(weapon, charged, aim)
    }
    if (held && !this.charging && !this.heldWeapon().charged && now >= this.readyFor(this.heldWeapon(), false, now)) this.pressAttack()
  }

  // When an attack with `held` (`charged`, or not) can be made: the next step of its attack sequence once the step
  // before's lunge is over (see chainTicks); anything else, starting the sequence over too, once the cooldown is.
  private readyFor(held: Weapon, charged: boolean, now: number): number {
    const combo = this.combo
    return !charged && held.combo && combo && nextComboStep(held, combo, now) > 0 ? combo.at : this.readyAt
  }

  // What attacking does to the player's movement on a tick (see LocalPlayer.step): the next step an attack takes them
  // (it moves them instead of the keys); whether they stand still, until the attack comes out (a shot's windup, until
  // it flies); and the keys' flags: slowed just after an attack (and through a shot's windup), so a fight cannot be run
  // from with the weapon swinging, and slowed more while charging one.
  nextPush(): { angle: number; speed: number } | undefined {
    return this.pushes.shift()
  }

  holdsStill(now: number): boolean {
    return now < this.stillUntil
  }

  keyFlags(now: number): number {
    return (now < this.slowUntil ? KEY_SLOW : 0) | (this.charging ? KEY_CHARGE : 0)
  }

  // Which fist a punch (a jab: bare fists, fist wraps) is thrown with: a step of an attack sequence's by the step (the
  // first the right, the second the left, and so on), so starting over is the right again; any other punch the right and
  // the left in turn, each player's own.
  private whichFist(id: number, weapon: Weapon, charged: boolean | undefined, step?: number): { left?: boolean } {
    if (weapon.basic !== 'jab' || charged) return {}
    const count = step ?? this.punches.get(id) ?? 0
    this.punches.set(id, count + 1)
    return count % 2 === 1 ? { left: true } : {}
  }

  // Another player's attack, as the server tells of it: drawn, and heard from where they are, under the other players'
  // volume.
  swung({ id, item, angle, charged, step }: { id: number; item: number; angle: number; charged?: 1; step?: number }): void {
    const { remotes, sounds } = this.game
    // A plain attack with a weapon that has an attack sequence: the step it was (the first if the server does not say).
    const held = weaponOf(item as ItemId)
    const weapon = charged !== 1 && held.combo ? comboStep(held, step ?? 0) : held
    const them = remotes.positionOf(id, this.game.remoteTick)
    this.flashes.push({
      id,
      weapon,
      angle,
      at: performance.now(),
      charged: charged === 1,
      ...(them ? { from: tilesOf(them) } : {}),
      ...this.whichFist(id, weapon, charged === 1, charged !== 1 && held.combo ? (step ?? 0) : undefined),
    })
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
    } else if (weapon.basic === 'shot' || weapon.basic === 'cast') {
      if (weapon.basic === 'shot') sounds.play('attack/draw', from)
      this.game.later(weapon.windup * TICK_MS, () => sounds.play('attack/shoot', from))
    } else sounds.play(attackSound(weapon), from)
  }

  // A player's pose while their latest attack is still being made (and this player's while they charge one).
  poseOf(id: number, now: number): PlayerPose | undefined {
    const flash = this.lastFlashOf(id)
    if (flash && now - flash.at < attackDurationMs(flash.weapon, flash.charged)) {
      const pose = attackPose(flash.weapon, now - flash.at, flash.charged)
      return flash.left && pose.kind === 'thrust' ? { ...pose, left: true } : pose
    }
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
    for (let i = flashes.length - 1; i >= 0; i--) if (now - flashes[i].at > attackDurationMs(flashes[i].weapon, flashes[i].charged)) flashes.splice(i, 1)
    const where = new Map(this.game.remotes.positionsAt(tick).map((remote) => [remote.id, tilesOf(remote)]))
    where.set(this.game.mirror.playerId, { x, y })
    for (const flash of flashes) {
      // A charged attack from where it was made (a dash leaves its streak behind); anything else following its player,
      // as a rush's swipe and a leap's slam do (they come where the player gets to), and so does a charged attack that
      // steps them forward (its cone sliding along with them as they lunge).
      const chargedKind = flash.weapon.charged?.kind
      const goes = chargedKind === 'rush' || chargedKind === 'leap' || (chargedKind !== 'dash' && (flash.weapon.charged?.lunge ?? 0) > 0)
      const from = (flash.charged && !goes ? flash.from : undefined) ?? where.get(flash.id)
      const swish = from ? attackSwish(flash.weapon, from.x, from.y, flash.angle, now - flash.at, flash.charged) : undefined
      if (swish) swishes.push(swish)
    }
  }

  // An attack with what is held (see `heldWeapon`).
  private pressAttack(): void {
    this.attack(this.heldWeapon())
  }

  // The attack button pressed down with a weapon that has a charged attack: nothing is swung yet; it starts charging
  // (the server is told, to time it), slowing the player while it is held. It is all timing, with nothing drawn to show
  // it (only a soft cue in the sound when it is ready): let go once it is ready (chargeMs, and the cooldown over) and the
  // charged attack goes; let go before (a click) and the plain attack goes instead (see `release`).
  private startCharge(): void {
    const inventory = this.game.predictedInventory()
    const weapon = this.heldWeapon()
    if (!this.game.session.welcomed || !weapon.charged) return
    if (weapon.basic === 'shot' && ammoFor(weapon, inventory) === undefined) return void this.attack(weapon)
    this.charging = { slot: this.game.selection.slot, weapon, since: performance.now(), ready: false }
    this.game.send({ k: 'charge', slot: this.game.selection.slot })
  }

  private chargeIsReady(now: number): boolean {
    return this.charging !== undefined && now - this.charging.since >= chargeMs(this.charging.weapon) && now >= this.readyAt
  }

  // `aimed`: where it was aimed when it was entered (from the player: see `aimOffset`), for one kept until it could be
  // made.
  private attack(held: Weapon, charged = false, aimed = this.aimOffset()): void {
    const { hud, local, sounds } = this.game
    if (!this.game.session.welcomed) return
    const now = performance.now()
    const ready = this.readyFor(held, charged, now)
    if (now < ready) {
      // Too soon: kept, and made the moment it can be (see `update`; the latest entered is the one made), if it is in
      // the second half of the wait since the attack before and is not ranged (a shot, a cast, a throw, a blast: those
      // are let go, so one is never loosed after the moment it was meant for).
      const kind = charged ? held.charged?.kind : undefined
      const ranged = charged ? chargedIs(kind, 'flies') : held.basic === 'shot' || held.basic === 'cast'
      if (!ranged && now - this.lastAt >= (ready - this.lastAt) / 2) this.buffered = { slot: this.game.selection.slot, weapon: held, charged, aim: aimed }
      return
    }
    this.buffered = undefined
    if (held.basic === 'shot' && ammoFor(held, this.game.predictedInventory()) === undefined) {
      if (now - this.noAmmoToldAt > 2_000) hud.toast(REFUSALS.noAmmo, 'error')
      this.noAmmoToldAt = now
      this.lastAt = now
      this.readyAt = now + 400
      return
    }
    // A plain attack with a weapon that has an attack sequence is its next step (each an attack of its own: see `combo`
    // in weapons.ts); a charged attack, or any other weapon's, starts the sequence over.
    const step = !charged && held.combo ? nextComboStep(held, this.combo, now) : undefined
    const weapon = step === undefined ? held : comboStep(held, step)
    const aim = { x: Math.round(local.position.x + aimed.x), y: Math.round(local.position.y + aimed.y) }
    const angle = Math.atan2(aim.y - local.position.y, aim.x - local.position.x)
    // A melee attack's step forward (a lunge; not a dash, a rush or a leap, which run through): how far (stopping short
    // of walking into what hits on contact), and over how many ticks (0: none).
    const lunge = lungeOf(weapon, charged, Math.hypot(aim.x - local.position.x, aim.y - local.position.y))
    const kind = charged ? weapon.charged?.kind : undefined
    const dash = chargedIs(kind, 'moves')
    // A lunge, then (its end lag) a slide on, braking from the lunge's speed to a stop over `brake` ticks: the whole
    // way kept short of walking into what hits on contact (the lunge and the slide shortened alike).
    const brake = lunge && !dash ? lunge.brake : 0
    const slide = (distance: number): number => (lunge ? ((distance / lunge.ticks) * brake) / 2 : 0)
    const wanted = lunge ? lunge.distance : 0
    const room = lunge && !dash ? this.lungeRoom(angle, wanted + slide(wanted)) : wanted
    const distance = lunge && !dash && wanted + slide(wanted) > 0 ? (wanted * room) / (wanted + slide(wanted)) : wanted
    const steps = lunge && !dash && distance > 0 ? lunge.ticks : 0
    // How many of its steps the hit comes after (its `lungeHit` of the way through the lunge).
    const hitStep = steps > 0 ? lunge!.hit : 0
    // With the tick the creatures are drawn at, so the server judges the attack against where they are seen (as they
    // will be drawn when the hit comes out).
    const seen = Math.max(0, Math.round(this.game.remoteTick)) + hitStep
    // With the input it is made at: the last input made, so the server makes it from where the player stands now; or,
    // lunging, the step the hit comes out at, so it comes from where that has taken them. (Lunging, the point aimed at
    // is sent well out ahead the same way, so a step past the mouse never turns it round.)
    const slot = this.game.selection.slot
    const far = Math.max(Math.hypot(aim.x - local.position.x, aim.y - local.position.y), distance + slide(distance) + 2 * SUB)
    const sent = steps > 0 ? { x: Math.round(local.position.x + Math.cos(angle) * far), y: Math.round(local.position.y + Math.sin(angle) * far) } : aim
    this.game.send({
      k: 'attack',
      slot,
      x: sent.x,
      y: sent.y,
      seen,
      at: local.lastInput + hitStep,
      ...(charged ? { charged: 1 as const } : {}),
      ...(step ? { step } : {}),
    })
    // How long before it goes (a charged shot was drawn while the button was held: it flies at once, as its windup is 0).
    const windup = windupMs(weapon, charged)
    // As long as the server holds them to (a rush's or a leap's travel too: see attackTicks), so the next one is never
    // shown and then refused.
    this.lastAt = now
    this.readyAt = now + attackTicks(weapon, charged && weapon.charged !== undefined) * TICK_MS
    // The next step can be made once this one's lunge is over (see chainTicks), until its window after that.
    const chainAt = now + chainTicks(weapon) * TICK_MS
    this.combo = step === undefined ? undefined : { key: held.key, step, at: chainAt, until: chainAt + held.combo!.window * TICK_MS }
    this.slowUntil = now + windup + ATTACK_SLOW_TICKS * TICK_MS
    // The player stands still until the attack comes out (a shot's windup, until it flies; a rush or a leap, until they
    // are there), and is free to move from then on, the rest of the swing following them; a melee attack steps them
    // forward as it is made (a dash runs them through), which also cuts short walking backwards as they swing. A melee
    // attack made standing (fists, a tool: one that does not lunge) stops them dead, holding them still for its whole
    // swing; and a step of an attack sequence with another after it holds them still until that one can be made (see
    // chainTicks), so they cannot back off waiting for it.
    const standing = !charged && weapon.basic !== 'shot' && weapon.basic !== 'cast' && weapon.lunge === 0
    const another = step !== undefined && step + 1 < held.combo!.steps.length
    this.stillUntil = Math.max(now + comesOutMs(weapon, charged), standing ? now + attackDurationMs(weapon) : 0, another ? chainAt : 0)
    local.facing = angle
    this.flashes.push({
      id: this.game.mirror.playerId,
      weapon,
      angle,
      at: now,
      charged,
      from: tilesOf(local.position),
      ...this.whichFist(this.game.mirror.playerId, weapon, charged, step),
    })
    // (A rush or a leap goes to the spot aimed at, no further than its range.) A step forward stops short of walking into
    // what hits on contact; a dash (a rush, a leap) runs through as it is meant to.
    if (lunge) {
      this.pushes.length = 0
      if (distance > 0) {
        const speed = distance / lunge.ticks
        for (let i = 0; i < lunge.ticks; i++) this.pushes.push({ angle, speed })
        // The end lag: sliding on, slower each tick, to a stop (the keys do nothing meanwhile, even once it is too slow
        // to move them at all).
        for (let i = 0; i < brake; i++) this.pushes.push({ angle, speed: speed * (1 - (i + 1) / (brake + 1)) })
      }
    }
    // What it hits shows (and is heard) once its windup is over and its lunge done (from where that takes the player; a
    // rush's or a leap's once it has got there).
    const lunged = windup + hitStep * TICK_MS
    const after = (go: () => void, wait = lunged): void => {
      if (wait <= 0) go()
      else this.game.later(wait, go)
    }
    if (charged) {
      const landing = arrivalSound(weapon)
      if (landing && weapon.charged) {
        sounds.play(chargedSound(weapon))
        after(
          () => {
            sounds.play(landing)
            const area = attackArea(weapon, true)
            if (area) this.showHits(area, angle, performance.now())
          },
          windup + travelTicks(weapon.charged) * TICK_MS,
        )
        return
      }
      after(() => {
        sounds.play(chargedSound(weapon))
        const area = attackArea(weapon, true)
        if (area) this.showHits(area, angle, performance.now())
      })
      return
    }
    if (weapon.basic === 'shot' || weapon.basic === 'cast') {
      if (weapon.basic === 'shot') sounds.play('attack/draw')
      after(() => sounds.play('attack/shoot'))
    } else {
      after(() => {
        sounds.play(attackSound(weapon))
        const area = attackArea(weapon, false)
        if (area) this.showHits(area, angle, performance.now())
      })
    }
  }

  // Where the mouse points, from the player, in units (straight ahead of the player without a mouse).
  private aimOffset(): { x: number; y: number } {
    const { local, pointer, view } = this.game
    if (!pointer.at) return { x: Math.cos(local.facing) * SUB, y: Math.sin(local.facing) * SUB }
    // The ground under the mouse itself, not the middle of a tree or rock there, so the attack goes exactly that way.
    const world = view.aim(pointer.at)
    return { x: Math.round(world.x * SUB) - local.position.x, y: Math.round(world.y * SUB) - local.position.y }
  }

  // How far a melee attack's step forward (its `distance`, along `angle`) can go before it would take the player
  // within the reach of something that hits on contact, with no windup: a mummy's blow, a wolf's or scarab's bite (one
  // after a player). It stops LUNGE_SHORT short of that reach (none at all if they are in it already and stepping
  // towards it), so a lunge never walks them into a hit. Judged where the creatures are drawn.
  private lungeRoom(angle: number, distance: number): number {
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const from = this.game.local.position
    let room = distance
    const limit = (x: number, y: number, reach: number): void => {
      const dx = x - from.x
      const dy = y - from.y
      const along = dx * ux + dy * uy
      if (along <= 0) return
      const across = Math.abs(dx * uy - dy * ux)
      const r = reach + LUNGE_SHORT
      if (across >= r) return
      room = Math.min(room, Math.max(0, along - Math.sqrt(r * r - across * across)))
    }
    for (const { info, x, y } of this.game.mobTracks.drawn()) {
      const def = mobDef(info.kind)
      if (def.fight?.attack.kind === 'melee') limit(x, y, def.halfSize + PLAYER_HALF_SIZE + def.fight.attack.reach)
      else if (def.hunt && info.angry) limit(x, y, def.halfSize + PLAYER_HALF_SIZE + def.hunt.reach)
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
