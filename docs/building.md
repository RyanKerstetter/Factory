# Building

Walls, floors, doors, fences, chests and furniture are made at the **carpenter's bench**, a station like the others (see [crafting.md](crafting.md)) that includes no other station. Anything that puts a building down does so with a left click (drag to put down a row); R turns it first, except for things that take their shape from what they join (walls, doors, fences, gates, floors, piers, pipes).

## The building hammer

The **building hammer** takes down what was built, and the camps' lean-tos and tombs; no axe, pickaxe or weapon touches them. Trees, rocks, the skeletons' statues and the pyramid's sandstone walls break to their own tools instead. A few things come apart at any hit: a stack of bricks (giving back every brick), an empty ingot mold or its hardened ingot, and a dried hide knocked off its rack. Holding the hammer, the tile under the mouse lights up when it's in reach and has something built on it. Each swing takes one hit, so a building's hits in `data/buildings/buildings.json` are how many swings it takes. Every built thing takes at least two, so one stray click never takes a building down. What stands on a tile comes down first, then the floor under it. A building gives back its item and everything in it, except a straw mat, which comes apart.

Anything hit (built things, and trees, bushes and rocks) heals back if left alone for a few seconds, built things a little sooner. Its health bar shows until it's whole. Anything a world is loaded with that isn't whole heals the same way.

Code: `isHammered` in `breaking.ts`, `hammerAt` in the room's `hits.ts`.

## Walls, doors and floors

- **Walls** (wooden, stone or brick) all join the walls and doors beside them, whatever they're made of. They are equally thick and tall, and stop players and animals. Each has its own top: uneven boards and corner posts on wood, battlements on stone, a stepped cap on brick.
- **Doors** go in a wall of any kind and take their frame from the walls beside them. A door opens by itself for a player, and a right click holds it open or shut. Nothing runs across over a doorway.
- **Floors** (wooden or stone) lie under whatever stands on their tile, so anything can be put down on a floor, and items lie on it. A floor reaches a little past its tile where there's no floor beside it, so it meets a wall cleanly. Nothing grows through a floor. The building hammer's first swing at a floor lays it as a **path** instead: a narrow strip down the middle of its tile that joins the floors and paths beside it. The next swing takes it up, whatever its hits, and gives it back; a path never mends back into a floor.

- **Piers** (from the oak workbench) go in shallow water: the pale shelf by the coasts, rivers and ponds, never the deep ocean, and not where a boat lies. They are narrower than their tile, and join the piers and the land beside them (a block of them is one wide deck), and you walk on them as on land; so do animals and monsters. A pier is a floor over water: fences and anything else that goes on a floor goes on it, but no farmland. No boat floats under one, but one lies right up against its boards. The building hammer takes it up, once nothing stands on it, and refuses while a player, an animal, a monster or a pet is on it. What it gives back, and what lay on it, lands at the feet of whoever took it up.

Light doesn't pass walls or a shut door (see [world.md](world.md)).

Code: `isWallKind` and `wallBoxes` in `fences.ts`, `render3d/models/walls.ts` and `floors.ts` (how they look), `app/shared/src/world/piers.ts` (what counts as open water).

## Fences and gates

Fences join the fences and gates beside them, and block only where the post and rails are drawn, so you can walk close round them. A **gate** opens by itself while a player is near; a right click holds it open or shut, and one shut by hand opens again once a player walks through. **Animals only pass an open gate, and only when led on a rope or going for food**, so a gate left open doesn't let a herd wander off.

**Tying up:** right-click a fence, then an animal or a boat nearby, and it is tied to the fence on a rope (the one you were leading it on, or one from your things). A fence holds one. Tied things stay tied in saves. Right-click the fence again to untie, from however far off; if the fence is taken down, the rope falls off. Ropes themselves are in [creatures.md](creatures.md).

## Chests and furniture

- **Chests** can be named (the name shows when you hover over one). **Sort** merges stacks in item order, and **Top up** fills each stack the chest already has from your inventory (not the hotbar), adding nothing new. Sort and Top up sit on the left, nearest the inventory. **Store all** and **Take all** sit on the right.
- An **armour stand** wears armour on show: three slots, each taking only armour for that part of the body.
- A **feed trough** feeds animals (see [creatures.md](creatures.md)).
- **Tables** and **chairs** are put down like buildings and stand in the way. Beds are in [playing.md](playing.md).
- **Sitting:** right click a chair in reach to sit in it, facing the way it faces; one player sits in a chair at a time. A movement key stands you up onto the spot next to the chair that way (diagonals too); if that spot is blocked you stay seated, and another way works. Stood up, you are held still for a moment before you walk on. A key you were already holding as you sat down only counts once you let go of it and press it again. While seated you can't walk, but everything else works, and an attack's step forward doesn't move you. A hit that knocks you back knocks you off the chair, and if the chair is taken down you stand where it was. Leave the game seated and you come back standing beside it.

Code: `seats.ts` (the shared rules, which the page plays too, so getting up is at once), `sit` and `knockedOffSeat` in the room's `room-players.ts`, `PlayerMoves.move`, and `sitDown` in `render3d/player-pose.ts`.

An open chest or station closes as soon as you walk out of reach.
