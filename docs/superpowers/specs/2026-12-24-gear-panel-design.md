# Gear panel

## Intent

The inventory panel holds the hotbar, the main grid and, over them, the armour, ammunition, potion, pet and trash
slots. Those special slots move to a panel of their own, **Gear**, with a 3D picture of the player's character (as
dressed, holding what is held) and their pet, each of which can be turned round by clicking and dragging on it. A row
of four accessory slots goes in now for layout only: accessories come later.

## What the user decided

- A separate panel titled "Gear", on the side of the inventory.
- The armour slots (head, body, feet) in a column; beside them the picture of the character, and of the pet.
- The pet stands slightly in front of the character, to the side. Both face the viewer at first.
- Clicking and dragging on the pet turns the pet; clicking and dragging on the character turns the character.
- A row of 4 accessory slots, below the armour and the picture, above the row of ammunition, potion, pet and trash.
  Not implemented yet; shown for the layout.
- The ammunition, potion, pet and trash slots in a row along the bottom.
- (Done separately: a chest's Store all and Take all on the left, Sort and Top up on the right.)

```
┌ GEAR ─────────────────────────┐
│ [head]  ┌──────────────────┐  │
│ [body]  │    character     │  │
│ [feet]  │         pet      │  │
│         └──────────────────┘  │
│ [acc] [acc] [acc] [acc]       │
│ [ammo] [potion] [pet]  [trash]│
└───────────────────────────────┘
```

## Approaches

1. **A small WebGL renderer of its own in the panel (chosen).** A second `THREE.WebGLRenderer` on a canvas in the
   Gear panel, with its own scene, camera and lights, using the game's own models (`caveman`, `wear`, the held item,
   `pet`). Drawn only when something changes or while a model is being turned. Costs a second WebGL context while the
   game runs; touches nothing in the world's renderer.
2. The world's renderer drawing the preview into a render target, copied into a 2D canvas each time. One context, but
   ties the panel to the frame loop and the world renderer's state.
3. Flat pictures (icons) of the character and pet. Cannot be turned: does not do what was asked.

## My calls (the builder's)

- **Where:** the Gear panel is the leftmost panel (after the item spawner, when that is on): with a chest open it is
  left of the chest, which stays beside the inventory for dragging between them; with a station open, left of the
  station-over-inventory column. It shows whenever the inventory does, so the trash and armour stay reachable.
- **The inventory panel** keeps its title and close button, the main grid and the hotbar.
- **Bottom row order:** ammunition, potion, pet, a gap, trash (as now).
- **The picture:** the character in the armour worn, holding the item in the selected hotbar slot, arms as they rest
  in the world, standing still. The pet is the one in the pet slot, at its size; with none there, only the character.
  The pet stands to the character's left as seen (the viewer's right), a little nearer the viewer.
- **Turning:** a left-button drag sideways turns whichever model the pointer went down on (the pet if it is under the
  pointer, else the character). Each keeps its angle for as long as the game runs.
- **Light:** fixed, as at midday; the world's firelight and night tint are not applied to the picture.
- **Accessory slots:** four empty slot boxes, nothing can be put in or dropped on them, each with the tip
  "Accessory (coming later)". They are not inventory slots: nothing in saves or on the server changes.
- **One renderer per game:** made the first time the inventory opens and kept (its canvas moved into each new Gear
  panel), released when the game ends.

## Checks

A browser check (`npm run browser:gear`) in a scenario where the player wears armour, holds an item and has a pet: the
inventory opens with the Gear panel leftmost, holding the three armour slots in a column, the picture, four accessory
slots and the bottom row; dragging on the character changes the picture and dragging on the pet changes it too;
screenshots are kept and looked at. The same scenario opens a chest to screenshot its buttons.
