# The world

## Islands

The world is a chain of **biomes**, one for each step of the game, each an island of its own in an endless sea: the **forest** (where players start), the **mountains**, the **meadow** and the **desert**. The chain curves round from island to island, and the desert is joined to the meadow by land.

Neighbouring islands are always placed so their coasts can never touch, so **the only way between them is by raft**. Pale shallows (the **shelf**) run round every coast and all the way across between neighbours, showing which way to sail. Beyond the shelf is dark **deep ocean**, which slows a raft badly. There is nothing out there.

The land is flat. The ground is drawn as pixel art, every tile as what it is, with no blending across tile edges.

Code: `BIOMES` in `app/shared/src/world/terrain.ts` (each biome's order, size, temperature and soil), `isShelf` in `coast.ts`, world sizes in `WORLD_SIZES`.

## The biomes

- **Forest**: trees, berry bushes, grass, mushrooms and loose flint; chickens and deer; sand beaches. Fresh water comes only from wells.
- **Mountains**: rocks thick on the ground; wolves; the skeletons' camps; the way into the dungeon. It is mild where it meets the forest and grows colder further in, deadly at the dungeon entrance.
- **Meadow**: bright grass with flowers, sunflowers, beehives, and winding **rivers** of fresh water running from inland to the sea. Clay lies along the riverbanks and slowly comes back after it's dug. Cows live here, and so do the goblins' camps, which hold the meadow's only metal.
- **Desert**: sand all over, cacti, pockets of sand to dig, and palm trees near the shore; scarabs; the mummies' tombs, which hold the desert's only metal; and the pyramid.

**The fog.** The meadow and the desert are hidden under a wall of fog for each player until they eat a **truesight flesh** (made at the altar). Until then nothing there is drawn or mapped, and the land is as solid as a wall. Eating one lifts the fog for that player alone, for good.

## What grows wild

The server grows every island's plants from the seed when the world is made. Nothing grows near the spawn.

- **Trees** don't break to fists. Punching one knocks a stick (and a leaf) loose now and then, forever. Only an axe fells it, and now and then a felled tree drops a gnarled band (an accessory). A knife strips bark instead.
- **Palm trees** fall only to the bronze axe, for palm logs and coconuts. A coconut planted on sand grows back into a palm.
- **Bushes** break to anything, for fiber and berries, and can be walked through slowly.
- **Rocks** break only to a pickaxe, for stone and flint. So do copper and tin rocks, clay, and pockets of sand. Loose **flint** in the forest is knocked free by any hit, and slowly comes back on the same spot.
- **Cacti** break to anything, and replant only on the desert's sand. **Sunflowers** give seeds and a sunflower.
- **Mushrooms** grow in the forest, can be planted on any soil, and grow more bulbs over time.
- **Frostgrass** grows wild only at the skeletons' camps in the snow, and comes back with the camp's monsters while its statue stands. Its seeds grow only in farmland where snow lies.
- **Grass** and **berry bushes** spread back slowly, so a world never runs out. Pulled grass can give seeds, and on the meadow flax seeds too; cut with a knife, it gives straw.

**Where plants take root:** grass, bushes and saplings need soil, so not sand and not the mountains. A forest beach is not the desert's sand: no cactus, palm or farmland goes on a beach. Wild regrowth stays a few tiles clear of anything a player has built, unless it spreads from grass or bushes already there: planted grass in a pen grows into a lawn, even while its farmer is away.

Saplings (from acorns) and berry sprouts (from berries) grow a stage at a time on their tile's random ticks. Punching one before it's grown gives its seed back.

Code: `plantAt` and `DEFAULT_PLANT_GENERATION` in `world-gen.ts`, regrowth in the room's `wild-growth.ts`, `canGrowAt` and `isBeachAt` in `terrain.ts`, growth times in `data/plants.json`.

## Day and night

Each day ends in night, and the sun and the shadows turn across the sky. **Night is pitch black** outside the light of fires and torches, so without a torch in hand, out of the light, you are in the dark. Sleeping in any bed at night brings the morning for everyone. The dungeons have no day or night. The host can turn the cycle off, or set the time and the clock's speed.

**Light.** A lit campfire, oven or kiln, and every torch (placed or carried), lights the tiles round it. Light spreads the shortest way round whatever blocks it, so it doesn't go through walls or a shut door, and overlapping lights add up. Items on the ground take the light where they lie, so they vanish in the dark.

Code: `daylight.ts`, `app/shared/src/buildings/light.ts` (`stopsLight`), colours in `lighting.ts`.

## The cold

A player's **body** has its own temperature, which drifts towards the temperature round them: the air's, plus a fixed warmth for each level of **insulation** they wear. Each armour piece gives its own insulation, and the levels add up. The design aim: a full first armour set keeps a player from slowing as the frost lich's fight starts, until the hall grows colder; later sets will give more. Any fire (lit, or still burning off its fuel) warms anyone near it, so you can always warm up.

It's the body that counts, not the air. Below freezing you slow down, more and more as it gets colder; past deadly cold you lose health steadily, and no armour stops that. **Nothing shows the body's temperature or the insulation worn**, except each armour piece's tooltip. Players learn what their armour is worth by how fast the cold gets to them. They see it as **frost** creeping in from the edges of the screen, and in the **snow**, which falls heavier the colder the air is.

Code: `cold.ts` (`INSULATION_WARMTH`, `coldSpeedPercent`), `frost-view.ts`, `render3d/snowfall.ts`.

## Camps

Every camp is kept by a building that stands at its middle: a skeletons' **statue** (mountains), a goblins' **lean-to** (meadow) or a mummies' **tomb** (desert). While it stands, its monsters come back some time after being killed (never while a player is watching), and so do its rocks and frostgrass. **Break the building** (a statue with a pickaxe, the others with the building hammer) and the camp is gone: nothing comes back. How many of each monster a camp keeps is rolled when it is made, and again each time its dead return.

Camps are spread evenly over their island, with a minimum per island scaled by its size, so no world is ever without a kind of camp, or its metal. Half the skeletons' camps are in the snow, where frostgrass grows. Monsters at a camp patrol round its fire, each picking spots away from the others; alert one and the whole camp comes. Camps can also be placed as items, each only in its own biome.

Code: `Camps` in the room's `camps.ts`, `spreadCamps` in `terrain.ts`, `data/camps.json`.

## The dungeon: the ice crypt

A mausoleum deep in the mountains' snow is the way in. Its doorway takes each player into a **copy** of the dungeon of their own, or into the copy a friend is already in. Copies are never saved, and an empty one is cleared away after a while. Nothing can be built or broken inside.

- **The way through** passes room after room of guards. The layout keeps each room's guards out of sight of the next room, and close enough together that hitting one wakes the whole room.
- **Spike traps**, hard to see, lie in the floor and walls. Stepped on, one fires a moment later, hurting players and monsters alike, then recharges: set it off, step back, and go while it recharges.
- **The lich's hall**: a door opens once every guard is dead. Crossing the line into the hall starts the fight and shuts the door behind everyone. The **frost lich** never moves. Every few seconds it casts a spell, its staff's pose telling which. Close-range spells (a blizzard, frozen wisps that chase players) come when most players are near; ranged ones (falling icicles, a fan of ice shards) when most are far. Now and then it calls up skeleton archers instead. The hall grows colder as the fight goes on, so a slow fight freezes you. The lich has more health for each player in the fight. If everyone in its rooms falls or leaves, the door opens and the lich is whole again.
- **Its reward**: for every player who hurt it, a lich core and one of its weapons, both bound to them so nobody else can take them. Which weapon is picked by the chances in its file (`rewards` in `data/mobs/frost-lich.json`): the permafrost is the rarest. Stairs at the top of the hall open once it falls.

Code: `app/shared/src/world/dungeon.ts` (the layout is text: edit it to change the dungeon), `app/room/src/world/dungeons.ts`, `frost-lich.ts`, `data/mobs/frost-lich.json`.

## The pyramid

The desert's dungeon works the same way: copies per group, rooms of guards (mummies and dust elementals), a door, a line and a boss hall, with the same reset. Each way between rooms is blocked by sandstone walls that only a **bronze pickaxe** breaks; nothing else inside can be broken. It is as warm as the desert outside, and has no traps.

**The golem** walks after you, slower than you run. When close it stomps or swings its fists; further off it throws boulders or leaps at you. Nothing on the ground warns where an attack will land, only its pose and sound. Once started, an attack can't be stopped, and the golem can't be knocked back. Every so often it pounds the ground and rocks fall across the hall in waves, each warned only by a growing shadow, and the gap between rockfalls shortens as the fight goes on. It leaves every player who hurt it a golem core of their own, bound to them.

Code: `PYRAMID_LAYOUT` in `dungeon.ts`, `app/room/src/creatures/monsters/golem.ts`, `data/mobs/golem.json`.
