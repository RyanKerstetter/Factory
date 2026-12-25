# Playing

What a player does and sees, apart from crafting, building and fighting.

## Controls

Every key can be rebound in **Esc → Settings → Controls**.

| Key                | Action                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| W A S D, arrows    | Walk                                                                                                                          |
| Left click (hold)  | Attack towards the mouse with what the picked slot holds; eat held food; harvest crops by sweeping over them                  |
| Right click        | Use: open a chest or station, put down what you hold, sleep, lead or milk an animal, fill or pour a bucket. It never attacks. |
| Ctrl + right click | Pick a target dummy back up; otherwise the same as right click                                                                |
| Q                  | Put away what you hold (bare hands); again to go back                                                                         |
| R                  | Turn what you're about to put down a quarter turn                                                                             |
| F                  | Drink from the potion slot                                                                                                    |
| 1–9, mouse wheel   | Pick a hotbar slot (1–9 over the inventory swaps that stack into the hotbar)                                                  |
| E                  | Inventory                                                                                                                     |
| Tab (hold)         | Who is playing                                                                                                                |
| M                  | Map of what you've explored (drag to look around, scroll to zoom)                                                             |
| Alt + mouse wheel  | Zoom                                                                                                                          |
| Esc                | Close panels, or open the menu (settings, respawn, invite link, leave)                                                        |
| F3                 | Debug view: numbers, hitboxes, and details of what's under the mouse                                                          |

## Inventory and gear

The inventory is 27 slots, with the 9-slot hotbar under them. The **Gear** panel sits at the left whenever the inventory is open. It holds:

- the three armour slots (head, body, feet) in a column, beside a 3D picture of your character and your pet, which can each be turned by dragging;
- a row of four accessory slots (empty boxes for now: accessories aren't in the game yet);
- along the bottom, the **ammo** slot (arrows and sling stones, used first), the **potion** slot (drunk with F), the **pet** slot (the pet in it is out, at your side) and the **trash**.

The trash holds one stack. Put a different item in and the old stack is gone for good; put in more of the same than fits and the oldest goes.

Opening anything puts it to the right of the inventory. A machine's panel goes above the inventory instead, with its recipes on the right.

**Moving items:**

- **Dragging:** drag a stack onto a slot to merge or swap it, with the right button to move half, or with the middle button to drop one on each slot passed. Drag it out over the world to drop it on the ground.
- **Clicking with a building open:** click moves a stack across, right click moves half, middle click moves one, and Shift-click moves every stack of that kind. Items go in from the stack clicked first, then from your ordinary slots, never from the special slots. Taking out, the slot clicked comes out first.
- **Inventory alone:** clicking moves a stack between the hotbar and the inventory.

Items on the ground are picked up by walking within a tile of them. Left lying, they disappear after a while. Hovering over an item shows a tooltip with what it's good for: damage, healing, armour, insulation, and the set a piece belongs to.

Code: `gearPanel` and `transferItems` in `ui/inventory-view.ts`, `render3d/gear-preview.ts`, `takeFromBuilding`.

## Health, food and potions

A player has a set amount of health. Eating a truesight flesh raises it for good, and so does wearing a set that gives more.

- **Food** is eaten by holding it and pressing attack. Most food heals over time, one at a time: eating another replaces the one working, from the start. Raw meat and raw eggs can't be eaten.
- **Potions** heal at once and go in the potion slot. All potions share one cooldown; while it runs, the last potion taken greys out over the slot and fills back in clockwise. Mushrooms, health potions and mummy bandages are potions.
- **Buffs:** frostgrass soup and the defense potion give extra armour for a while (one of them at a time). A poisonous mushroom poisons you. Whatever is working on you shows in the **buff bar**, greying out as it wears off.

Being knocked out ends every effect.

Code: `data/food.json`, the room's `food.ts` and `effects.ts`, `ui/buff-bar-view.ts`.

## Armour

Armour goes in the three slots on the Gear panel. Each piece has a **defense** and an **insulation**:

- **Defense:** every hit on you does the total defense of what you wear less, but always at least 1. The cold and the lich's blizzard go straight through armour.
- **Insulation** keeps out the cold (see [world.md](world.md)).
- **Sets:** wearing every piece of a set gives a bonus on top: leather adds damage to every attack, bone adds health, and bronze adds armour.

Code: `data/armor.json`, `data/armor-sets.json`, `damageAfterArmor`.

## Sleeping and respawning

A **sleeping bag**, **straw mat** or **bed** is slept in with a right click. You wake on it whenever you are knocked out, until it's taken away. Sleeping at night brings the morning for everyone. Knocked out, a player wakes there (or at the spawn) with full health. **Respawn** (Esc) is for when you're stuck: it takes you to your bed or the spawn, keeping your health and things.

## Rafts

A **raft** is put down on water, then pulled to the shore on your rope, so you can step aboard. It isn't a building: the server moves it.

- **Aboard**, you walk about its deck as on land and move and turn with it. You can't walk off into the water. Where its edge meets land, or another raft, you step across.
- **The oar's** stroke pushes the raft the way you click. From the middle it only moves the raft; from near an edge it turns it too.
- **Deep ocean** (off the shelf) makes every stroke far weaker.
- **Ropes and fences:** a rope tows a raft, and a fence can tie one up.

Log off aboard a raft and you come back aboard it.

Code: `app/room/src/players/rafts.ts`, `app/shared/src/player/rafts.ts` (every number for how rafts move is at its top).

## Bodies

Every player, animal and monster takes up a round space, and none can stand on another. Anyone overlapping after a tick is pushed apart, the lighter one more (a boss never budges). Solid buildings block with their own shape, in one of a few standard footprints, and a player walking into the very corner of something slips round it.

Code: `app/room/src/creatures/bodies.ts`, `FOOTPRINT` in `buildings.ts`, `slipAround`.

## Settings for the host

The host (whoever made the world) has extra switches under **Esc → Settings → Game**: PvP (on to start with), day and night, item spawning (a panel of every item, for testing), flying (through anything, for testing), and the time of day and clock speed. With **PvP** on, every attack hurts other players, judged where the attacker saw them, and a knocked-out player wakes at their bed (or the spawn), as from any knockout.
