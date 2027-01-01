# Adding content

Where things go when adding items, recipes, buildings and creatures.

## The data files

Everything worth tuning lives in `data/`. Each file is checked when the game starts: a wrong entry, a key that isn't an item, or a field in the wrong file stops it with a message naming the problem. The dev server picks changes up on reload; the game server needs a restart.

The files are in folders by subject, each file holding one thing the game does: what food heals is all in `food.json`, what burns is all in `fuel.json`. They name items by key, so one item can be in several.

**`data/items/`**: the items, and what they do.

- **`items.json`**: every item's key, name, picture, what it puts down (`places`), tool kind and `tier`, stack size, `tags` (such as `seed`, `meat`, `organic`), the crop a seed grows, and what a bucket holds.
- **`weapons.json`**: every attack of every weapon and tool, a line each: the `combo` (one line for a tool) and the `charged` one. Each line has all its own numbers: damage, reach, windup, how soon the next can follow, how far it steps you, how long it stuns, how far it knocks back. The comment at the top of `weapons.ts` explains each field.
- **`food.json`**: what eating each food does (healing at once; or, for soups and potions, healing or armour for a while; poison). A potion is tagged `potion` in `items.json`.
- **`armor.json`** and **`armor-sets.json`**: each piece's slot, `insulation` and `defense`; each set's pieces and its bonus.
- **`accessories.json`**: what each accessory does while it is worn: `armor` (on top of the armour worn) and `regen` (health back a second). An accessory left out does nothing.
- **`ammo.json`**: what ammunition does to what it hits besides hurting it: `poison` (health a second, through any armour) for `seconds`. Only items tagged `ammo` go here. A bow's `ammo` in `weapons.json` can be a list of what it shoots.
- **`fuel.json`**: everything that burns in a fire: how hot it can get the fire (`heat`) and how long one lasts (`seconds`). Anything left out does not burn.
- **`lunchbox.json`**: how many slots a lunchbox has.

**`data/recipes/`**: one file for each thing that makes something, with all its recipes.

- **The work stations** (`stump.json`, `oak-workbench.json`, `carpenter.json`, `pottery.json`, `anvil.json`, `alchemy-table.json`, `disassembly-table.json`), and **`player.json`**, what is made by hand: `recipes`, the `speed` they are made at, and which smaller stations it `includes`. A recipe that takes something apart (the disassembly table's) has `products` (what it gives, each into an output slot) in place of `output` and `count`, and takes one of one thing; weapons and armour need none, as the table works out what each gives back from how it is made.
- **The fires**: `fire.json` (the campfire), `oven.json`, `kiln.json` and `bricks.json` (firing a stack of bricks). The oven `includes` what a campfire cooks, and the kiln the bricks.
- **The rest**: `barrel.json`, `rack.json` (the drying rack), `loom.json`, `crucible.json` (melting and alloys) and `altar.json` (the rituals).

**`data/buildings/`**: the buildings.

- **`buildings.json`**: how many hits each plant, rock and building takes. Every hittable kind must be listed, and nothing else.
- **`machines.json`**: the settings of what has no recipes: the heater, the boiler, the well, and how long metal takes to harden in a mold.

**`data/creatures/`**: everything alive.

- **`mobs/<kind>.json`**: one file per creature (not pets or bugs). An animal's file has `life`; a monster's has `attack`. The comment at the top of `mobs.ts` explains the fields, those for how it fights too: its attack's `windup`, `lunge` and `cooldown`, how much it bunches up (`flock`), and how long after being hit it can start again (`recoil`).
- **`pets.json`**: each pet's speed, size, fighting style and how it keeps to its owner.
- **`bees.json`** and **`bugs.json`**: the bees' colonies; the bugs, and what turns them up.

**`data/world/`**: the land, and what is found in it.

- **`world-gen.json`** and **`camps.json`**: how much grows where, the rivers, the camps, the pyramid and the dungeon entrance; and what keeps each kind of camp.
- **`crops.json`** and **`plants.json`**: what grows in farmland and how long it takes, how long wild plants take, and the farmland bonuses.
- **`drops.json`**: what plants, rocks and camps drop. A drop can name a `biome`, so it only comes from what stood in that biome (pulled grass on the meadow gives flax seeds this way).
- **`fishing.json`**: the rods and the fish.
- **`sailing.json`**: the wind, and how a sailboat sails, steers and is rowed.

**`data/quests/`**: one file for each boss's area (see A quest below).

Saves store items by key, so the order of `items.json` is free to change. Changing `world-gen.json` or a camp's rocks changes the untouched ground of old worlds.

## Tuning numbers: the balance tool

`npm run balance` opens a page of its own (apart from the game, and never part of its build) for trying combat numbers before putting them in the files. It reads `weapons.json`, `ammo.json`, `armor.json`, `armor-sets.json`, `accessories.json`, `food.json`, `items.json` and every file in `creatures/mobs/` as they are on disk, and picks up a file edited by hand (or added) when it changes. A file that is not JSON, saved halfway through a change, is named on the page with where it goes wrong.

- **The grid** has a row for every weapon's combo and its charged attack (and each kind of ammo it shoots) and a column for every animal and monster, with its picture drawn from its model in the game. Each cell says how many hits kill that creature, and what each of the attack's hits does after its armour.
- **The duel** opens on a click on a cell. Your card is on the left: your weapons (as many as you like), armour, accessories and what is working on you (any effect a food or potion gives, and truesight), each picked by clicking it. The creature's card is on the right. Between them, your attacks on it above and its attacks on you below, each with its damage before and after the set bonus and the armour, and how many hits it takes. Armour can be swapped to a whole set (or to none) in one click, and the bonus of the set worn whole shows under your effects; it counts here and in the grid.
- **Every number** shown there can be edited where it is, and everything updates as you type. Edits are kept in the browser until reset; Escape puts one back as the file has it. A number a file leaves out (a set's heal on hit, an accessory's regen, a weapon's charge time) shows greyed as what the game takes without it, and typing one adds it to the file, at the end of the object it goes in.
- **Export** lists each file with edits, to copy or download. Only the edited numbers differ from the file, so its layout is kept.

It works the numbers out by the game's own rules (damage less armour, never below 1; poison through armour, landing twice a second; one effect of each kind at a time; a charged attack charged through the cooldown of the one before, so it comes as often as the game lets it), which `tests/balance-rules.test.ts` checks against the game. Walking, aiming, dodging and knockback are left out: hits come one after another at the attack's pace, a combo round and round. One rule is the code's rather than the data's: the frost lich's blizzard goes through armour, which the tool knows by name.

Code: `app/balance/src/` (`rules.ts` the rules, `json-numbers.ts` the edits that keep a file's layout, `edits.ts`, the views), `bench/browser/balance.mjs`.

## An item, a recipe or a crop

- **An item:** add it anywhere in `items.json`. Its key is how recipes, saves and the code refer to it. An item with `places` is put down as that building with a left click. Until it has a picture, a stand-in is drawn.
- **A recipe:** add it to the file in `data/recipes/` of what makes it. Something new that makes things gets a file of its own there, and its line in `recipe-files.ts` (a test catches a missing line).
- **A crop:** add it to `crops.json`, give its seed a `crop`, and give it a model for each growth stage (`render3d/models/plants.ts`).

## A quest

Add it to the `quests` in its area's file in `data/quests/`, under a key no other quest has, in any area (the quests a player has done are kept by key):

- `name`, and `icon`: the item whose picture it has in the tree;
- `at`: its place in the tree, `[across, down]`, in steps from one quest to the next (halves work);
- `after`: the keys of the quests in its area that lead to it, each drawn as a line (leave it out for one to start with);
- `collect` or `make` (or both): what it asks for, each item's key (or a tag, such as `#cooked meat`, for any item with it) and how many. The two are counted the same way, as what the player has on them, and differ only in the word shown. Each is ticked off on its own once the player has that many, so ask for no more than they will hold at one time: things that are used up as they are made may never add up.

An area has a `name`, an `icon`, its `quests`, and `last`: the key of its last quest. The areas are listed in `quests.ts` in the order they open, each once the `last` quest of the one before it is done.

Code: `app/shared/src/player/quests.ts`.

## An animal or a monster

Add its file to `data/creatures/mobs` and its line to `mob-files.ts` (a test catches a missing line). Then give it a model, with one line in the creature looks table, and a hurt sound in `CREATURE_SOUNDS`; tests check every creature has both.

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

As needed besides: its hits in `buildings.json`, the item that places it, and a panel. A new work station also needs a station kind with a slot layout, and its recipes file.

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
- **Any other change** to what a save holds raises `SAVE_VERSION` and gets an upgrade, its own file in the room's `save/upgrades/`, which brings an older world up to date as it is read. Apart from the upgrades there is no compatibility code.

Changing only how a building is sent to pages never touches saves.

Code: `entityFromSave` in the room's `save.ts`, `KEYED_LISTS` in `data-keys.ts`.

## Pictures and models

Item pictures are PNGs under `res/`, at each item's `icon` path. If there's no file, a stand-in is drawn. Metal parts share one base picture per shape, drawn in a fixed palette that the page repaints in each metal's colours. So a new shape is one picture for every metal, and a new metal is one palette.

A liquid's picture is under `res/icons/liquids/`, named in `ui/liquids.ts` (a test fails for a picture there that no liquid uses); a liquid with none is drawn as a drop in its colour. A fire's flame in its panel is `res/icons/general/fire.png`.

Each picture can have a high resolution one too, at the same path under `res/high-res-icons/` instead of `res/icons/`, shown when a player picks that icon style (see Graphics settings in playing.md). Where there is none, the pixel picture is shown. Any picture wider than pixel art is drawn smooth. A metal's base picture is repainted by swapping its palette's exact colours, so a smooth high resolution one would not repaint cleanly.

A UI pack (see Graphics settings in playing.md) is a folder under `res/ui/`, listed in the game by the folder's name. Its pieces are known by their file names, wherever they are in the folder:

- `panel-top-left.png` to `panel-bottom-right.png`: the frame, as nine pieces (`top`, `middle` and `bottom` rows of `left`, `middle` and `right`). The corners are drawn whole, the edges repeat along each side, and the middle repeats inside. The left edge's band is also the bar between the quests' areas and their tree.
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

Every sound but the attacks' is played from files in `res/sounds/`, sorted into folders (footsteps, containers, creatures and so on). The folder is only for people: a file is found by its name wherever it is. `step/grass` is `step-grass.ogg`, or `step-grass-1.ogg`, `step-grass-2.ogg` and so on, one picked at random each time.

The attacks' sounds (swings, shots, slams) are made in code as they are played, unless there is a file for one.

The files that come with the game are made by `npm run sounds`, from a recipe each. A recipe copies how the real sound comes about: a knock is a push on something that rings at its own notes, a creak is one thin note through a board, water is a rush of noise, a cry is a throat and a mouth.

Keep a sound to one or two things, short, and quieter the more often it is heard: opening a panel should hardly be noticed. A creak that slips slowly (under about 200 times a second) croaks like a frog.

- `npm run sounds` makes only what has no file yet, so it never writes over a sound of your own.
- `npm run sounds -- door` makes every sound with "door" in its name again, over its files. `-- all` does them all.

**To replace a sound**, delete its files and put your own in their place, under the same name.

**To add one**, give it a line in `SOUND_VOLUME` (its name, and how loud it is against the others), and either a recipe or files of its own. A test checks that every sound has one, and that no file is left over.

What something sounds like follows what it is:

- **Opened and shut:** a table gives each building with a panel its sound. A new one needs a line there; a test checks.
- **Hit and set down:** by what the building is made of, in its look.
- **Creatures:** each has a cry for when it is hurt.
- **Underfoot:** the floor put down there, else the ground. A new surface needs a name, a case saying where it is, and its footsteps.

**What goes on and on** (fires, boilers and looms at work, the sea, the wind) is a loop with no seam, played by how near the player is, under its own Ambience volume.

Sounds in the world are quieter further off and panned to their side.

Code: `SOUND_VOLUME` and `surfaceAt` in `audio/sounds.ts`, `audio/sound-player.ts`, `audio/live-sounds.ts` (the attacks), `game/ambience.ts` (the loops), `audio/creature-sounds.ts`, `audio/item-sounds.ts` (buckets, eating), `BUILDING_PANELS` in `game/panel-sounds.ts`, `game/combat/attack-feedback.ts` (hits, setting down), `tools/sounds/` (the recipes).

## The camera

The zoom settings are at the top of `camera.ts`, with how far the view draws back aboard a sailboat (`ABOARD_ZOOM`).
