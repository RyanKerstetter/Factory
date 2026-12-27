import {
  BUILDINGS,
  isHammered,
  BUGS,
  bugOfItem,
  rodOf,
  CATCHABLE_BEES,
  dugGroundAt,
  tileMiddle,
  handPut,
  castingStage,
  checkPlace,
  crucibleHolds,
  floorDiv,
  getItem,
  hasInventory,
  isFood,
  isLunchbox,
  isMolten,
  lunchOf,
  isPotion,
  isRaftItem,
  isWithinReach,
  itemId,
  nearWaystone,
  NO_ITEM,
  onRaft,
  playerMaxHealth,
  FOOD_COOLDOWN_TICKS,
  foodCoolsDown,
  FOOD_SLOT,
  pourOut,
  RACK_OUTPUT,
  rackRecipe,
  raftAt,
  raftFits,
  REFUSALS,
  roomFor,
  SUB,
  takesBuckets,
  TICK_MS,
  toolIn,
  waterAt,
  type Direction,
  type Entity,
  type Inventory,
  type ItemId,
  type RaftPose,
  type Refusal,
  type Slot,
} from '@factory/shared'
import type { Game } from '../context.ts'
import { tiedFences } from '../creatures/ropes.ts'

// Which side of tile x, y a point (tiles) is nearest: the end of a pipe there that a wrench sets.
function sideUnder(point: { x: number; y: number }, x: number, y: number): Direction {
  const dx = point.x - (x + 0.5)
  const dy = point.y - (y + 0.5)
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 2) : dy >= 0 ? 1 : 3
}

// Using things: the right button, which uses what is under the mouse, whatever is held (opening a chest or a station,
// leading an animal or a raft, tying one to a fence, pouring metal, filling a bucket); putting down what is held, with
// the left button (a building, an acorn or berries planted, a seed in farmland, a raft on the water); and eating: food
// from the food slot (F), or the food or potion held (the attack button).
export class Use {
  // Tying something to a fence: the fence right clicked first, kept until the next right click (on an animal or a raft
  // to tie it to the fence, or anywhere else to give up).
  private tyingTo: number | undefined
  // When the player can eat again (page time), and the food they ate last (shown over the food slot as the cooldown
  // runs down).
  private foodReadyAt = 0
  private foodTaken = NO_ITEM
  // When each tile this player turned with a spade was turned (page time, by "x,y"): not again for a while (see BUGS).
  private readonly turned = new Map<string, number>()

  constructor(
    private readonly game: Game,
    private readonly stage: HTMLElement,
  ) {}

  // The right button pressed over a tile (`ctrl`: with Ctrl held).
  click(tile: { x: number; y: number }, ctrl: boolean): void {
    const { hud, mirror, send } = this.game
    const animal = this.game.pointer.animal
    const raft = animal === undefined ? this.raftUnderPointer() : undefined
    if (this.tyingTo !== undefined) {
      const fence = this.tyingTo
      this.tyingTo = undefined
      if (animal !== undefined) send({ k: 'tie', fence, animal })
      else if (raft !== undefined) send({ k: 'tie', fence, raft })
      else if (mirror.world.entityAt(tile.x, tile.y)?.id !== fence) hud.toast('Nothing tied: right click an animal or a raft after the fence.')
      return
    }
    if (ctrl && animal === undefined && this.quickUse(tile.x, tile.y)) return
    // An animal: a rope put on it (or taken off), or it is milked.
    if (animal !== undefined) send({ k: 'interact', animal, slot: this.game.selection.slot })
    else if (raft === undefined || !this.raftClicked(raft)) this.useAt(tile.x, tile.y, false)
  }

  // The right button held down and dragged onto another tile: what is held is hung or stacked there too, if it is
  // something hung on a drying rack or stacked on a stack of bricks (see `holdsHung`), passing quietly over where it
  // cannot.
  drag(tile: { x: number; y: number }): void {
    if (this.game.pointer.animal === undefined) this.useAt(tile.x, tile.y, true)
  }

  // Whether the picked slot holds something hung on a drying rack or stacked on a stack of bricks with the right button
  // (so a drag goes on doing it).
  holdsHung(): boolean {
    const held = this.game.predictedInventory().slots[this.game.selection.slot]
    const item = held && held.count > 0 ? getItem(held.item) : undefined
    return item !== undefined && (rackRecipe(item.id) !== undefined || item.places === 'bricks')
  }

  // Whether the picked slot holds something the left button puts down (a building, a plant, a seed for farmland, a
  // raft) rather than attacking with it.
  holdsPutDown(): boolean {
    const held = this.game.predictedInventory().slots[this.game.selection.slot]
    const item = held && held.count > 0 ? getItem(held.item) : undefined
    return item !== undefined && (item.places !== undefined || item.crop !== undefined || isRaftItem(item.id))
  }

  // The left button pressed over a tile holding something put down (see `holdsPutDown`), or held and dragged onto
  // another (`quiet`): it goes down there (an acorn is planted, a seed goes in farmland; a raft goes on the water,
  // where the mouse is, its middle there). A click says why not; a drag passes quietly over where it cannot, and over
  // an animal under the mouse.
  putDown(tile: { x: number; y: number }, quiet: boolean): void {
    const { hud, local, mirror, pointer, prediction, send, sounds, view } = this.game
    const { x, y } = tile
    if (!this.game.session.welcomed || this.game.inFog(x, y) || this.game.pointer.animal !== undefined) return
    const slot = this.game.selection.slot
    const inventory = this.game.predictedInventory()
    const held = inventory.slots[slot]
    if (!held || held.count === 0) return
    // A raft goes down on the water, on the player's rope.
    if (isRaftItem(held.item)) {
      if (quiet) return
      const spot = pointer.at ? this.raftSpot(view.pick(pointer.at)) : { why: 'raftWater' as const }
      if ('why' in spot) return void hud.toast(REFUSALS[spot.why], 'error')
      send({ k: 'place', x: floorDiv(spot.pose.x, SUB), y: floorDiv(spot.pose.y, SUB), slot, at: { x: spot.pose.x, y: spot.pose.y } })
      sounds.play('plant')
      return
    }
    if (!getItem(held.item).places && getItem(held.item).crop === undefined) {
      if (!quiet) hud.toast(REFUSALS.notPlaceable, 'error')
      return
    }
    if (prediction.occupies(x, y)) return
    const check = checkPlace(mirror.world, local.position, inventory, slot, x, y, mirror.terrain)
    if (!check.ok) {
      if (!quiet) hud.toast(REFUSALS[check.why], 'error')
      return
    }
    // Turned the way R has it, if it turns.
    const places = getItem(held.item).places
    const dir = places ? this.game.selection.facingFor(places) : 0
    send({ k: 'place', x, y, slot, ...(dir ? { dir } : {}) })
    sounds.play('plant')
  }

  // Where a raft put down at a point (in tiles: the mouse's) goes (its middle there), as the page sees it, or why it
  // cannot: out of reach, or not all on open water clear of the other rafts.
  raftSpot(point: { x: number; y: number }): { pose: RaftPose } | { why: Refusal } {
    const { local, mirror, raftTracks } = this.game
    if (!isWithinReach(local.position, Math.floor(point.x), Math.floor(point.y))) return { why: 'reach' }
    const terrain = mirror.terrain
    const others = raftTracks.posesAt(this.game.remoteTick).map((raft) => raft.pose)
    const pose = raftAt(point.x * SUB, point.y * SUB)
    return terrain && raftFits(pose, (tx, ty) => waterAt(terrain, tx, ty), others) ? { pose } : { why: 'raftWater' }
  }

  // F: eats the food in the food slot.
  drink(): void {
    this.eatFrom(FOOD_SLOT)
  }

  // The attack button pressed holding food, or a lunchbox: it is eaten instead of attacking with it (a lunchbox,
  // everything in it). Gives whether what is held is food or a lunchbox.
  eatHeld(): boolean {
    const slot = this.game.selection.slot
    const held = this.game.predictedInventory().slots[slot]
    if (slot < 0 || !held || held.count === 0) return false
    if (isLunchbox(held.item)) {
      this.eatLunchbox(slot, held)
      return true
    }
    if (!isFood(held.item)) return false
    this.eatFrom(slot)
    return true
  }

  // The attack button pressed holding a spade (the tile under the mouse dug up, or put back: see bugs.ts), the building
  // hammer (a swing at what was built there), or a bug or a bee (let go where the mouse is). Gives whether what is held
  // is one of those (it does not attack then).
  useHeld(tile: { x: number; y: number }): boolean {
    const slot = this.game.selection.slot
    const inventory = this.game.predictedInventory()
    const held = inventory.slots[slot]
    if (slot < 0 || !held || held.count === 0) return false
    if (toolIn(inventory, slot) === 'spade') {
      this.dig(tile, slot)
      return true
    }
    if (toolIn(inventory, slot) === 'building-hammer') {
      this.hammer(tile, slot)
      return true
    }
    if (bugOfItem(held.item) || CATCHABLE_BEES.includes(getItem(held.item).key)) {
      this.release(slot)
      return true
    }
    if (rodOf(held.item)) {
      this.cast(slot)
      return true
    }
    return false
  }

  // Whether a tile is one the spade held can dig (or put back) now: in its reach, grass or sand with nothing on it.
  canDig(tile: { x: number; y: number }): boolean {
    const { local, mirror } = this.game
    const middle = tileMiddle(tile.x, tile.y)
    if (Math.hypot(middle.x - local.position.x, middle.y - local.position.y) > BUGS.spadeReach) return false
    if (!mirror.terrain || this.game.inFog(tile.x, tile.y) || !dugGroundAt(mirror.terrain, tile.x, tile.y)) return false
    return !mirror.world.entityAt(tile.x, tile.y) && !mirror.world.floorAt(tile.x, tile.y)
  }

  private dig(tile: { x: number; y: number }, slot: number): void {
    const { hud, local, sounds } = this.game
    const middle = tileMiddle(tile.x, tile.y)
    if (Math.hypot(middle.x - local.position.x, middle.y - local.position.y) > BUGS.spadeReach) return void hud.toast(REFUSALS.reach, 'error')
    if (!this.canDig(tile)) return void hud.toast(REFUSALS.cannotDig, 'error')
    const now = performance.now()
    const key = `${tile.x},${tile.y}`
    if (now < (this.turned.get(key) ?? -Infinity) + BUGS.spadeCooldown * TICK_MS) return void hud.toast(REFUSALS.digTooSoon, 'error')
    this.turned.set(key, now)
    this.game.send({ k: 'dig', x: tile.x, y: tile.y, slot })
    sounds.play('plant')
  }

  // What the building hammer would swing at on a tile: what stands there if it was built (or is a camp), else the floor
  // under it; undefined out of reach or with nothing built there.
  hammerTarget(tile: { x: number; y: number }): Entity | undefined {
    const { local, mirror } = this.game
    if (!isWithinReach(local.position, tile.x, tile.y) || this.game.inFog(tile.x, tile.y)) return undefined
    const target = mirror.world.entityAt(tile.x, tile.y) ?? mirror.world.floorAt(tile.x, tile.y)
    return target && isHammered(target.kind) ? target : undefined
  }

  private hammer(tile: { x: number; y: number }, slot: number): void {
    const { hud, local, sounds } = this.game
    if (!isWithinReach(local.position, tile.x, tile.y)) return void hud.toast(REFUSALS.reach, 'error')
    if (!this.hammerTarget(tile)) return void hud.toast(REFUSALS.nothingBuilt, 'error')
    this.game.send({ k: 'hammer', x: tile.x, y: tile.y, slot })
    sounds.play('punch/wood')
  }

  // A bug (or a bee) held let go where the mouse is, within reach.
  private release(slot: number): void {
    const { hud, local, pointer, sounds, view } = this.game
    if (!pointer.at) return
    const point = view.pick(pointer.at)
    if (!isWithinReach(local.position, Math.floor(point.x), Math.floor(point.y))) return void hud.toast(REFUSALS.reach, 'error')
    this.game.send({ k: 'release', slot, x: Math.round(point.x * SUB), y: Math.round(point.y * SUB) })
    sounds.play('move')
  }

  // A fishing rod (in slot `slot`): the line cast toward where the mouse is, or, with a line out, reeled in (see the
  // room's fishing.ts; the server says if it cannot be). (With a fish on, the press pulls it instead: see reeling.ts.)
  private cast(slot: number): void {
    const { pointer, sounds, view } = this.game
    if (!pointer.at) return
    const point = view.pick(pointer.at)
    this.game.send({ k: 'cast', slot, x: Math.round(point.x * SUB), y: Math.round(point.y * SUB) })
    sounds.play('attack/swing')
  }

  // Eats everything in the lunchbox in a slot, from its left slot to its right, as the server would (see its
  // `eatLunchbox`): what cannot be eaten now stays in it. As near as the page can tell: the server has the last word.
  private eatLunchbox(slot: number, lunchbox: Slot): void {
    const { hud, session, sounds } = this.game
    const now = performance.now()
    let health = session.health
    const most = playerMaxHealth(this.game.predictedInventory(), session.truesight)
    let foodReady = now >= this.foodReadyAt
    let eaten = 0
    let sight = false
    for (const stack of lunchOf(lunchbox).slots) {
      for (let i = 0; i < stack.count; i++) {
        const food = getItem(stack.item)
        if (food.hurts !== undefined && health <= food.hurts) break
        if (foodCoolsDown(food.id)) {
          if (!foodReady || (food.heals && !food.effect && !food.hurts && health >= most)) break
          foodReady = false
          this.foodReadyAt = now + FOOD_COOLDOWN_TICKS * TICK_MS
          this.foodTaken = food.id
        }
        if (food.hurts !== undefined) health -= food.hurts
        if (food.heals) health = Math.min(most, health + food.heals)
        if (food.truesight) sight = true
        eaten++
      }
    }
    if (eaten === 0) {
      hud.toast(REFUSALS.lunchboxEmpty, 'error')
      sounds.play('craft/fail')
      return
    }
    this.game.send({ k: 'eat', slot })
    if (sight) session.expectingSight = true
    sounds.play('eat')
  }

  // Eats one of what is in a slot, as the server would let them (else just a sound, or what is in the way said): food
  // that works at once once the cooldown is over (food that only heals, only when they are hurt), a soup whenever, a
  // potion whenever (never from the food slot), what works for a while taking the place of one of its kind still
  // working, from the start; food that hurts (a truesight flesh) so long as it would not knock them out.
  private eatFrom(slot: number): void {
    const { hud, session, sounds } = this.game
    const held = this.game.predictedInventory().slots[slot]
    const food = held && held.count > 0 && isFood(held.item) ? getItem(held.item) : undefined
    const now = performance.now()
    const refuse = (why?: Refusal): void => {
      if (why) hud.toast(REFUSALS[why], 'error')
      sounds.play('craft/fail')
    }
    if (!food) return refuse()
    const potion = isPotion(food.id)
    if (slot === FOOD_SLOT && potion) return refuse('potionInFoodSlot')
    if (food.hurts !== undefined && session.health <= food.hurts) return refuse('wouldKill')
    if (foodCoolsDown(food.id)) {
      if (now < this.foodReadyAt) return refuse()
      const onlyHeals = food.heals && !food.effect && food.hurts === undefined
      if (onlyHeals && session.health >= playerMaxHealth(this.game.predictedInventory(), session.truesight)) return refuse()
      this.foodReadyAt = now + FOOD_COOLDOWN_TICKS * TICK_MS
      this.foodTaken = food.id
    }
    this.game.send({ k: 'eat', slot })
    if (food.truesight) session.expectingSight = true
    sounds.play('eat')
  }

  // The food eaten last while the cooldown runs: what it was, how far through the cooldown it is (0 to 1), and how long
  // is left (ms); undefined once more can be eaten.
  foodCooldown(now: number): { item: ItemId; done: number; left: number } | undefined {
    const left = this.foodReadyAt - now
    if (left <= 0 || this.foodTaken === NO_ITEM) return undefined
    return { item: this.foodTaken, done: 1 - left / (FOOD_COOLDOWN_TICKS * TICK_MS), left }
  }

  // How far the cooldown on food is over, 0 to 1 (for the hotbar's food slot).
  foodReady(now: number): number {
    return 1 - Math.max(0, this.foodReadyAt - now) / (FOOD_COOLDOWN_TICKS * TICK_MS)
  }

  // A right click on a tile: uses what is there (opens a building with an inventory, works one that takes a right
  // click, fills or pours a bucket), or opens the lunchbox or crucible held. A drag over tiles (`quiet`) goes on only
  // hanging or stacking what is held (see `useOn`), skipping quietly where it cannot; a click says why not.
  private useAt(x: number, y: number, quiet: boolean): void {
    const { hud, local, mirror, open, pointer, send, sounds, view } = this.game
    if (!this.game.session.welcomed || this.game.inFog(x, y)) return
    const slot = this.game.selection.slot
    const there = mirror.world.entityAt(x, y)
    // A building that takes a right click (see `use` in buildings.ts): its own rule, on the server (see the room's
    // building-uses.ts). What is checked here is only to say why not at once, and to pass quietly over what a drag
    // cannot go on.
    if (there && BUILDINGS[there.kind].use) return this.useOn(there, quiet)
    // A bucket or compost is used on what it is pointed at: a pond, a barrel, farmland.
    const using = this.game.predictedInventory().slots[slot]
    const tool = using && using.count > 0 ? getItem(using.item) : undefined
    // A bucket is poured into or filled from a building with a tank (see tanks.ts: a barrel, the alchemy table, a
    // boiler, a well), fills at a pond (fresh water) or the sea (salt water), waters a plot, or is emptied out on bare
    // ground.
    const dumps = tool?.bucket !== undefined && tool.bucket !== 'empty' && !there
    // Compost composts a plot (see the room's building-rules.ts).
    const composts = tool?.key === 'compost' && there?.kind === 'plot'
    if (
      tool &&
      (composts ||
        (tool.bucket &&
          (takesBuckets(there?.kind) || there?.kind === 'plot' || (!there && mirror.terrain !== undefined && waterAt(mirror.terrain, x, y)) || dumps)))
    ) {
      if (!quiet) send({ k: 'apply', x, y, slot })
      return
    }
    // A waystone: its panel, to name it and travel from it, from within WAYSTONE_REACH of it.
    if (there?.kind === 'waystone') {
      if (!quiet && !nearWaystone(local.position, there.x, there.y)) return void hud.toast(REFUSALS.reach, 'error')
      if (!quiet) open.show({ k: 'waystone', id: there.id })
      return
    }
    // A pipe: holding a wrench, its end on the side of the tile under the mouse goes on to the next it can be (see
    // `nextEnd`); with anything else, its panel opens, showing what its whole network holds.
    if (there?.kind === 'pipe') {
      if (quiet) return
      if (toolIn(this.game.predictedInventory(), slot) === 'wrench') {
        // (The ground under the mouse itself: `pick` would give the pipe's own tile.)
        const point = pointer.at ? view.aim(pointer.at) : { x: x + 0.5, y: y + 0.5 }
        send({ k: 'wrench', id: there.id, dir: sideUnder(point, x, y), slot })
        sounds.play('move')
        return
      }
      open.show({ k: 'building', id: there.id })
      return
    }
    if (there && hasInventory(there)) {
      if (!quiet) open.show({ k: 'building', id: there.id })
      return
    }
    const held = this.game.predictedInventory().slots[slot]
    // Holding a lunchbox, a right click anywhere else opens it (see lunchbox.ts), as a crucible does.
    if (held && held.count > 0 && isLunchbox(held.item)) {
      if (!quiet) open.show({ k: 'lunchbox', slot })
      return
    }
    // Holding a crucible, a right click anywhere else opens it (see crucible.ts): not while its metal is molten.
    if (held && held.count > 0 && crucibleHolds(held)) {
      if (quiet) return
      if (isMolten(held)) return void hud.toast(REFUSALS.molten, 'error')
      open.show({ k: 'crucible', slot })
    }
  }

  // A right click on a building that takes one (see `useAt`): the `use` command, holding the picked slot. A drag
  // (`quiet`) goes on only over a drying rack or a stack of bricks, hanging or stacking what is held.
  private useOn(there: Entity, quiet: boolean): void {
    const use = (): void => void this.game.send({ k: 'use', id: there.id, slot: this.game.selection.slot })
    switch (there.kind) {
      // A chair: sat in, in reach, if nobody else sits in it (see seats.ts).
      case 'chair': {
        if (quiet) return
        const { hud, local, mirror, session } = this.game
        if (!isWithinReach(local.position, there.x, there.y)) return void hud.toast(REFUSALS.reach, 'error')
        const sitter = [...session.seats].find(([, seat]) => seat === there.id)?.[0]
        if (sitter === mirror.playerId) return
        if (sitter !== undefined) return void hud.toast(REFUSALS.seatTaken, 'error')
        return use()
      }
      // A gate or a wooden door: kept open, or shut.
      case 'gate':
      case 'wood-door':
        if (!quiet) use()
        return
      // A fence: untie what is tied to it, or start tying something to it (an animal or a raft, right clicked next).
      case 'fence':
        if (quiet) return
        this.tyingTo = undefined
        if (tiedFences(this.game).has(there.id)) return use()
        this.tyingTo = there.id
        this.game.hud.toast('Now right click an animal or a raft to tie it to this fence.')
        return
      // A bed (a sleeping bag, a straw mat, a bed): sleep in it, to wake up here next time you are knocked out.
      case 'bed':
      case 'straw-mat':
      case 'wood-bed':
        if (!quiet) this.sleepIn(there, use)
        return
      // An ingot mold put down: a right click pours into it, or takes the ingot out of it.
      case 'mold':
        if (!quiet) this.castAt(there, use)
        return
      // A drying rack: what has dried on it pops off onto the ground (as a hit does); else what is held (a hide) is hung
      // on it, if nothing is on it yet (also dragged across racks, as seeds are planted). A stack of bricks: an unfired
      // brick held is stacked on it, up to its height (also dragged across stacks; a punch takes the whole stack back:
      // see the server's `hit`).
      case 'rack':
        if (there.inv.slots[RACK_OUTPUT].count > 0) {
          if (!quiet) use()
          return
        }
        return this.putOne(there, quiet, use)
      case 'bricks':
        return this.putOne(there, quiet, use)
    }
  }

  // One of what is held put on a building with no panel (a drying rack, a stack of bricks: see `handPut`), unless it
  // would refuse it as it will be once what was just put on it arrives (so a drag back over it does not put on another):
  // then why not is said, unless `quiet`.
  private putOne(there: Entity & { inv: Inventory }, quiet: boolean, use: () => void): void {
    const held = this.game.predictedInventory().slots[this.game.selection.slot]
    if (!held || held.count === 0) return
    const put = handPut({ ...there, inv: this.game.predicted().buildings.get(there.id) ?? there.inv } as Entity, held.item)
    if (put !== 'puts') return void (quiet || !put ? undefined : this.game.hud.toast(REFUSALS[put], 'error'))
    use()
    this.game.sounds.play('move')
  }

  // Ctrl + right click: quick moves, without opening anything. A target dummy is picked back up (with no room for it,
  // nothing). Gives whether it was one of those, else the click goes on as a plain one.
  private quickUse(x: number, y: number): boolean {
    if (this.game.inFog(x, y)) return false
    const there = this.game.mirror.world.entityAt(x, y)
    if (there?.kind !== 'dummy') return false
    if (roomFor(this.game.predictedInventory(), itemId('target-dummy'), 1) > 0) this.game.send({ k: 'lift', id: there.id })
    return true
  }

  // The raft under the mouse, as it is drawn, if there is one.
  private raftUnderPointer(): number | undefined {
    const { pointer, raftTracks, view } = this.game
    if (!pointer.at) return undefined
    const at = view.pick(pointer.at)
    const point = { x: Math.round(at.x * SUB), y: Math.round(at.y * SUB) }
    return raftTracks.posesAt(this.game.remoteTick).find(({ pose }) => onRaft(pose, point))?.id
  }

  // A right click on a raft holding a rope puts it on the raft's post, to pull the raft along (and one on yours takes
  // it off again). False if it does neither, so the click does what it would on the water.
  private raftClicked(id: number): boolean {
    const slot = this.game.selection.slot
    const held = this.game.predictedInventory().slots[slot]
    const holdsRope = held !== undefined && held.count > 0 && getItem(held.item).key === 'rope'
    if (!holdsRope && this.game.raftTracks.ropes.get(id)?.leader !== this.game.mirror.playerId) return false
    this.game.send({ k: 'raftRope', raft: id, slot })
    return true
  }

  // A right click on an ingot mold put down (see the server's `cast`): the ingot taken out once it has hardened; or a
  // crucible's molten metal poured into it, at once.
  private castAt(mold: Extract<Entity, { kind: 'mold' }>, use: () => void): void {
    const { hud, sounds } = this.game
    const held = this.game.predictedInventory().slots[this.game.selection.slot]
    const holding = held && held.count > 0 ? held : { item: NO_ITEM }
    const { stage } = castingStage(mold)
    if (stage === 'hardening') return hud.toast(REFUSALS.hardening, 'error')
    if (stage === 'done') {
      use()
      return void sounds.play('pickup')
    }
    // Holding anything but molten metal, nothing happens.
    if (!pourOut(holding)) return
    use()
    sounds.play('move')
  }

  // Sleeps in a bed, in reach: the screen dims for a moment, and the player will wake up here.
  private sleepIn(bed: Entity, use: () => void): void {
    if (!isWithinReach(this.game.local.position, bed.x, bed.y)) return void this.game.hud.toast(REFUSALS.reach, 'error')
    use()
    this.game.sounds.play('sleep')
    const dim = document.createElement('div')
    dim.className = 'sleep-fade'
    this.stage.append(dim)
    setTimeout(() => dim.remove(), 1600)
    this.game.hud.toast('Spawn point set.')
  }
}
