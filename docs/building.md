# Building

Walls, floors, doors, fences, chests and furniture are made at the **carpenter's bench**, a station like the others (see [crafting.md](crafting.md)) that includes no other station. Anything that puts a building down does so with a right click; R turns it first, except for things that take their shape from what they join (walls, doors, fences, gates, floors, pipes).

## The building hammer

The **building hammer** takes down what was built, and the camps' lean-tos and tombs; no axe, pickaxe or weapon touches them. Trees, rocks, the skeletons' statues and the pyramid's sandstone walls break to their own tools instead. A few things come apart at any hit: a stack of bricks (giving back every brick), an empty ingot mold or its hardened ingot, and a dried hide knocked off its rack. Holding the hammer, the tile under the mouse lights up when it's in reach and has something built on it. Each swing takes one hit, so a building's hits in `data/buildings.json` are how many swings it takes. What stands on a tile comes down first, then the floor under it. A building gives back its item and everything in it, except a straw mat, which comes apart.

Anything hit (built things, and trees, bushes and rocks) heals back if left alone for a few seconds. Its health bar shows until it's whole.

Code: `isHammered` in `breaking.ts`, `hammerAt` in the room's `hits.ts`.

## Walls, doors and floors

- **Walls** (wooden, stone or brick) all join the walls and doors beside them, whatever they're made of. They are equally thick and tall, and stop players and animals. Stone walls are drawn with battlements; brick walls are plain.
- **Doors** go in a wall of any kind and take their frame from the walls beside them. A door opens by itself for a player, and a right click holds it open or shut. Nothing runs across over a doorway.
- **Floors** (wooden or stone) lie under whatever stands on their tile, so anything can be put down on a floor, and items lie on it. A floor reaches a little past its tile where there's no floor beside it, so it meets a wall cleanly. Nothing grows through a floor.

Light doesn't pass walls or a shut door (see [world.md](world.md)).

Code: `isWallKind` and `wallBoxes` in `fences.ts`, `masonryWall` in `models/structures.ts`.

## Fences and gates

Fences join the fences and gates beside them, and block only where the post and rails are drawn, so you can walk close round them. A **gate** opens by itself while a player is near; a right click holds it open or shut, and one shut by hand opens again once a player walks through. **Animals only pass an open gate, and only when led on a rope or going for food**, so a gate left open doesn't let a herd wander off.

**Tying up:** right-click a fence, then an animal or a raft nearby, and it is tied to the fence on a rope (the one you were leading it on, or one from your things). A fence holds one. Tied things stay tied in saves. Right-click the fence again to untie; if the fence is taken down, the rope falls off. Ropes themselves are in [creatures.md](creatures.md).

## Chests and furniture

- **Chests** can be named (the name shows when you hover over one). **Sort** merges stacks in item order, and **Top up** fills each stack the chest already has from your inventory (not the hotbar), adding nothing new. Sort and Top up sit on the left, nearest the inventory. **Store all** and **Take all** sit on the right.
- An **armour stand** wears armour on show: three slots, each taking only armour for that part of the body.
- A **feed trough** feeds animals (see [creatures.md](creatures.md)).
- **Tables** and **chairs** are put down like buildings and stand in the way. Beds are in [playing.md](playing.md).

An open chest or station closes as soon as you walk out of reach.
