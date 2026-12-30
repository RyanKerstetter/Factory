import { z } from 'zod'
import { FACTORY_KINDS } from '../buildings/buildings.ts'
import { FLY_PERCENT_MAX, FLY_PERCENT_MIN } from '../core/constants.ts'
import { DAY_TICKS, MAX_CLOCK_SPEED } from '../world/daylight.ts'
import { TELEPORT_PLACES } from '../world/dungeon.ts'
import { isItemId } from '../items/items.ts'
import { PET_MODES } from '../creatures/pets.ts'
import { ALL_KEYS } from '../player/movement.ts'
import { SAIL_PARTS } from '../player/sailing.ts'
import { type BuildingKind } from '../buildings/kinds.ts'
import { NO_ITEM } from '../core/item-id.ts'

// Checks for what a page sends the server, which the server trusts nothing of. Kept apart from protocol.ts so the
// page's bundle does not carry the validation library it never uses (the page takes only the types, which are erased).

const int = z.number().int().safe()
const tile = int.min(-1_000_000).max(1_000_000)
const slot = int.min(0).max(255)
// A slot, or -1: bare hands.
const handSlot = int.min(-1).max(255)
const count = int.min(1).max(100_000)
// One of the four ways (see Direction).
const dir = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])
// An item that is in the game (`realItem`), or that or NO_ITEM where a command allows "every kind" (`take`, `put`). An
// unknown number would make the item lookups a command does throw, taking the whole tick down with it.
const realItem = int.refine((id) => isItemId(id), 'there is no such item')
const item = int.refine((id) => id === NO_ITEM || isItemId(id), 'there is no such item')
const slotRef = z.object({ id: int.min(0), i: slot })

// What a player asks to happen. A page sends it stamped with the tick it should run on; the server checks it on that
// tick and runs it, runs part of it ("take up to 50"), or turns it down, and logs what happened. Commands on the same
// tick run in order of (tick, player ID, sequence). This is the one place a command is written down: its type (Command,
// in commands.ts) is worked out from it.
export const CommandSchema = z.discriminatedUnion('k', [
  // Put down or take away one of the factory's buildings (see FACTORY_KINDS).
  z.object({ k: z.literal('build'), x: tile, y: tile, kind: z.enum(FACTORY_KINDS as [BuildingKind, ...BuildingKind[]]), dir }),
  z.object({ k: z.literal('remove'), id: int.min(1) }),
  // Take up to `max` of `item` out of a building into the player's inventory. `item` 0 is every kind, in item order.
  // `slot`: the building's slot clicked, which it comes out of first (what is in it, a crucible holding metal say).
  z.object({ k: z.literal('take'), id: int.min(1), item, max: count, slot: slot.optional() }),
  // Put up to `max` of `item` from the player's inventory into a building. `item` 0 is every kind, in item order.
  // `slot`: the player's slot clicked, which it comes out of first.
  z.object({ k: z.literal('put'), id: int.min(1), item, max: count, slot: slot.optional() }),
  // Move up to `count` from one slot to another: of the player's inventory (`id` 0) or of a building's (its ID). Onto
  // an empty slot or a stack of its kind as far as it fits (the rest stays), or a whole stack swapped with another.
  z.object({ k: z.literal('slot'), from: slotRef, to: slotRef, count }),
  // Drop up to `count` from a slot (as for `slot`) on the ground, towards the point x, y (in units), a little way off.
  z.object({ k: z.literal('drop'), from: slotRef, count, x: int, y: int }),
  // Hit a plant or a rock with whatever is in slot `slot` of the player's inventory (the picked hotbar slot): a tree
  // gives up a stick (or, with an axe, is chopped), a bush or rock is broken a little (and drops something), a sapling
  // is dug back up.
  z.object({ k: z.literal('punch'), id: int.min(1), slot: handSlot }),
  // Attack with what is in slot `slot` (-1: bare-handed), towards the point x, y (in units) (see weapons.ts). `seen` is
  // the server tick the page was drawing creatures at, so the attack is judged against where the player saw them.
  // `charged`: the attack button was held down (see `charge`) for the weapon's charged attack (see weapons.ts).
  // `at`: the number of the page's last movement input when the attack was made: the server makes the attack just after
  // it has played that input, before the next (so from where the player stood, before the step forward the attack takes
  // them: see the room's `stepMovement`). `step`: where in its weapon's sequence the page has the attack (see `combo`).
  z.object({
    k: z.literal('attack'),
    slot: handSlot,
    x: int,
    y: int,
    seen: int.min(0).optional(),
    charged: z.literal(1).optional(),
    at: int.min(0).optional(),
    step: int.min(0).max(15).optional(),
  }),
  // The attack button has gone down and is being held, to charge an attack: a charged attack is only let through
  // CHARGE_TICKS after this.
  z.object({ k: z.literal('charge'), slot: handSlot }),
  // Make a recipe (see recipes.ts) from what is in the player's inventory.
  z.object({ k: z.literal('craft'), recipe: int.min(1).max(1_000) }),
  // Call off up to `count` of a recipe that waits to be made by hand, the last asked for first.
  z.object({ k: z.literal('cancelCraft'), recipe: int.min(1).max(1_000), count: int.min(1).max(1_000) }),
  // Start a work station (the stump, the oak workbench) on recipe `recipe` (its number: see StationRecipe), putting the
  // tool it needs in from the player's inventory; it makes it for as long as what is in it is enough. At an altar:
  // start ritual `recipe` (see altar.ts). At a loom: pick what it weaves.
  z.object({ k: z.literal('work'), id: int.min(1), recipe: int.min(1).max(1_000) }),
  // Use what is in slot `slot` on a tile: fill a bucket at a pond (fresh water) or the sea (salt water) or from a barrel,
  // pour one into a barrel, water farmland, or empty it on bare ground.
  z.object({ k: z.literal('apply'), x: tile, y: tile, slot }),
  // Light a campfire (or put it out); seal a barrel (or open it).
  z.object({ k: z.literal('machine'), id: int.min(1), action: z.enum(['light', 'douse', 'seal', 'unseal']) }),
  // The building the player has open, or 0 when they close it: a tool Craft lent a station comes back once they have
  // left it, and a pipe's network is told of only to those who have it open.
  z.object({ k: z.literal('open'), id: int.min(0) }),
  // A right click on a building that takes one (see `use` in buildings.ts), holding slot `slot` (-1: bare hands): what
  // it does is the building's own rule (see the room's building-rules.ts): a gate or door kept open or shut; a bed slept
  // in; a fence's animal or boat untied; a hide hung on a drying rack, or taken off it dried; an unfired brick stacked;
  // molten metal poured into an ingot mold, or the ingot taken out of it.
  z.object({ k: z.literal('use'), id: int.min(1), slot: handSlot }),
  // Pick a target dummy back up (Ctrl + right click), as the item that put it down.
  z.object({ k: z.literal('lift'), id: int.min(1) }),
  // Use whatever is in slot `slot` on an animal: put a rope on it (or take yours off).
  z.object({ k: z.literal('interact'), animal: int.min(1), slot: handSlot }),
  // Milk a cow into the empty bucket in slot `slot`.
  z.object({ k: z.literal('milk'), animal: int.min(1), slot: handSlot }),
  // A rope on a boat's post, from slot `slot`, to pull it along (or take yours off, back into the inventory).
  z.object({ k: z.literal('boatRope'), boat: int.min(1), slot: handSlot }),
  // A part of the sailboat the player is aboard that is worked by hand (see `setSail` in sailing.ts), set to `to`
  // thousandths.
  z.object({ k: z.literal('sail'), boat: int.min(1), part: z.enum(SAIL_PARTS), to: int.min(-2000).max(2000) }),
  // Tie an animal or a boat (one of them) to a fence on a rope: the rope it is led on by this player, or else one from
  // their things. A fence holds one. (Untying it is a right click on the fence: `use`.)
  z.object({ k: z.literal('tie'), fence: int.min(1), animal: int.min(1).optional(), boat: int.min(1).optional() }),
  // Put one of the item in slot `slot` of the player's inventory down on a tile, as what it places (an acorn is planted
  // as a sapling), facing `dir` (turned with R; none: the way it is made) if it turns (see `rotatable`). A boat goes on
  // the water with its middle at `at` (units, on tile x, y), wherever that is.
  z.object({ k: z.literal('place'), x: tile, y: tile, slot, dir: dir.optional(), at: z.object({ x: int, y: int }).optional() }),
  // The host turns players hurting each other on or off; and item spawning (for testing: while it is on, every player
  // can take any item, as many as they like, out of nothing, from beside their inventory).
  z.object({ k: z.literal('pvp'), on: z.boolean() }),
  z.object({ k: z.literal('items'), on: z.boolean() }),
  // The host's: day and night on or off (off, it is always day); and, for testing, the time of day set (ticks into the
  // day: see daylight.ts) and how many times as fast as it should its clock runs (1 to MAX_CLOCK_SPEED).
  z.object({ k: z.literal('dayNight'), on: z.boolean() }),
  z.object({ k: z.literal('setTime'), time: z.number().finite().min(0).max(DAY_TICKS) }),
  z.object({ k: z.literal('clockSpeed'), speed: int.min(1).max(MAX_CLOCK_SPEED) }),
  // `count` of an item out of nothing, into the player's inventory (as much as fits), while item spawning is on.
  z.object({ k: z.literal('give'), item: realItem, count: int.min(1).max(10_000) }),
  // Somewhere else at once (the cheat panel's teleport: see TELEPORT_PLACES), while item spawning is on.
  z.object({ k: z.literal('teleport'), to: z.enum(TELEPORT_PLACES) }),
  // Back to the world spawn, or to the bed last slept in (from the menu: for a player stuck somewhere, a boat lost out
  // at sea). They keep their health and their things.
  z.object({ k: z.literal('respawn'), at: z.enum(['spawn', 'bed']) }),
  // Eat one of what is in slot `slot`: the food slot (with F), or the hotbar slot held (the attack button, holding food
  // or a potion). What it does is in data/items/food.json: food heals at once (or, a soup, works for a while), at most
  // once every FOOD_COOLDOWN_TICKS; a potion works for a while, whenever (one of each kind of effect on a player at
  // once); a truesight flesh hurts and gives truesight. Holding a lunchbox, everything in it is eaten, from its left
  // slot to its right, but what cannot be eaten now (a second food, before the cooldown is over), which stays in it.
  z.object({ k: z.literal('eat'), slot }),
  // Flying (from the settings, the host only): over and through everything, at `percent` of walking speed.
  z.object({ k: z.literal('fly'), on: z.boolean(), percent: int.min(FLY_PERCENT_MIN).max(FLY_PERCENT_MAX) }),
  // The player's pet (the one in their pet slot: see pets.ts), from the menu over it: what it goes for (its mode), or
  // "pet": it comes to them and is petted.
  z.object({ k: z.literal('pet'), act: z.enum([...PET_MODES, 'pet']) }),
  // Which hotbar slot the player has picked (-1: bare hands), so others see what they hold.
  z.object({ k: z.literal('hold'), slot: handSlot }),
  // A chest: sort what is in it (stacks merged, in item order), or top up the stacks it has from the player's inventory
  // (each to a full stack, no further: nothing new goes in), or name it (`name`, up to CHEST_NAME_LENGTH; empty for
  // none). A waystone is named the same way.
  z.object({ k: z.literal('chest'), id: int.min(1), action: z.enum(['sort', 'stash']) }),
  z.object({ k: z.literal('rename'), id: int.min(1), name: z.string().max(64) }),
  // Travel from the waystone `id` (in reach) to the waystone `to` (see waystones.ts).
  z.object({ k: z.literal('warp'), id: int.min(1), to: int.min(1) }),
  // The crucible in slot `slot` of the player's inventory (its panel, see crucible.ts): put one of what is in their slot
  // `i` into it (`put`), or take out the thing at `i` in it, in item order, back into their inventory (`take`).
  z.object({ k: z.literal('crucible'), slot, action: z.enum(['put', 'take']), i: slot }),
  // Holding the spade in slot `slot`: the tile x, y dug up, or, dug already, put back as it was (see bugs.ts).
  z.object({ k: z.literal('dig'), x: tile, y: tile, slot }),
  // Holding the building hammer in slot `slot`: a swing at what was built on the tile x, y, in reach (what stands there
  // first, then the floor under it), or at a camp there.
  z.object({ k: z.literal('hammer'), x: tile, y: tile, slot }),
  // Holding a fishing rod in slot `slot`: the line cast toward the point x, y (units), or, with a line out, reeled in
  // (see fishing.ts).
  z.object({ k: z.literal('cast'), slot, x: int.min(-1_000_000_000).max(1_000_000_000), y: int.min(-1_000_000_000).max(1_000_000_000) }),
  // The fish on the line pulled, to the side asked for (-1 to 1: see `pullDirection`), until it comes again with none
  // (let go).
  z.object({ k: z.literal('reel'), side: z.number().min(-1).max(1).optional() }),
  // Holding a bug (or a bee) in slot `slot`: one let go at the point x, y (units), within reach.
  z.object({ k: z.literal('release'), slot, x: int.min(-1_000_000_000).max(1_000_000_000), y: int.min(-1_000_000_000).max(1_000_000_000) }),
  // The lunchbox in slot `slot` of the player's inventory (its panel, see lunchbox.ts): up to `count` of what is in their
  // slot `i` put into it (`put`: into its slot `to`, if given, else onto its stacks of that and into its first empty
  // slots), or up to `count` of what is in its slot `i` taken out, back into their inventory (`take`).
  z.object({ k: z.literal('lunchbox'), slot, action: z.enum(['put', 'take']), i: slot, count, to: slot.optional() }),
  // A right click on a pipe holding the wrench in slot `slot`: the pipe's end facing `dir` goes on to the next it can be
  // against what is beside it (an input, an export, not there: see `nextEnd` in pipes.ts). A joint between two pipes is
  // undone, or made again, at both ends.
  z.object({ k: z.literal('wrench'), id: int.min(1), dir, slot }),
])

export const RequestMessageSchema = z.object({
  s: int.min(1),
  r: z.discriminatedUnion('k', [
    z.object({ k: z.literal('cmd'), tick: int.min(0), c: CommandSchema }),
    z.object({ k: z.literal('desync'), chunk: int.min(0), tick: int.min(0), hash: int }),
  ]),
})

export const InputMessageSchema = z.object({
  i: z.array(z.tuple([int.min(1), int.min(0).max(ALL_KEYS)])).max(64),
})

export const JoinMessageSchema = z.object({
  code: z.string().min(1).max(12),
  name: z.string().max(24),
})

export const AckMessageSchema = z.object({ s: int.min(0) })
export const PingMessageSchema = z.object({ c: z.number().finite() })

export const NewGameSchema = z.object({
  name: z.string().max(40),
  seed: z.string().max(40).optional(),
  radius: z.number().int().optional(),
})
