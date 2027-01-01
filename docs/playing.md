# Playing

What a player does and sees, apart from crafting, building and fighting.

## Controls

Every key can be rebound in **Esc → Settings → Controls**.

| Key                | Action                                                                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| W A S D, arrows    | Walk                                                                                                                                                                                                         |
| Left click (hold)  | Attack towards the mouse with what the picked slot holds; put down what you hold (drag for a row); eat held food; harvest crops by sweeping over them; fill or pour out a held bucket, or milk a cow into it |
| Right click        | Use: open a chest or station, sit in a chair, sleep, lead an animal. It never attacks.                                                                                                                       |
| Ctrl + right click | Pick a target dummy back up; otherwise the same as right click                                                                                                                                               |
| Q                  | Put away what you hold (bare hands); again to go back                                                                                                                                                        |
| R                  | Turn what you're about to put down a quarter turn                                                                                                                                                            |
| F                  | Eat from the food slot                                                                                                                                                                                       |
| 1–9, mouse wheel   | Pick a hotbar slot (1–9 over the inventory swaps that stack into the hotbar)                                                                                                                                 |
| E                  | Inventory                                                                                                                                                                                                    |
| Tab (hold)         | Who is playing                                                                                                                                                                                               |
| M                  | Map of what you've explored (drag to look around, scroll to zoom)                                                                                                                                            |
| L                  | Quests: what to do next (drag to look around, click one for what it takes)                                                                                                                                   |
| Alt + mouse wheel  | Zoom                                                                                                                                                                                                         |
| Esc                | Close panels, or open the menu (settings, respawn, invite link, leave)                                                                                                                                       |
| F3                 | Debug view: numbers, hitboxes, and details of what's under the mouse                                                                                                                                         |

## Inventory and gear

The inventory is 27 slots, with the 9-slot hotbar under them. The **Gear** panel sits at the left whenever the inventory is open. It holds:

- the three armour slots (head, body, feet) in a row;
- a row of four **accessory** slots, each taking an accessory, which works only while it is worn there (see Accessories below);
- along the bottom, the **ammo** slot (arrows, bolts and sling stones, used first; clicking another kind in your inventory swaps it in), the **food** slot (eaten from with F; any food but a potion), the **pet** slot (the pet in it is out, at your side) and the **trash**.

The trash holds one stack. Put a different item in and the old stack is gone for good; put in more of the same than fits and the oldest goes.

Only one thing is open at a time: the inventory, a building (with the inventory beside it), a waystone, the map or the quests. Opening another takes its place, and the world is shaded behind it.

Opening a building or a container puts it to the right of the inventory. A machine's panel goes above the inventory instead, with its recipes on the right.

**Moving items:**

- **Dragging:** drag a stack onto a slot to merge or swap it, with the right button to move half, or with the middle button to drop one on each slot passed. Drag it out over the world to drop it on the ground.
- **Clicking with a building open:** click moves a stack across, right click moves half, middle click moves one, and Shift-click moves every stack of that kind. Items go in from the stack clicked first, then from your ordinary slots, never from the special slots. Taking out, the slot clicked comes out first.
- **Inventory alone:** clicking armour puts it on (or takes it off); clicking ammunition, food, a pet or an accessory puts it in its slot if that slot is empty or holds the same with room; anything else moves between the hotbar and the inventory.

Items on the ground are picked up by walking within a tile of them. Left lying, they disappear after a while. Hovering over an item shows a tooltip with what it's good for: damage, healing, armour, insulation, and the set a piece belongs to.

Code: `gearPanel` in `ui/inventory-view.ts`, `transferItems` in `sim/entity.ts`, `takeFromBuilding`.

## Quests

The quests (L) show what to do next, on a card like the map's. They come in areas, each named after its boss and listed down the left of the card. Clicking an area shows its tree. Killing an area's boss and taking its core is its last quest, and opens the next area; until then the next one is faint and can't be picked.

Each quest is a slot with an item's picture, with lines from the quests that lead to it. Clicking one opens a panel beside the tree: what it asks for, and how much of that you have. The tree opens at the quest done last, with what it leads to under it. A quest done shows for a few seconds at the top right.

The lich's area:

- **The main line** leads from the first sticks to the frost lich: tools, a stump, a raft to the mountains, stone for the oak workbench, a spear, leather armour and a wolf helmet against the cold, and the ice crypt. Leather makes a bow too, off to the side.
- **The barrel** branches off beside it: salt, a bowl for rejuvenation soup, and compost. Compost starts a farm, which leads by wheat and bread to a breakfast sandwich.
- **The skeletons** start a line of their own: the frostgrass at their camps, grown on a farm in the snow, makes frostgrass soup (in a bowl, as the rejuvenation soup is).

The golem's area:

- **The altar** comes first: infused bones and blood for the bone armour, then the truesight flesh, which opens the meadow and the desert.
- **Bronze** is next: clay for bricks and a kiln, a crucible to melt copper and tin in, and an anvil.
- **The anvil** leads to everything the golem takes: a bronze weapon, a pickaxe for the pyramid's walls, and the bronze armour, which also needs sheets from the loom and tempered scarab shells.
- **Palm planks**, cut from palms with the bronze axe, go into the loom and the alchemy table.
- **The potions** (rejuvenation and defense) are off to the side, and the golem's quest doesn't wait for them.

How quests are done:

- **Done:** each thing a quest asks for is ticked off once you have that many on you, and stays so after you use it or put it away (the trash doesn't count). The quest is done once all of them are, and gets a tick.
- **Order:** the lines only show the way. A quest whose earlier ones aren't done is faint, but can still be done, and so can those of an area that isn't open yet.
- **Kept** in this browser, for each world and player name, like the map.

The areas and their trees are written in `data/quests/` (see [adding-content.md](adding-content.md)).

Code: `app/shared/src/player/quests.ts`, `game/player/quest-log.ts` (what is done), `ui/quest-view.ts`.

## Health, food and potions

A player has a set amount of health. Eating a truesight flesh raises it for good, and so does wearing a set that gives more.

The health bar over the hotbar grows as the player's most health does, and is marked off in equal steps, its marks a lighter shade of the bar. Once it reaches its full length, health past that shows as yellow over the red, from its left end. The bar shows no number. It is greyed out with the hotbar and the world while anything is open.

- **Food** heals at once, each kind by its own amount, and goes in the **food slot** (F eats from it) or is eaten held, with the attack button. All such food shares one cooldown, however it's eaten; while it runs, what was eaten last greys out over the food slot and fills back in clockwise. Food that only heals isn't eaten at full health. Raw meat and raw eggs can't be eaten. Mummy bandages work as food.
- **Soups** work for a while instead, both as long: rejuvenation soup heals a little every second, and frostgrass soup gives extra armour. Like potions, they're eaten whenever, with no cooldown, and don't start the food cooldown.
- **Potions** (the rejuvenation potion, which heals a little every second, and the defense potion, which gives armour) are drunk held, with the attack button, whenever: no cooldown, and never from the food slot.
- **Buffs:** what works for a while, one of each kind at a time (another takes its place, from the start). A poisonous mushroom poisons you. Whatever is working on you shows in the **buff bar**, greying out as it wears off.
- **A lunchbox** eats everything in it at once, left to right, except what can't be eaten yet (a second food under the cooldown), which stays in it.

Being knocked out ends every effect.

Code: `data/items/food.json`, the room's `food.ts` and `effects.ts`, `isPotion` and `fitsFoodSlot` in `inventory.ts`, `ui/buff-bar-view.ts`, `ui/health-bars.ts` (how much health the bar holds at its full length and each mark marks off) and `ui/hotbar-view.ts`.

## Armour

Armour goes in the three slots on the Gear panel. Each piece has a **defense** and an **insulation**:

- **Defense:** every hit on you does the total defense of what you wear less, but always at least 1. The cold and the lich's blizzard go straight through armour.
- **Insulation** keeps out the cold (see [world.md](world.md)).
- **Sets:** wearing every piece of a set gives a bonus on top: leather adds damage to every attack, bone adds health, and bronze adds armour.

Code: `data/items/armor.json`, `data/items/armor-sets.json`, `damageAfterArmor`.

## Accessories

Accessories go in the four accessory slots on the Gear panel, and work only while they are there. Each kind worn adds its own, once (a second of the same kind adds nothing):

- **Gnarled band:** armour, on top of what you wear. A felled tree drops one now and then.
- **Biomass:** heals you a little all the time, until your health is full. It is made at the altar.
- **Ice crystal:** does nothing yet. Breaking down the permafrost gives one.

Code: `data/items/accessories.json`, `wornAccessories` in `inventory.ts`, `stepBodies` in the room's `room-players.ts`.

## Sleeping and respawning

A **sleeping bag**, **straw mat** or **bed** is slept in with a right click. You wake on it whenever you are knocked out, until it's taken away. Sleeping at night brings the morning for everyone. Knocked out, a player wakes there (or at the spawn) with full health. **Respawn** (Esc) is for when you're stuck: it takes you to your bed or the spawn, keeping your health and things.

## Boats

There are two: the **raft** and the **sailboat**. A boat is put down on water (R turns it first), then pulled to the shore on your rope, so you can step aboard. It isn't a building: the server moves it. The map shows every boat there is, wherever it was left.

- **Aboard**, you walk about its deck as on land and move and turn with it. You can't walk off into the water. Where its edge meets land, a pier or another boat, you step across.
- **The oar's** stroke pushes the boat the way you click. From the middle it only moves the boat; from near an edge it turns it too. A sailboat is slow to row: enough to get it going, or its bow round.
- **On the shore**, a boat runs a little way up onto the sand and stays there, so it doesn't drift off once you step ashore. A stroke or two of the oar pushes it off again. Nothing solid can be built where one lies.
- **Deep ocean** (off the shelf) makes every stroke on a raft far weaker. A sailboat doesn't mind it.
- **Ropes and fences:** a rope tows a boat, and a fence can tie one up.

Log off aboard a boat and you come back aboard it.

Code: `app/room/src/players/boats.ts`, `app/shared/src/player/boats.ts` (each boat's size, and every number for how a raft moves, are at its top).

## Sailing

A sailboat is worked by hand. Aboard it, hold the right button on a part and drag it; the mouse shows a hand over what can be taken hold of. Each part stays where it is left, anyone aboard can work any of them, and nobody is tied to one: you walk about and do everything else as you sail.

- **The tiller**, at the stern, turns the rudder, the opposite way to the tiller as on a real boat. The rudder only bites with water going past it.
- **The halyard**, on the mast, pulls the sail up (drag up) or lets it down, to any height.
- **The boom** is let out and hauled in. The wind blows it out to its own side, as far as it has been let.

**Trimming the sail.** Nothing trims itself. Let out too far, the sail flaps and pulls nothing. Hauled in too far, it goes flat, and drags the boat over sideways instead of ahead. It pulls best just in from where it starts to flap, and is then at its fullest. Every change of course or wind wants the boom moved: hauled in close to the wind, right out running before it.

- **The wind** is the same all over the sea, and slowly changes direction and strength. The pennant on the mast streams with the wind the boat feels, which comes more from ahead the faster it goes. Out on the deep ocean, gusts blow by and the crests run before the wind, more of them the harder it blows. Nearer an island the crests turn and roll in to it instead, whatever the wind, cross the shallows and break on its shore as the surf: so they show which way land is.
- **Leaning:** the wind leans the boat over, which spills wind from the sail and turns the bow up into the wind, so the tiller has to hold it off. Close to a hard wind, a little less sail goes faster.
- **Courses:** a well trimmed boat is fastest with the wind on its side, faster than a raft can be rowed, and slower running straight before it. Too close to straight into the wind, no trim helps.
- **Getting upwind** means going back and forth across the wind, turning through it each time (**tacking**). The boat needs speed for that: turned too slowly it stops with its bow to the wind. Then use the oar to push the bow round.
- **The view** draws back aboard a sailboat, to see further ahead, and the map is explored that much further out. The zoom still works.
- **With nobody aboard**, the sail comes down and the boat drifts to a stop.

A boat under way leaves a wake and throws up spray. There is a place for a cannon on each side of the sailboat, with nothing to put there yet.

Everything is worked out from the wind the boat feels: the real wind less its own speed through it. The server moves the boat, and nothing about the wind is sent, since the page works out the same wind from the world's seed and the tick.

Code: `data/world/sailing.json`, `app/shared/src/player/sailing.ts` (the sail, keel and rudder, and `setSail`), `app/shared/src/world/wind.ts`, `Boats.step` in the room's `boats.ts`, `game/player/rigging.ts` (dragging the parts), `game/player/boat-views.ts`, `render3d/wakes.ts`, `render3d/sea.ts` and `render3d/waves.ts` (the wake, the crests on the open sea, and the waves rolling in to land), `render3d/models/boats.ts` (`CANNON_MOUNTS` is in the shared `boats.ts`).

## Bodies

Every player, animal and monster takes up a round space, and none can stand on another. Anyone overlapping after a tick is pushed apart, the lighter one more (a boss never budges). Solid buildings block with their own shape, in one of a few standard footprints, and a player walking into the very corner of something slips round it.

Code: `app/room/src/creatures/bodies.ts`, `FOOTPRINT` in `buildings.ts`, `slipAround`.

## Graphics settings

**Esc → Settings → Graphics** sets how the game is drawn, for this browser only, and each change shows at once:

- **Icon style:** the pixel art, or the high resolution pictures. A high resolution picture is taken from the same path under `res/high-res-icons/`, and the pixel one is used where there is none. Any picture bigger than pixel art is drawn smooth, and pixel art keeps its hard edges, in the menus and in the world alike.
- **UI pack:** one of the packs under `res/ui/`, each listed by its folder's name (Gray, the one the game starts in, and Material). A pack draws the panels' frames, the slots (a slot under the mouse, the recipe picked in a crafting book and the hotbar slot held, in its hovered square), the health bars, the scroll bars, the close buttons and switches (in place of every checkbox) with its own pieces (see Pictures and models in adding-content.md), at twice their size, so they stay crisp at every interface size; what a pack has no pieces for stays as the game draws it without one. Its colours are taken from its pictures, and every line inside its panels is a pixel of the art wide (the line over the inventory's hotbar row dotted a pixel at a time). Boxes too small for the frame (tooltips, messages, the top bar) get an outline instead. Firefox keeps its own scroll bars, in the pack's colours.
- **Shadow quality:** high, low (their corners a little rounder, and cheaper for the computer), or off.
- **Render resolution:** how many pixels the 3D view draws, as a share of the screen's own. Lower is faster and blurrier.
- **Frame rate limit:** at most 30 or 60 frames a second, or as many as the screen shows.
- **Interface size:** how big the hotbar, panels and menus over the game are, and the main menu. Only the sizes at which every pixel of the pixel art icons is a whole number of the screen's pixels are offered, so the icons stay crisp. Which those are depends on the screen's own scaling (Windows' display scaling, or a sharp laptop's): on a plain screen, every half from 50% to 200% (the icons are drawn at twice their size, and four times in the hotbar). The size chosen is kept, and drawn at the nearest one the screen offers, worked out again when the window moves to another screen.
- **Weather effects:** all of the snow (its white haze over the view, and the flakes falling), less of it, or none. The frost creeping in as you get cold always shows: it is a warning.
- **FPS counter:** the frames drawn each second, in the top right corner.
- **Fullscreen:** the page fullscreen or not. It is not kept, as a browser only goes fullscreen on a click, and the browser's own fullscreen (F11) is not the page's.

All but fullscreen are kept in the browser with the controls and volumes.

The 3D view's edges are never smoothed (there is no antialiasing): hard edges suit the pixel art.

Code: `Graphics` in `app/client/src/settings.ts`, the Graphics tab in `ui/settings-view.ts`, `setGraphics` in `render3d/three-view.ts` and `render3d/view-quality.ts`, `setIconStyle` in `ui/icons.ts` and `ui/icon-files.ts`, `applyGraphics` in `game.ts`, `applyInterfaceLook` and `setUiPack` in `ui/ui-pack.ts` (the game and the main menu), `ui/ui-pack-layout.ts`, and the end of `style.css` for the Pixel art pack's look.

## Settings for the host

The host (whoever made the world) has extra switches under **Esc → Settings → Game**: PvP (on to start with), day and night, item spawning (for testing: the cheat panel beside the inventory, with every item to take, and a teleport to in front of either dungeon's way in or into it just short of its boss's hall), flying (through anything, for testing), and the time of day and clock speed. With **PvP** on, every attack hurts other players, judged where the attacker saw them, and a knocked-out player wakes at their bed (or the spawn), as from any knockout.
