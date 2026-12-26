# Graphics settings — design

## Intent

Ryan is drawing a second set of icons, high resolution, in `res/high-res-icons/` (same paths as `res/icons/`). He wants
to choose between the two in the game, and with it a Graphics tab holding the other settings that matter for how the
game looks and runs.

## Goals

- A Graphics tab in the settings window, next to Controls, Audio and Game, in the pause menu (the
  only place the settings open: the main menu has none).
- These settings, each taking effect at once, kept in this browser with the controls and volumes (fullscreen excepted):

| Setting           | Choices                              | Default                   |
| ----------------- | ------------------------------------ | ------------------------- |
| Icon style        | Pixel art / High resolution          | Pixel art                 |
| Shadow quality    | Off / Low / High                     | High (today's look)       |
| Render resolution | 50% / 75% / 100%                     | 100%                      |
| Antialiasing      | On / Off                             | On                        |
| Frame rate limit  | 30 / 60 / Unlimited                  | Unlimited                 |
| Interface size    | the screen's safe steps, 50% to 200% | 100%, or the nearest step |
| Weather effects   | Full / Reduced / Off                 | Full                      |
| FPS counter       | On / Off                             | Off                       |
| Fullscreen        | On / Off                             | follows the window        |

- A "Reset to defaults" button, as Controls and Audio have.

## Behaviour

- **Icon style.** High resolution takes each picture from `res/high-res-icons/` at the same path, and the pixel picture
  where there is none. A picture larger than pixel-art size is drawn smooth (menus and the 3D world, with mipmaps); a
  small one keeps hard pixel edges, so the 16-pixel copies in the high-res folder do not blur. Switching swaps every
  icon on screen, metal items repainted from their base picture as now.
- **Shadow quality.** High is today's. Low keeps shadows with fewer shadow pixels to a tile (softer, cheaper). Off: the
  sun casts none.
- **Render resolution** is a share of today's sharpness (the device's pixel ratio, at most 2), so it only lowers it.
- **Antialiasing** can only be set when the 3D view's renderer is made, so changing it remakes the renderer at once (a
  short blink).
- **Frame rate limit** skips frames so the 3D view draws at most that many a second.
- **Interface size** scales the HUD (hotbar, inventory, panels, menus over the game). Changed after review (Ryan's choice):
  only sizes at which a pixel of the 16-pixel icons (shown at 16, 32 or 48) is a whole number of screen pixels are
  offered, that is the size times the screen's devicePixelRatio is whole, from 50% to 200%. Plain screen: 100%, 200%.
  Windows at 125%: 80%, 160%. At 150%: 67%, 133%, 200%. A 2× screen: 50%, 100%, 150%, 200%. The chosen size is kept and
  drawn at the nearest step the screen offers, worked out again when its scaling changes.
- **Weather effects** thins (Reduced) or removes (Off) the snowstorm haze and the falling snow. The frost on the screen
  edges as the player gets cold is a warning, and always stays.
- **FPS counter** shows the frames drawn each second in a corner.
- **Fullscreen** is not remembered: a browser only goes fullscreen on a click. The toggle shows whether the page is
  fullscreen now (a browser's own fullscreen, from F11, is not the page's and cannot be seen).

## Approaches

One sensible way: the graphics settings join `Settings` (localStorage) beside bindings and volumes, and each part of
the page subscribes and applies its own. Keeping them on the server, or per world, was not considered: they belong to
the player's computer, not the game.

## Calls made (Claude's, approved with the design)

The choices and defaults above; Low shadows meaning softer; the frost staying; fullscreen not remembered.

## Left to the builder

How each part applies its setting, the exact interface size steps, and how much Reduced thins the weather.

## Non-goals

No change to the server, the saves or gameplay. No commit, stage or push: files are left for Ryan.

## Changed after the first build (Ryan's choices)

- Antialiasing is gone: the 3D view (and the gear panel's preview) never smooths its edges, which suits this game. The
  setting, and remaking the renderer to change it, were taken out.
- The hotbar's icons are four times their 16 pixels (64), and every other icon twice (32, the recipe ingredients
  included), so the interface sizes that keep every icon pixel whole come every half on a plain screen: 50%, 100%,
  150%, 200%. (Every quarter would need every icon at four times.)
