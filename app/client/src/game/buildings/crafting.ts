import {
  ALTAR_RECIPES,
  altarBusy,
  altarRoomFor,
  altarHasCore,
  altarSurroundings,
  CAMPFIRE_COOK,
  CAMPFIRE_COOKED,
  canAfford,
  cloneInventory,
  countMatching,
  countTakeable,
  fireRecipes,
  fitsIn,
  getRecipe,
  isFireKind,
  isStation,
  LOOM_INPUTS,
  LOOM_RECIPES,
  loomHas,
  loomState,
  matches,
  oneKindEach,
  planRitual,
  PLAYER_CRAFT_SPEED,
  RECIPES,
  roomFor,
  STATION_LAYOUT,
  STATION_RECIPES,
  stationHas,
  stationHasRoom,
  fitsTool,
  stationHasTool,
  stationTankOf,
  stackLimit,
  tankHolds,
  TICK_MS,
  type Entity,
  type EntityOf,
  type FactoryWorld,
  type FireKind,
  type Inventory,
  type Match,
  type StationKind,
  type StateMessage,
} from '@factory/shared'
import type { SoundId } from '../../audio/sounds.ts'
import type { HandCraft } from '../../ui/hand-craft-view.ts'
import type { BookEntry } from '../../ui/recipe-book.ts'
import type { Game } from '../context.ts'

// How far apart the page's reckoning of how far along hand crafting is and a state message's can be (ticks) before the
// state message is taken instead (see `heard`).
const CRAFT_SLACK_TICKS = 3

// What is on the pedestals and in the barrels round an altar.
export function surroundingsOf(world: FactoryWorld, altar: Entity): ReturnType<typeof altarSurroundings> {
  return altarSurroundings(altar.x, altar.y, (x, y) => world.entityAt(x, y))
}

// How many times over the player has what a recipe takes (each input `need` of it: an item, or any of a kind), up to
// `times`.
function timesAfford(player: Inventory, inputs: ReadonlyArray<readonly [Match, number]>, times: number): number {
  return Math.min(times, ...inputs.map(([match, need]) => Math.floor(countMatching(player, match) / need)))
}

// What goes into a station (or a loom) from the player for its recipe to be made `times` more times than what is in it
// already makes (Infinity: as many as the player has), counting what is in it: so with some of what it takes in it and
// the rest on the player, the rest goes in. Each ingredient (`recipe`, as the building counts it: `has`) as it is taken
// from the player (`taken`, in the same order: see `oneKindEach`), and how many of it go in; none at all if nothing
// more can be made. And whether what is in it is enough for one already.
function topUp(
  recipe: ReadonlyArray<readonly [Match, number]>,
  taken: ReadonlyArray<readonly [Match, number]>,
  has: (match: Match) => number,
  player: Inventory,
  times: number,
): { ready: boolean; puts: Array<readonly [Match, number]> } {
  const inside = recipe.map(([match]) => has(match))
  const sets = Math.min(...recipe.map(([, need], i) => Math.floor(inside[i] / need)))
  const most = Math.min(sets + times, ...taken.map(([match, need], i) => Math.floor((inside[i] + countMatching(player, match)) / need)))
  const puts = most > sets ? taken.map(([match, need], i) => [match, Math.max(0, most * need - inside[i])] as const).filter(([, count]) => count > 0) : []
  return { ready: sets > 0, puts }
}

// The sound of a craft: one (a click), some (shift: five), or all you can (ctrl).
function craftSound(times: number): SoundId {
  return times === 1 ? 'craft/one' : Number.isFinite(times) ? 'craft/some' : 'craft/all'
}

// What a station made before and still has in its output slot, if a recipe takes it (and does not make it): moved into
// its input slots (onto that item there, or an empty one) as far as it fits, in `station` (a copy) here and by a `slot`
// command, so making something new uses it without its being taken out first. Gives the move, if there is one.
function reuseMade(
  kind: StationKind,
  station: Inventory,
  recipe: { inputs: ReadonlyArray<readonly [Match, number]>; output: number },
): { to: number; count: number } | undefined {
  const layout = STATION_LAYOUT[kind]
  const made = station.slots[layout.output]
  if (!made || made.count === 0 || made.item === recipe.output || !recipe.inputs.some(([match]) => matches(match, made.item))) return undefined
  const to =
    layout.inputs.find((i) => station.slots[i].count > 0 && station.slots[i].item === made.item) ?? layout.inputs.find((i) => station.slots[i].count === 0)
  if (to === undefined) return undefined
  const count = Math.min(made.count, stackLimit(made.item, station.stack) - station.slots[to].count)
  if (count <= 0) return undefined
  station.slots[to] = { item: made.item, count: station.slots[to].count + count }
  station.slots[layout.output] = made.count > count ? { item: made.item, count: made.count - count } : { item: 0, count: 0 }
  return { to, count }
}

// Making things: by hand (the recipes in the inventory), at a station (a stump, an oak workbench...), at a fire, at a
// loom, and at an altar; and machines' buttons. A craft that cannot be done only makes its sound.
export class Crafting {
  // What the player is making by hand, as the state messages say: the recipe, what waits (it included: [recipe, how
  // many]), and how far along it is (`elapsed` ticks at `at`, going on a tick every TICK_MS).
  private making: { recipe: number; elapsed: number; waiting: ReadonlyArray<readonly [number, number]>; at: number } | undefined
  // What the server was last told this player has open (see `tellOpen`): the station or pipe (0, neither).
  private usingStation = 0

  constructor(private readonly game: Game) {}

  // Whether the player is making anything by hand.
  get isMaking(): boolean {
    return this.making !== undefined
  }

  // What a state message says is being made by hand (see StateMessage's `c`). State messages come unevenly, so a new
  // one only moves it on if it is more than a few ticks out (a new item), and the bar goes on smoothly from one to the
  // next.
  heard(c: StateMessage['crafting'], now: number): void {
    if (!c) {
      this.making = undefined
      return
    }
    const [elapsed, waiting] = c
    const recipe = waiting[0][0]
    const making = this.making
    if (making && making.recipe === recipe && Math.abs(this.elapsed(now) - elapsed) <= CRAFT_SLACK_TICKS) {
      making.elapsed = this.elapsed(now)
      making.at = now
      making.waiting = waiting
    } else this.making = { recipe, elapsed, waiting, at: now }
  }

  // Tells the server what this player has open (`id`, or 0), when that changes: a tool Craft lent a work station comes
  // back once they have left it, and a pipe's network is told of only to those who have it open.
  tellOpen(id: number): void {
    if (id === this.usingStation) return
    // (Until the server has welcomed the page nothing is sent: it is told once it has.)
    if (this.game.send({ k: 'open', id }) === undefined) return
    this.usingStation = id
  }

  // What is being made by hand, and what waits, for the inventory's panel.
  handView(): HandCraft[] {
    return (this.making?.waiting ?? []).flatMap(([number, count]) => {
      const recipe = getRecipe(number)
      return recipe ? [{ recipe: number, output: recipe.output, count }] : []
    })
  }

  // How far along it is (0 to 1), drawn every frame (see `setHandProgress`).
  handFraction(): number {
    const recipe = this.making ? getRecipe(this.making.recipe) : undefined
    if (!recipe) return 0
    return Math.min(1, this.elapsed(performance.now()) / Math.ceil(recipe.ticks / PLAYER_CRAFT_SPEED))
  }

  // The hand recipes (the "player" station in stations.json), grouped by category.
  book(player: Inventory): BookEntry[] {
    const categories = [...new Set(RECIPES.map((recipe) => recipe.category))]
    return [...RECIPES]
      .sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category))
      .map((recipe) => ({
        id: recipe.number,
        category: recipe.category,
        output: recipe.output,
        count: recipe.count,
        inputs: recipe.inputs.map(([item, need]) => ({ item, need, have: countTakeable(player, item) })),
        ready: canAfford(player, recipe),
      }))
  }

  // A hand recipe, `times` times (as many as the player can make, with Infinity).
  byHand(number: number, times: number): void {
    const recipe = getRecipe(number)
    if (!recipe) return
    const inventory = this.game.predictedInventory()
    const count = timesAfford(inventory, recipe.inputs, times)
    if (count === 0 || roomFor(inventory, recipe.output, recipe.count) < recipe.count) return this.failed()
    this.game.sounds.play(craftSound(times))
    for (let i = 0; i < count; i++) this.game.send({ k: 'craft', recipe: number })
  }

  // Calls off a hand recipe that waits, `times` times (all of it, with Infinity).
  cancelByHand(number: number, times: number): void {
    const count = this.making?.waiting.find(([recipe]) => recipe === number)?.[1]
    if (count === undefined) return
    this.game.send({ k: 'cancelCraft', recipe: number, count: Math.min(times, count) })
    this.game.sounds.play('move')
  }

  // A machine's button: a fire's Light or Put out, a barrel's Seal or Unseal, by what it is now (one button each, its
  // id the same whichever it shows, so a fire going out by itself does not build its panel afresh and cancel a drag).
  // (A station's Craft is under each of its recipes: see `machineRecipe`.)
  pressMachine(id: number, buttonId: string): void {
    const machine = this.game.mirror.world.entity(id)
    if (buttonId === 'fire' && machine && 'lit' in machine) this.game.send({ k: 'machine', id, action: machine.lit ? 'douse' : 'light' })
    if (buttonId === 'sealing' && machine?.kind === 'barrel') this.game.send({ k: 'machine', id, action: machine.sealed ? 'unseal' : 'seal' })
  }

  // The Craft button under a station's recipe (the stump's or the oak workbench's, which work alike): what it takes for
  // `times` more (or as many as the player has, with Infinity) that is not in it already goes in from the player's
  // inventory (what the station made before and still has in its output slot first, if this takes it: see `reuseMade`),
  // and it starts; the tool it needs goes into its tool slot (the server swaps it in, and gives back any other tool
  // there). It keeps going while what is in it is enough. (A fire's, a loom's and an altar's work their own ways: see
  // `loadFire`, `pickWeave`, `startRitual`.)
  machineRecipe(id: number, number: number, times: number): void {
    const { send, sounds } = this.game
    const machine = this.game.mirror.world.entity(id)
    if (machine?.kind === 'altar') return this.startRitual(machine, number)
    if (machine?.kind === 'loom') return this.pickWeave(machine, number, times)
    if (machine && isFireKind(machine.kind)) return this.loadFire(machine as EntityOf<FireKind>, number, times)
    if (!machine || !isStation(machine)) return
    const recipe = STATION_RECIPES[machine.kind][number - 1]
    if (!recipe) return
    // Busy making something else (that carries on); what it would make has nowhere to go (the output slot holds
    // something else, or is full); nothing to make it from; or the tool it needs neither there nor on the player: it
    // does not start.
    const predicted = this.game.predicted()
    const station = cloneInventory(predicted.buildings.get(id) ?? machine.inv)
    const player = predicted.player
    if (machine.active !== 0 && machine.recipe !== number) return this.failed()
    // A recipe that takes a liquid (at the alchemy table): only with it poured into the table.
    if (!tankHolds(stationTankOf(machine), recipe)) return this.failed()
    const reused = reuseMade(machine.kind, station, recipe)
    if (!stationHasRoom(machine.kind, station, recipe)) return this.failed()
    // What it takes that is not in it yet, each one kind only (see `oneKindEach`), goes in from the player.
    const inputs = oneKindEach(STATION_LAYOUT[machine.kind].inputs, station, player, recipe.inputs)
    const { ready, puts } = topUp(recipe.inputs, inputs, (match) => stationHas(machine.kind, station, match), player, times)
    if (puts.length === 0 && !ready) return this.failed()
    if (recipe.tool && !stationHasTool(machine.kind, station, recipe) && !player.slots.some((slot) => slot.count > 0 && fitsTool(recipe, slot.item))) {
      return this.failed()
    }
    sounds.play(craftSound(times))
    if (reused) send({ k: 'slot', from: { id, i: STATION_LAYOUT[machine.kind].output }, to: { id, i: reused.to }, count: reused.count })
    for (const [item, count] of puts) if (typeof item === 'number') send({ k: 'put', id, item, max: count })
    send({ k: 'work', id, recipe: number })
  }

  // The Craft button under a fire's recipe (a campfire's, an oven's, a kiln's): what it cooks goes into its cook slot
  // from the player's inventory, enough for `times` more lots than are in it already (as many as the player has and the
  // slot holds whole, with Infinity), as at a station; the fire cooks it once it is lit and hot enough. Not with
  // something else in the cook slot, nor with what it cooked before still there and what this cooks not going onto it.
  private loadFire(fire: EntityOf<FireKind>, number: number, times: number): void {
    const recipe = fireRecipes(fire.kind).find((one) => one.index === number)
    if (!recipe) return
    const predicted = this.game.predicted()
    const inv = predicted.buildings.get(fire.id) ?? fire.inv
    const cook = inv.slots[CAMPFIRE_COOK]
    if (cook.count > 0 && cook.item !== recipe.input) return this.failed()
    if (!recipe.smoke && !fitsIn(inv, CAMPFIRE_COOKED, recipe.into, 1, recipe.intoData)) return this.failed()
    const lot: ReadonlyArray<readonly [Match, number]> = [[recipe.input, recipe.need]]
    const { puts } = topUp(lot, lot, () => cook.count, predicted.player, times)
    const most = Math.floor(stackLimit(recipe.input, inv.stack) / recipe.need) * recipe.need
    const count = Math.min(puts[0]?.[1] ?? 0, most - cook.count)
    if (count <= 0) return this.failed()
    this.game.sounds.play(craftSound(times))
    this.game.send({ k: 'put', id: fire.id, item: recipe.input, max: count })
  }

  // The Craft button under a loom's recipe: what it takes for `times` more (or as many as the player has, with
  // Infinity) that is not in it already goes in from the player's inventory, as at a station, and the recipe is picked;
  // then the loom weaves it by itself, while it has what it takes and the steam, whoever is there (see steam.ts). Not
  // while it is weaving another.
  private pickWeave(loom: Extract<Entity, { kind: 'loom' }>, number: number, times: number): void {
    const recipe = LOOM_RECIPES[number - 1]
    if (!recipe) return
    const predicted = this.game.predicted()
    const inv = predicted.buildings.get(loom.id) ?? loom.inv
    const player = predicted.player
    if (loom.recipe !== number && loom.progress > 0 && loomState({ ...loom, inv }) === 'weaving') return this.failed()
    const inputs = oneKindEach(LOOM_INPUTS, inv, player, recipe.inputs)
    const { ready, puts } = topUp(recipe.inputs, inputs, (match) => loomHas(inv, match), player, times)
    if (puts.length === 0 && !ready && loom.recipe === number) return this.failed()
    this.game.sounds.play(puts.length > 0 ? craftSound(times) : 'craft/one')
    for (const [item, count] of puts) if (typeof item === 'number') this.game.send({ k: 'put', id: loom.id, item, max: count })
    this.game.send({ k: 'work', id: loom.id, recipe: number })
  }

  // The Craft button under one of an altar's rituals: it starts if everything it takes is round the altar, nothing else
  // is under way there, and there is room on it for what it makes (the server takes it all, and the altar does the
  // rest, and does it again while it can).
  private startRitual(altar: Extract<Entity, { kind: 'altar' }>, number: number): void {
    const recipe = ALTAR_RECIPES[number - 1]
    if (
      !recipe ||
      altarBusy(altar) ||
      !altarRoomFor(altar, recipe) ||
      !altarHasCore(altar, recipe) ||
      !planRitual(recipe, surroundingsOf(this.game.mirror.world, altar))
    )
      return this.failed()
    this.game.sounds.play('craft/one')
    this.game.send({ k: 'work', id: altar.id, recipe: number })
  }

  // How many ticks along what is being made by hand is now.
  private elapsed(now: number): number {
    if (!this.making) return 0
    return this.making.elapsed + (now - this.making.at) / TICK_MS
  }

  // A craft that cannot be done: its sound, and nothing more.
  private failed(): void {
    this.game.sounds.play('craft/fail')
  }
}
