# Farming and fishing

## Farmland

A **farmland** plot (made at the oak workbench) takes a seed with a left click (holding seeds, a click never attacks, so a grown crop is harvested with something else in hand). The crop grows on the plot's random ticks. When it's grown, hit it (your attack harvests everything it sweeps over, so a swing along a row takes several) for its harvest and a few seeds back, leaving the plot ready again. A crop still growing can only be dug up, for its seed, with a tool.

**A plot has one bonus at a time, for good.** Water it with a bucket of fresh water, or compost it with a compost; either makes its crop grow faster, compost more so. Compost on a watered plot replaces the water. Water on a composted plot is refused, so a bucket poured by mistake never throws the compost away, and the same bonus twice is refused too. The soil shows which bonus a plot has: pale and dry with none, dark and wet watered, reddish brown with crumbs composted.

The crops are **wheat** (for flour, bread and animal feed), **flax** (for linen), **sunflowers** (for health potions and bees), and **frostgrass** (for soup and the defense potion). Frostgrass grows only in farmland where snow lies. Flax seeds first come from pulling grass on the meadow. Flax is ground into **linen** at the oak workbench with the mortar and pestle; linen goes into thread at the loom, and into the hammer and the bronze tools and weapons at the anvil. F3 over a plot shows its growth and its bonus.

Code: `data/world/crops.json`, `farmland` in `data/world/plants.json`, `randomTick` in `sim/entity.ts`, the plot's `pour` rule in the room's `building-rules.ts`.

## Fishing

Holding a **fishing rod**, the attack button casts the line towards the mouse. A cast needs a **bug as bait** and uses up the best one carried. It's refused, costing nothing, if it would land on land or if you're too far from the water. Before a fish bites, a click reels the bobber all the way back in, and the bait comes back (into your things, or at your feet if they are full).

**The bite.** After a while (sooner with better bait), a fish bites: one of the fish of that water, with the better catch more likely with better bait. Shallow sea, rivers and deep sea each have their own fish.

**The fight** is the point of fishing. The design aim is a game of **mirroring the fish's moves and managing your tension**, not following a formula.

- **The fish** swims off in bursts, away from you, within a cone round the way you cast. Water slows it. It can never go onto land: it stops at the water's edge and slides along it.
- **You** are rooted while fishing. **Holding the attack button pulls** the fish straight towards you. Dragging the mouse sideways while holding turns the pull that way, the further the more, until fully sideways. The pull is as strong whichever way it's turned; a heavier fish just moves less.
- **Tension.** Pulling strains the line, and the strain eases off when you let go. Both the pull and the strain grow the faster the fish swims against you.
- **Mirroring pays.** Pulling against the way the fish is running adds a bonus to the pull, but not to the strain. The bonus is largest straight against the run, smaller at an angle, and nothing side-on or between runs. So a fish running right is best pulled with the rod to the left.
- **The ending.** The line snaps at too much tension, or if the fish gets too far away. A fish pulled close enough is landed into your things. `landReach` is always larger than `shoreReach` in `fishing.json` (the game says so at start-up if not), so a fish pulled to the shore can always be landed from wherever a cast was allowed. Switching slots, or being moved (a respawn, a knockout), ends the fight.

**What it looks like:** the rod bends with the tension and turns with the arms towards the pull. The line runs to a red and white bobber, or once a fish is on, to a dark fish shape that turns to face the way it runs. A bite makes a small splash, and the rod creaks more and more often as the tension nears breaking.

The fight runs on the server, so online a pull takes a round trip to show on the fish (your own rod shows it at once).

Code: `app/shared/src/player/fishing.ts` (the rules, including `stepFight`), the room's `fishing.ts`, `game/player/reeling.ts` (the mouse), `game/player/fishing-sounds.ts`, every number in `data/world/fishing.json`.

## Spades and bugs

- **Digging:** holding a **bronze spade**, the tile under the mouse lights up when it can be dug: grass, or the desert's sand (not a beach), with nothing on it. Attacking digs it up; digging again puts it back. Digging only changes how the ground looks, and a freshly turned tile can't be turned again for a moment.
- **Bugs:** digging a tile up may turn up a bug, depending on the ground: earthworms and beetles on forest grass, earthworms on the meadow, sand worms in the desert. A bug crawls about a little and goes away after a while. Nothing hurts it: every attack passes through except a bug net's. Each bug has a bait value, shown in its tooltip. Bugs aren't saved.
- **The bug net** swings in a small arc, doing no damage, and catches every bug or bee it covers, into your inventory.
- **Letting go:** holding a bug, attacking releases one where the mouse is.

Code: `app/shared/src/creatures/bugs.ts`, the room's `bugs.ts` and `digging.ts`, `data/creatures/bugs.json`.
