# Adding content

Where things go when adding items, recipes, buildings and creatures.

## The data files

Everything worth tuning lives in `data/`. Each file is checked when the game starts: a wrong entry, a key that isn't an item, or a field in the wrong file stops it with a message naming the problem. The dev server picks changes up on reload; the game server needs a restart.

- **`items.json`**: every item's key, name, picture, what it puts down (`places`), tool kind and `tier`, stack size, `tags` (such as `seed`, `meat`, `organic`), the crop a seed grows, fuel heat and burn time, and what a bucket holds.
- **`weapons.json`**: each weapon's damage, harvest power, reach, timing, lunge, knockback and charged attack. The comment at the top of `weapons.ts` explains each field.
- **`food.json`**: what eating each food does (healing at once; or, for soups and potions, healing or armour for a while; poison). A potion is tagged `potion` in `items.json`.
- **`armor.json`** and **`armor-sets.json`**: each piece's slot, `insulation` and `defense`; each set's pieces and its bonus.
- **`accessories.json`**: what each accessory does while it is worn: `armor` (on top of the armour worn) and `regen` (health back a second). An accessory left out does nothing.
- **`ammo.json`**: what ammunition does to what it hits besides hurting it: `poison` (health a second, through any armour) for `seconds`. Only items tagged `ammo` go here. A bow's `ammo` in `weapons.json` can be a list of what it shoots.
- **`stations.json`**: what each work station makes, its speed, and which smaller stations it includes. Hand crafting is the `player` station. A recipe that takes something apart (the disassembly table's) has `products` (what it gives, each into an output slot) in place of `output` and `count`, and takes one of one thing; weapons and armour need none, as the table works out what each gives back from how it is made.
- **`machines.json`**: what every other working building does: cooking, the oven and kiln, brick firing, the crucible, casting, the heater, boiler, loom, well, barrel, drying rack, the altar's rituals and the lunchbox.
- **`crops.json`** and **`plants.json`**: what grows in farmland and how long it takes, how long wild plants take, and the farmland bonuses.
- **`mobs/<kind>.json`**: one file per creature (not pets or bugs). An animal's file has `life`; a monster's has `attack`. The comment at the top of `mobs.ts` explains the fields.
- **`pets.json`**: each pet's speed, size, fighting style and how it keeps to its owner.
- **`buildings.json`**: how many hits each plant, rock and building takes. Every hittable kind must be listed, and nothing else.
- **`drops.json`**: what plants, rocks and camps drop. A drop can name a `biome`, so it only comes from what stood in that biome (pulled grass on the meadow gives flax seeds this way).
- **`bees.json`**, **`bugs.json`** and **`fishing.json`**: the bees' colonies; the spade and the bugs; the rods and the fish.
- **`world-gen.json`** and **`camps.json`**: how much grows where, the rivers, the camps, the pyramid and the dungeon entrance; and what keeps each kind of camp.

Saves store items by key, so the order of `items.json` is free to change. Changing `world-gen.json` or a camp's rocks changes the untouched ground of old worlds.

## An item, a recipe or a crop

- **An item:** add it anywhere in `items.json`. Its key is how recipes, saves and the code refer to it. An item with `places` is put down as that building with a left click. Until it has a picture, a stand-in is drawn.
- **A recipe:** add it to its station in `stations.json`, or to its machine in `machines.json`.
- **A crop:** add it to `crops.json`, give its seed a `crop`, and give it a model for each growth stage (`render3d/models/plants.ts`).

## An animal or a monster

Add its file to `data/mobs` and its line to `mob-files.ts` (a test catches a missing line). Then give it a model, with one line in the creature looks table, and a hurt sound in `CREATURE_SOUNDS`; tests check every creature has both.

- An **animal** needs `life` and a `growth` stat. Milk and eggs need stats of their own.
- A **monster's** `attack` is one of the attack kinds the shared code knows. What every creature does alike (being hit, pushed, judged where it was seen) comes from the shared creature set.
- A file has `life` or `attack`, never both.

Code: `ANIMAL_MODELS` and `MONSTER_MODELS` in `render3d/creature-looks.ts`, the attack kinds in `app/shared/src/creatures/monsters.ts`, behaviour in `app/room/src/creatures/monsters/monsters.ts`.

## A building

A building is written down in four places, and the compiler points at every `switch` that needs a new case:

1. **What it is**, in the buildings table: its name, a line on what it does, its flags (turnable, solid, natural, breakable), which standard footprint it blocks, any light it gives or stops, how it comes apart under a hit, and how many hits it takes.
2. **What it keeps and does**, in its record: its numbers, lists and slots, which numbers name data (so saves can fix them by key), what it does by itself each tick (in lockstep or on the server: see [architecture.md](architecture.md)), and its tanks if it holds liquid. All liquid, piped or poured, goes through tanks.
3. **How it looks**, in the looks table: its model, what the model depends on (so it's rebuilt when that changes), how a hit sounds and sparks, its map picture, and how far a pipe reaches to meet it.
4. **What a right click does**, if it is usable: its rule in the room's building rules. The room checks that every usable kind has one.

As needed besides: its hits in `buildings.json`, the item that places it, and a panel. A new work station also needs a station kind with a slot layout, and its recipes.

Code: `BUILDINGS` in `buildings.ts`, `RECORDS` in `sim/entity.ts`, `LOOKS` in `render3d/building-looks.ts`, `building-rules.ts`, `PANELS` in `game/buildings/machine-views.ts`, `STATION_KINDS` and `STATION_LAYOUT` in `stations.ts`.

## A plant or a rock

A building marked natural, with its hits in `buildings.json` (or "any hit takes it"). Its break rule says what wears it down (any weapon, one kind of tool, one weapon, or the building hammer), what a hit with anything else is told, and its drops list. What a random tick does to it is in its record.

Code: `breaks` in `buildings.ts`, `drops-data.ts`, `randomTick` in `sim/entity.ts`.

## A new kind of creature

A new set beside the mobs, pets and bugs (rare). It needs:

- its info and name in the protocol, and a field for its positions in the state message;
- on the server, a creature set to keep them (the shared class that stores creatures by ID and chunk, handles knockback, and remembers recent positions for judging attacks), and an entry in the room's list of creature news (what is sent about them each tick);
- a part on the page that handles what it's told.

The compiler points at each place except the room's list. Adding the field's name to the wire codec's names is optional: an unlisted name is still sent, just spelled out.

Code: `CreatureInfos`, `CREATURE_KINDS` and `SIGHTINGS` in `protocol.ts`, `CreatureNews` in `game-room.ts`, `creatureParts` in `game.ts`, `NAMES` in `wire-codec.ts`.

## Changing what a building keeps

- **A number added** to a building's record loads from older saves as 0 (or full hits for `hp`); a list or slots added load empty.
- **A number that names data** (an item, a liquid, a crop, a recipe) also goes in the record's `refs`, so saves can remap it by key.
- **Any other change** to what a save holds raises `SAVE_VERSION`, and existing worlds are converted once with a script, never by compatibility code.

Changing only how a building is sent to pages never touches saves.

Code: `entityFromSave` in the room's `save.ts`, `KEYED_LISTS` in `data-keys.ts`.

## Pictures and models

Item pictures are PNGs under `res/`, at each item's `icon` path. If there's no file, a stand-in is drawn. Metal parts share one base picture per shape, drawn in a fixed palette that the page repaints in each metal's colours. So a new shape is one picture for every metal, and a new metal is one palette.

A liquid's picture is under `res/icons/liquids/`, named in `ui/liquids.ts` (a test fails for a picture there that no liquid uses); a liquid with none is drawn as a drop in its colour. A fire's flame in its panel is `res/icons/general/fire.png`.

Each picture can have a high resolution one too, at the same path under `res/high-res-icons/` instead of `res/icons/`, shown when a player picks that icon style (see Graphics settings in playing.md). Where there is none, the pixel picture is shown. Any picture wider than pixel art is drawn smooth. A metal's base picture is repainted by swapping its palette's exact colours, so a smooth high resolution one would not repaint cleanly.

A UI pack (see Graphics settings in playing.md) is a folder under `res/ui/`, listed in the game by the folder's name. Its pieces are known by their file names, wherever they are in the folder:

- `panel-top-left.png` to `panel-bottom-right.png`: the frame, as nine pieces (`top`, `middle` and `bottom` rows of `left`, `middle` and `right`). The corners are drawn whole, the edges repeat along each side, and the middle repeats inside.
- `inventory-slot.png`: a slot. Its rim is what is left round a pixel art icon, so the inside holds one icon. `inventory-slot-hovered.png`, the same size, is the slot under the mouse, and the recipe picked in a crafting book.
- `inventory-slot-<which>.png` (and `inventory-slot-<which>-hovered.png`), the same size as the slot: a special slot's own square, with what goes in it drawn in, shown while it is empty in place of the faint mark (or the trash's bin). `<which>` is `helmet`, `chest` or `boots` (the armour, on the Gear panel and an armour stand), `ammo`, `food`, `pet`, `accessory` or `trash`.
- `healthbar-left.png`, `healthbar-middle.png`, `healthbar-right.png`: the health bar's two ends, drawn whole, and its middle, which repeats along it.
- `scroll-top.png`, `scroll-middle.png`, `scroll-bottom.png`: the scroll bar's track (the middle repeats down it), and `scrollbar.png`, the thumb, which runs down the track's channel.
- `x-button.png`: a panel's close button, drawn whole with its X on it.
- `switch-off.png`, `switch-on.png`: a switch, drawn in place of every checkbox.

Each part is drawn only when the pack has all its pieces; what a pack leaves out stays as the game draws it without one, so a pack can be as small as one part. Gray is the pack the game starts in (`DEFAULT_UI_PACK` in `settings.ts`). Each piece is drawn at twice its size, and the game reads its size from the file, so a piece redrawn at another size still fits: a corner's size is how much of the frame is never repeated, and the slot's size sets its rim. The pack's colours are read from its pictures: the panels' inside from the frame's middle piece, the lines from the frame's band, the accent from the scroll thumb. Three things come from the layout every pack is drawn to instead, named in `ui/ui-pack-layout.ts`: how wide a framed box's border is (past the frame's band), how thick the health bar's rim is round the red, and how far the track's caps round off before the thumb can run.

Every 3D model is built in code from simple shapes. A part the game moves (a lid, a flame, a leg) needs a `name`, so baking leaves it movable.

Code: `render3d/models/`, `res/icons/materials/metals/metals.json`, `prepareIcons` and `setIconStyle` in `ui/icons.ts`, `ui/icon-files.ts`, the UI pack in `ui/ui-pack-layout.ts` (how the pieces join) and `ui/ui-pack.ts` (loading them).

## Sounds

Every sound is generated in code until a file replaces it (README.md says how). A new sound is a recipe plus a volume entry, which balances it against the others. Sounds in the world are quieter further off and panned to their side. Footsteps follow the ground underfoot; a new surface needs a name, a case saying where it is, and a footstep recipe.

Code: `RECIPES`, `SOUND_VOLUME` and `HEAR_RADIUS` in `audio/sounds.ts`; `Surface`, `surfaceAt` and `FOOTSTEPS`.

## The camera

The zoom settings are at the top of `camera.ts`.
