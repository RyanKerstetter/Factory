# Crafting

How things are made: by hand, at work stations, in fires and barrels, by metalwork, with pipes and steam, and at the altar. The recipes and their numbers are in `data/recipes/`.

## Work stations

Hand crafting, the **stump**, the **oak workbench**, the **palm workbench**, the **carpenter's bench**, the **pottery station**, the **anvil** and the **alchemy table** all work the same way. You pick a recipe from the book on the right of the panel and press **Craft**:

- **Craft loads the station.** What one more takes goes into the input slots (Shift: five more; Ctrl: as many as you can). It counts what's in the station already, so half in the station and half on you is enough.
- **The output slot counts too.** Something the station just made and still holds is moved back in first, so planks made there go straight into what's made from them next.
- **Tools.** A recipe that needs a tool can be made if the tool is on you or already in the tool slot. Craft puts it in, swapping out a different one. (The alchemy table has no tool slot: none of its recipes needs a tool.) Tools are never used up. A tool Craft lent you comes back once you have left the station and it has stopped, wherever you are by then, if you have room. Leave the game while it is still working and the tool stays in it.
- **"Any of a kind" ingredients** (such as any cooked meat) go in as one kind only, so the input slots never fill with every kind you carry.
- **It keeps going without you.** Once Craft has started it, a station works through what is in it whether you stay or not, and stops when it runs out or has no room for what it makes. Stations run in lockstep, like the loom (see [architecture.md](architecture.md)).
- **Progress shows in the panel.** An arrow fills as it works, and a line at the foot of the panel says what it's making.

**Bigger stations include smaller ones.** Each station has a speed, and can include other stations: it makes everything they make, as well as its own recipes, so a bigger station always does what a smaller one does and nothing is declared twice. Hand crafting is the slowest "station"; the stump includes it, the oak workbench includes the stump, and the palm workbench includes the oak one. A recipe made at a faster station than the one that declares it takes proportionally less time. Includes can chain, but never in a circle.

**Hand crafting** queues: each Craft click adds one to a queue, made one after the other, whether the inventory stays open or not. Ingredients are taken as each one finishes; if they are gone by then, the rest of the queue is let go. What waits shows at the foot of the inventory's panel, a tile for each recipe with how many. Clicking a tile cancels one of them (Shift: five; Ctrl: all), the last asked for first, and the one being made only when no other of its kind is left. Nothing was taken for it, so nothing is given back.

**Tool tiers.** A tool has a tier (the makeshift tools are the lowest). A recipe can ask for a tool kind of at least some tier, so a better tool added later still works (palm planks need a bronze axe, for example).

**Recipe books** are grids of pictures in the same groups everywhere (Materials, Weapons, Armour, Ammo, Tools, Buildings, Food), followed by a machine's own groups. What you can't make yet is greyed out.

The **palm workbench** (made at the oak workbench from palm planks and bronze plates) is where everything built of palm planks and bronze is made: the alchemy table, the mechanical loom, the bronze heater and boiler, the bug net, the lunchbox, the fishing rod, piers and the sailboat. What came from the anvil still takes its hammer. The bronze crossbow is made at the anvil with the other bronze weapons.

The **alchemy table** makes empty potions from glass (melted from sand in the kiln), and potions in them. It has a small tank holding one bucket of any liquid, filled by the bucket or by a pipe (see Pipes and steam). Its potion recipes each take a bucket from it (honey for a rejuvenation potion, frostgrass soup for a defense potion, blood for a poison potion), and won't start without it. The poison potion isn't drunk: it coats bolts into poison bolts at the oak workbench (see [combat.md](combat.md)).

The **disassembly table** (made at the oak workbench) takes things apart rather than making them. Each of its recipes takes one thing, and is shown in its book as that thing, with what it gives listed under it; what it gives comes out into its four output slots, and it only starts with room there for all of it. It takes apart every weapon and piece of armour that is made one at a time (not ammunition) for half of each thing that made it, rounded up (what goes on the altar for it too, but not a liquid), worked out from how it is made, so a recipe changed changes what it gives back. The frost lich's weapons, which are never made, have their own recipes (bones and essence, and the permafrost an ice crystal besides), and so does every fish (raw fish and scales).

Code: `app/shared/src/crafting/stations.ts` (`STATION_LAYOUT`, `fitsTool`, `oneKindEach`, `stepStation`), `topUp` and `reuseMade` in `game/buildings/crafting.ts`, `returnLentTools` in the room's `upkeep.ts`, `handCraft` in the room's `commands.ts`, `ui/hand-craft-view.ts`, `GROUP_ORDER` in `recipe-book.ts`.

## Fires

The **campfire**, **makeshift oven**, **kiln** and **bronze heater** are all fires. You put fuel in and light it.

- **Craft loads the cook slot**, as at a station: pick a recipe from the fire's book and press Craft, and what it cooks goes in from your things (Shift: five more lots; Ctrl: as many as you have and the slot holds). Not while something else is in the cook slot. Craft doesn't light the fire or add fuel.

- **Fuel sets the heat.** Each fuel can only get a fire so hot (sticks least, then planks, then logs, and charcoal hottest), and the heat climbs to that and falls when the fuel runs out. A burnt log sometimes leaves charcoal.
- **Putting a fire out** only stops it taking new fuel. What's already burning burns to the end, keeping it hot.
- **Cooking.** Food in the cook slot cooks once the fire is hot enough, faster the hotter it is. Leaves cook into **smoke**, which calms angry bees nearby.
- **Neighbours get the heat.** Barrels, drying racks and boilers beside a fire (or one tile further, at half) get its heat, across chunk edges too; a brick stack fires only right beside one. Any fire warms nearby players.
- **Meat, chicken and fish** cook on any fire into cooked meat, cooked chicken and cooked fish, each of which counts as "any cooked meat".
- **The oven** includes what a campfire cooks and does it faster, and it also bakes dough into bread.
- **The kiln** fires what nothing else will: unfired crucibles and ingot molds; scarab shells into hot shells (quenched in a full barrel of water into tempered shells, for bronze armour); sand into glass; logs into charcoal; and the metal in a crucible. It fires bricks one at a time, much faster than a stack does.
- **The bronze heater** cooks nothing; it makes fuel last longer, to heat what's beside it.

Firing clay and melting metal need more heat than wood gives, so **charcoal is the key to everything after the campfire**.

Code: `stepCampfire` and `isBurning` in `machines.ts`, `FireKind`, `Chunk.spreadHeat`, `loadFire` in `game/buildings/crafting.ts`, `data/recipes/fire.json`.

## Clay and bricks

The pottery station shapes clay into unfired bricks, fire clay, unfired crucibles and unfired ingot molds. An unfired brick is put down as a **stack of bricks**, and more are added to it, up to a limit. Beside a hot enough fire the whole stack fires at once; away from one it waits, keeping its progress. Adding a brick starts it over. A hit takes the stack down and gives back every brick. Grinding a brick with the mortar and pestle gives grog, for fire clay.

## Metalwork

- **Metal from camps.** Copper and tin come from rocks at the goblins' camps and the mummies' tombs.
- **The crucible** holds a few ingots' worth of metal: chunks, ingots, or anvil parts, each worth the ingots that went into them. In a hot kiln, one metal melts into that metal, and metals together melt only in an alloy's proportions (`alloys` in `crucible.json`: bronze is copper and tin). A wrong mix just sits there. A molten crucible can't be opened.
- **Items that carry things.** A crucible keeps what it holds wherever it goes, as does a lunchbox: in chests, on the ground, in saves. Such an item never stacks, and recipes only count plain ones.
- **The ingot mold** is put on the ground. Pour a molten crucible into it, one ingot's worth at a time; it hardens over a while, glowing as it cools, and then the ingot is taken out.
- **The anvil** needs a hammer in its tool slot for every recipe. It makes rods, plates, gears and nails from any metal, as well as the bronze tools, weapons, armour and pipes.
- **The wrench** sets pipes' ends.

Code: `crucible.ts`, `item-data.ts` (items that carry something), the room's `metalwork.ts`, `data/recipes/anvil.json`.

## Barrels

A barrel holds several buckets of one liquid and one slot of solids. It starts open, showing its liquid; **sealed**, it takes nothing in or out by hand (pipes still work). It works on the first recipe whose ingredients are in it, and many need the heat of a fire beside it. What barrels make:

- **compost**, from organic things, open and dry;
- **tannin**, from water and bark, boiled;
- **leather**, from dried hides and tannin: a bucket of tannin for each hide, as many hides at once as there is tannin for (any more stay in for the next lot);
- **salt**, by boiling off salt water;
- **dough**, from flour and water;
- **frostgrass soup**, from water and frostgrass, boiled; a wooden bowl put in comes out as a bowl of soup;
- **blood**, from raw meat in a hot, sealed barrel;
- **honey**, from honeycomb.

A **bucket** is filled and poured with the left click (the right click opens the barrel). It fills with fresh water at a well or pond, salt water at the sea, or any liquid from a barrel. Only fresh water waters plants or makes tannin. Hides dry on a **drying rack**, faster beside a fire.

Code: `data/recipes/barrel.json`, `barrelHow`.

## Pipes and steam

**Copper pipes** join the pipes beside them, end to end, into a **network** that holds one liquid, a bucket per pipe at most. Each of a pipe's four ends is either not there, joined to the next pipe, an **input** (taking from the building there) or an **export** (giving to it).

What a pipe can take or give is up to the building, through its **tanks**:

- a **well** can only be drawn from, and gives water endlessly at a steady rate;
- a **boiler** only takes water in, and only gives steam out;
- a **loom** only takes steam in;
- a **barrel** takes and gives any bucket liquid, so it can sit between a well and a boiler;
- the **alchemy table** only takes a liquid in (into its tank, for its potions).

A placed pipe picks the first end that makes sense. The wrench cycles an end through what it can be, which is also how two networks are joined or split. Right-clicking a pipe with anything else shows what its network holds. Joined networks with different liquids keep the liquid most of their pipes held; a broken pipe spills what it held.

- **The bronze boiler** turns water into steam while it is hot enough. It holds water and steam separately, and its water never comes back out.
- **The mechanical loom** weaves by itself on piped steam. Craft loads it as at a station; then it keeps making that recipe whenever it has the ingredients and the steam, whether or not anyone is there. Thread, sheets and fishing line are made here. It uses steam at a steady rate while it weaves, a bucket at the start of each stretch of time set in its data (`steamSeconds`), so a recipe costs as many buckets as stretches it takes. With no bucket for the next stretch it waits, keeping how far it had got.

Code: `app/shared/src/buildings/pipes.ts` (`endModesFor`, `nextEnd`), `tanks.ts`, `steam.ts`. How the networks run on the server is in [architecture.md](architecture.md).

## The altar

The altar performs **rituals**. It draws on the pedestals and barrels in the square round it: its panel lists the rituals, counting each ingredient on the pedestals and each liquid in the barrels. Press **Craft** with everything there and the server takes it all at once, and the altar works through the ritual on its own, with nobody needed. When it finishes, it starts the same ritual again for as long as the pedestals and barrels hold what it takes and there's room for what it makes; a ritual stopped early doesn't restart. Some rituals also take an item placed on the altar itself, such as a lich core. **Taking that back out stops the ritual** and returns everything to where it came from. Broken mid-ritual, the altar gives back the items, and the blood is spilt.

Rituals make the lich core, the worker skeleton, essence, the truesight flesh, the poisonous mushroom, biomass (an accessory), infused bones (a bone on the altar and essence on a pedestal), the skeleton camp, the wolf pet and the bone armour (from infused bones). (Taking things apart is the disassembly table's: see Work stations.)

While it works, each pedestal in turn beams its item to the altar, blood streams in from the barrels, and it ends in a flash and a pillar of light. The altar and its pedestals glow, and light the night round them.

Code: `app/shared/src/crafting/altar.ts` (`ALTAR_REACH`), the room's `rituals.ts` (`stopRitual`), `ritual-timeline.ts`, `data/recipes/altar.json`.

## Other buildings

- **Pedestal:** one slot. Its item floats over it, spinning.
- **Waystone:** name it, then pick any other waystone to travel there. It charges for a few seconds while you stand still (knocked away, it's called off), then puts you down beside the other stone. The server keeps the list of waystones and sends it to every page. Waystones on fogged islands can't be reached until the fog lifts.
- **Lunchbox:** carries a few stacks of food; attacking with it eats everything in it that can be eaten now.
- **Worker skeleton:** made at the altar. For now it only stands there; it will become a worker you program, running on essence.

Code: the room's `warps.ts`, `app/shared/src/buildings/waystones.ts`, `lunchbox.ts`.
