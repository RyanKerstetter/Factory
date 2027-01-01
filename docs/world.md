# The world

## Islands

The world is a chain of **biomes**, one for each step of the game, each an island of its own in an endless sea: the **forest** (where players start), the **mountains**, the **meadow** and the **desert**. The chain curves round from island to island, and the desert is joined to the meadow by land.

Neighbouring islands are always placed so their coasts can never touch, so **the only way between them is by boat**. Pale shallows (the **shelf**) run round every coast and all the way across between neighbours, showing which way to sail. Beyond the shelf is dark **deep ocean**, which slows a raft badly, though not a sailboat. There is nothing out there.

The land is flat. The ground is painted as pixel art, at the same size of pixel as the icons:

- **Textures.** Each kind of ground has its own (blades of grass, rippled sand, cracked slabs of rock, drifts of snow), with small things strewn over it (tufts, flowers, pebbles, shells). They are only for show: nothing painted can be picked up.
- **Edges.** Where two kinds meet, the one that lies higher laps over the other (grass over sand, snow over rock), with a ragged, wandering edge and a thin shadow under it. Between two kinds of land only the painting does this: every tile is still one kind of ground, and building and growing go by the tile.
- **Under ore** the ground is bare stone: grey on the meadow, sandstone in the desert, in ragged patches that break up into the grass or the sand round them. At a camp it stays that way when the ore is gone; ore put down anywhere else on them has it while it stands. A rock is always the colour of the stone it lies on.
- **Water** is see-through. Its bed shows in the shallows (sand, rock by a rocky shore, gravel in a river), and is lost in the blue as it gets deeper, down into the deep ocean.
- **Dungeon walls** are painted the same way: cut stones along the edge of the floor, rough rock behind them breaking up into the dark, and courses of masonry on the side you see, taller than a person but lower where they stand between you and the floor, hung with icicles in the crypt and carved in the pyramid. Frost or sand lies on them in patches.
- **Things standing on it** are painted in the same pixels: walls, floors, stations and machines, boats, trees, bushes, grass and crops, rocks, ore, clay, sand and cacti, and the camps, tombs and pyramids. Players, animals and monsters are painted too, in pixels half the size: they are built of blocks, soft all over with no lines round their edges, and only small things on them (horns, antlers, ears) are any other shape. The rest are plain shapes (a rock is a boulder, a barrel is round) with blotchy pixels painted on their surface; metal bands and rivets stand out from what they hold.
- **The water's edge** is real. It curves and wanders over the first tile of water, and where the sand is painted is where you can walk: players, animals and monsters stop at it and slide along it, boats float up to it, casts have to land past it, and the waves break on it. Building still goes by the tile: a tile of water takes a pier, however much sand shows on it. F3 shows it with the other hitboxes.

Code: `render3d/ground-textures.ts` (each ground's colours, texture and what is strewn on it: the place to change how one looks), `render3d/ground-colors.ts` (how they lap over each other, and the water), `render3d/dungeon-walls.ts` (the dungeons' walls), `render3d/ground.ts` (the 3D ground they are painted on), `render3d/painted.ts` (painting a model's faces), `brushes.ts` (the colours of each stuff, and how boards and stones are drawn), `stuffs.ts` (the stuffs themselves) and `paint-over.ts` (painting a model built of plain parts), `app/shared/src/world/shore.ts` (the water's edge: `wetAt`, how wet any point is), `keepDry` in `movement.ts` (stopping and sliding at it), `render3d/shoreline.ts` and `waves.ts` (the waves rolling in to it).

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

Code: `plantAt` and `DEFAULT_PLANT_GENERATION` in `world-gen.ts`, regrowth in the room's `wild-growth.ts`, `canGrowAt` and `isBeachAt` in `terrain.ts`, growth times in `data/world/plants.json`.

## Day and night

Each day ends in night, and the sun and the shadows turn across the sky. **Night is pitch black** outside the light of fires and torches, so without a torch in hand, out of the light, you are in the dark. Sleeping in any bed at night brings the morning for everyone. The dungeons have no day or night. The host can turn the cycle off, or set the time and the clock's speed.

**Light.** A lit campfire, oven or kiln, and every torch (placed or carried), lights the tiles round it. Light spreads the shortest way round whatever blocks it, so it doesn't go through walls or a shut door, and overlapping lights add up. Items on the ground take the light where they lie, so they vanish in the dark.

Code: `daylight.ts`, `app/shared/src/buildings/light.ts` (`stopsLight`), colours in `lighting.ts`.

## The cold

A player's **body** has its own temperature, which drifts towards the temperature round them: the air's, plus a fixed warmth for each level of **insulation** they wear. Each armour piece gives its own insulation, and the levels add up. The design aim: a full first armour set keeps a player from slowing as the frost lich's fight starts, until the hall grows colder; later sets will give more. Any fire (lit, or still burning off its fuel) warms anyone near it, so you can always warm up.

It's the body that counts, not the air. Below freezing you slow down, more and more as it gets colder; past deadly cold you lose health steadily, and no armour stops that. **Nothing shows the body's temperature or the insulation worn**, except each armour piece's tooltip. Players learn what their armour is worth by how fast the cold gets to them. They see it as **frost** creeping in from the edges of the screen, and in the **snow**, which falls heavier the colder the air is.

Code: `cold.ts` (`INSULATION_WARMTH`, `coldSpeedPercent`), `frost-view.ts`, `render3d/snowfall.ts`.

## Camps

Every camp is kept by a building that stands at its middle: a skeletons' **statue** (mountains), a goblins' **lean-to** (meadow) or a mummies' **tomb** (desert). While it stands, its monsters come back some time after being killed (never while a player is watching), and so do its rocks and frostgrass. **Break the building** (a statue with a pickaxe, the others with the building hammer) and the camp is gone: nothing comes back. It takes many hits, one a swing whatever the tool, with a health bar over it meanwhile, and mends if left alone for a few seconds. How many of each monster a camp keeps is rolled when it is made, and again each time its dead return.

Camps are spread evenly over their island, with a minimum per island scaled by its size, so no world is ever without a kind of camp, or its metal. Half the skeletons' camps are in the snow, where frostgrass grows. Monsters at a camp patrol round its fire, each picking spots away from the others; alert one and the whole camp comes. Camps can also be placed as items, each only in its own biome.

Code: `Camps` in the room's `camps.ts`, `spreadCamps` in `terrain.ts`, `data/world/camps.json`.

## The dungeon: the ice crypt

A mausoleum deep in the mountains' snow is the way in. Its doorway takes each player into a **copy** of the dungeon of their own, or into the copy a friend is already in. Nothing can be built or broken inside.

**It stays as you leave it until the lich falls.** A room you cleared of every guard stays cleared, whether you walk out, get knocked out or close the world, and whoever goes in next goes into the same one. A room with any guard still standing doesn't: once everyone is out of the dungeon, its dead guards are back and the rest are healed. Once the lich is dead and everyone has left, the next to go in finds it whole again.

- **The way through** passes room after room of guards. The layout keeps each room's guards out of sight of the next room, and close enough together that hitting one wakes the whole room.
- **Spike traps**, hard to see, lie in the floor and walls. Stepped on, one fires a moment later, hurting players and monsters alike, then recharges: set it off, step back, and go while it recharges.
- **The lich's hall**: a door opens once every guard is dead. Crossing the line into the hall starts the fight and shuts the door behind everyone. The **frost lich** never moves. Every few seconds it casts a spell, its staff's pose telling which. Close-range spells (a blizzard, frozen wisps that chase players) come when most players are near; ranged ones (falling icicles, a fan of ice shards) when most are far. Now and then it calls up skeleton archers instead. The hall grows colder as the fight goes on, so a slow fight freezes you. The lich has more health for each player in the fight. If everyone in its rooms falls or leaves, the door opens and the lich is whole again.
- **Its reward**: for every player who hurt it, a lich core and one of its weapons, both bound to them so nobody else can take them. Which weapon is picked by the chances in its file (`rewards` in `data/creatures/mobs/frost-lich.json`): the permafrost is the rarest. Stairs at the top of the hall open once it falls.

Code: `app/shared/src/world/dungeon.ts` (the layout is text: edit it to change the dungeon), `app/room/src/world/dungeons.ts`, `frost-lich.ts`, `data/creatures/mobs/frost-lich.json`.

## The pyramid

The desert's dungeon works the same way: copies per group, rooms of guards (mummies and dust elementals), a door, a line and a boss hall, with the same reset for the boss. Its three rooms are small, each with a pillar or a short wall in the middle, and the passages between them turn, so there is no long straight run to back away down while shooting. The way into each is blocked by sandstone walls that only a **bronze pickaxe** breaks; nothing else inside can be broken. It is as warm as the desert outside, and has no traps.

Like the crypt, it stays as you leave it until its boss falls, broken walls and all.

**The golem** is the pyramid's guardian: a tall figure of carved sandstone blocks, its core glowing in its chest. It walks after you, slower than you run. When close it stomps, or scoops up gravel and flings it in a fan at where you were a moment before, so keep moving. The stomp hurts everyone close round it and splits the ground: cracks run out from its feet, and a moment later an earthquake hurts everyone still standing within their reach, so run clear of them. Further off it throws boulders, or fires its laser: its core glows and a thin line of light from it settles on you, then draws back a little to one side, either one at random, to where the beam will start. Then the beam fires from its chest and sweeps back through you and on part of the way round, so watch which side the line draws to: the beam comes from there, and behind the golem is safe. The beam reaches across the hall but stops at its walls. Close to the golem you can stay ahead of it by running round; far off you can't, so get in close before it reaches you. With more of you there, it throws gravel at each player in range in turn, and its boulders at the one it is after, then a few at each of the others. Apart from the laser and the cracks, nothing on the ground warns where an attack will land, only its pose and sound. Once started, an attack can't be stopped, and the golem can't be knocked back. Every so often it pounds the ground and rocks fall across the hall in waves, each warned only by a growing shadow, and the gap between rockfalls shortens as the fight goes on. It leaves every player who hurt it a golem core of their own, bound to them.

Code: `PYRAMID_LAYOUT` in `dungeon.ts`, `app/room/src/creatures/monsters/golem.ts`, `data/creatures/mobs/golem.json`.
