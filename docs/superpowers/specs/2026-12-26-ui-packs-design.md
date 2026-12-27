# UI packs — design

## Intent

Ryan drew a pixel art UI pack (`res/ui/ui-pack.png`) and cut pieces out of it under `res/ui/material/`: a nine-piece
panel frame, a slot square, a three-piece health bar, and a scroll bar's track (three pieces) and thumb. He wants to
choose in the game between today's look and this pack, with the pack's art drawn at whole-pixel sizes like the icons.
The aim is for the interface to look like the pixel art around it. Only the pieces he has cut out are used; the
buttons, toggles and sliders on the sheet come later.

## Goals

- A **UI pack** setting in the Graphics tab, beside Icon style: **Default** (today's look, and the default) or **Pixel
  art**. Kept in this browser like the other graphics settings; takes effect at once; Reset to defaults puts Default
  back.
- With Pixel art on:
  - **Every panel** has the stone frame: the inventory, the gear panel, chests, stations and machines, the recipe books,
    the waystone panel, item spawning, the Escape menu and the settings, the map, the player list (Tab), the hotbar's
    panel, the "connecting" box and the main menu's card. The frame takes the place of their orange top bar and
    outline.
  - **Every slot** (inventory and building slots, hotbar slots, recipe tiles) is drawn with the slot square. A slot is
    44px (the square at exactly twice its size, a 32px icon filling its inside); a hotbar slot stays 76px (the rim at
    twice its size round the 64px icon). The picked slot is outlined in the sheet's blue.
  - **The health bar** over the hotbar is drawn in the health bar frame, its fill red as now. The boss's health bar
    has the same frame, keeping its blue fill and notches.
  - **Every scrolling list** (recipe books, item spawning, the controls list, the world lists, the waystone list)
    scrolls with the pack's track and thumb.
  - **Boxes too small for the frame** (tooltips, toasts, the pickup and join lines, the top bar, the FPS counter, the
    debug view, buff icons, the hotbar caption) take the pack's plum with a stone grey outline: the same shape,
    without the corners.
  - **Colours** inside the panels (lines, fields, the highlight colour) switch to the sheet's stone grey, plum and blue,
    so the buttons, tabs and fields not yet replaced sit with the frame. They keep their shapes.
- **The main menu is drawn at the chosen interface size** (as the game is), in both packs, so the pack's pixels are
  whole there too. At 100% on a screen without scaling nothing changes.

## Non-goals

- The sheet's buttons, toggles, sliders, close buttons and icons (not cut out yet).
- Any change to the Default pack's look, beyond the main menu following the interface size.
- Exact copies of the sheet's layouts: the same general shapes, at the game's own layout.

## Constraints

- The pack's art is drawn at 2 CSS pixels to an art pixel (the inventory icons' size), so every interface size the
  Graphics tab offers keeps it on whole screen pixels (see `interfaceSteps`). Pieces repeat along edges rather than
  stretch, so their texture keeps its pixels; only flat runs (a slot's inside, a scroll thumb's middle, the health
  bar's ends top to bottom) are stretched.
- Ryan's files are used as they are: changing one under `res/ui/material/` changes the game, and no new image files
  are made.
- Chrome is the target. Firefox draws its own plain scroll bars in the pack's colours.

## Approaches

1. **A theme in the stylesheet, the pieces joined in the browser (chosen).** At start the page draws each set of
   pieces (the frame's nine, the health bar's three, the track's three, the thumb padded to the track's width) onto
   one small picture and hands it to the stylesheet; a class on the page switches the pack. Panels use it as a
   nine-slice border image, so any panel size works and no panel's code changes. Slots use the slot square the same
   way.
2. Nine extra elements in each panel. Every panel's code would change, for the same picture.
3. Several backgrounds per panel from the separate files. The edges would show through the corners' see-through
   pixels, squaring the rounded corners, unless each is cut to size; fragile.

## Decided

- The pack is a page-wide class (`ui-pixel` on the root element), set from the setting in the game and on the main
  menu; the joined pictures are CSS custom properties set by a small module that globs `res/ui/material/`.
- The slot size and the hotbar's edges are custom properties, so the 44px slot and the frame's thickness change the
  layout only where they should (the potion cooldown over the potion slot follows the hotbar panel's edge).

## Left to the builder

- The padding inside framed panels (enough that text clears the frame's band and corners).
- The exact plum, grey and blue taken from the sheet for the colours.
