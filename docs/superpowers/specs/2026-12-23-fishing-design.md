# Fishing — design (approved 2026-12-23)

## Why

Make the sea and the meadow's rivers worth going to, with rods, lines and bait as things to get better over time.

## What the player does

- Hold a fishing rod and **click**: it casts toward the mouse, a fixed distance (the rod's `castDistance`; the
  default rod's is the shelf's usual width, 6 tiles, so it lands in the shallows; a cast from some shores reaching the
  deep sea is fine). No hold-to-cast-further. A cast that would land on land is refused.
- **Bait is required**: a bug (earthworm 1, beetle 2, sand worm 3: `bait` in data/bugs.json). The best bait carried is
  used up, one per cast.
- **Waiting for a bite**: better bait bites sooner, and catches a better fish more often.
- **The fish** starts where the line landed. It swims in bursts: after a wait (its own, random within its range), it
  swims off with a strength picked at random (its own range) — a force applied over a while — in a direction within
  120° away from the player, centred on the direction from the player to where the line landed **at the cast** (that
  cone never changes). The water's friction slows it.
- **Pulling**: while fishing the player cannot move; **S** pulls along the line toward the player, **A** and **D** pull
  sideways to it (as the player faces the fish). The keys pressed make one direction, normalised. Pulling is a force on
  the fish (less on a heavier fish: its `mass`).
- **Tension**: pulling builds tension; it eases off at a set rate when not pulling. Both the pull and the tension it
  builds are scaled by `1 + how fast the fish is swimming against the pull` (the fish's speed opposite the pull
  direction, never below 1x): pulling a fish that is running away pulls harder and strains the line more.
- **The line snaps** when tension reaches the rod's limit, or when the fish gets further than the line reaches. The
  bait and the fish are lost.
- **Landing it**: once the fish is reeled within a tile of the rod tip, it goes into the player's things.
- **What everyone sees**: the line from the rod tip to the bobber (or the fish), the fish moving, and the rod bent
  back the more the line's tension.

## Fish (each its own data: spawn chance, speed/strength, mass, wait between bursts)

| Water                   | Usual   | Better catch  |
| ----------------------- | ------- | ------------- |
| Shallow sea (the shelf) | anchovy | goldfish      |
| River (the meadow's)    | catfish | rainbow trout |
| Deep sea                | bass    | surgeonfish   |

They are new items (the icons in res/icons/food/fish), not edible for now.

## Configurable

Everything is numbers in a new data file (`data/fishing.json`): each rod's cast distance, line length, snap tension,
pull strength, tension build and ease rates; the bait's effect on bite time and on catching the better fish; the
water's friction; the 120° cone; each fish's numbers. One rod now (the existing fishing rod); a better rod or line is a
new entry.

## Approaches (the how: my call, as the user handed it over)

1. **The server runs the fight** from the movement keys it already gets every tick (chosen). One authority, as the
   creatures are; the pages draw what it sends. Online, a pull shows a round trip after it is made (offline it is at
   once).
2. The page runs the fight and tells the server the catch: smooth, but the page would be trusted, against how the
   game is built.
3. The server runs it and the page predicts the fish: smooth and authoritative, but a second copy of the physics to
   keep in step; worth it later if online pulling feels laggy.

## Non-goals

No hold-to-cast distance, no eating the fish, no new rods or lines beyond the data entry for the existing rod.
