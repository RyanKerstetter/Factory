# Farmland: watering and compost

## What the user decided

- Watering a plot is permanent; a watered crop grows 1.4 times as fast.
- Compost can be put on a plot (it is used up) for a 2 times bonus.
- Watering and compost are mutually exclusive: a plot has one bonus at a time.
- The plot's colour shows how it was fertilised.
- Every crop grows 1.4 times slower, to make up for it.

## Approaches

The plot keeps its two saved numbers, `water` and `fertility` (fertility is never set today: compost stopped
fertilising before), now each 0 or 100 and never fading: no save change. (A single new "bonus" field would read better
but needs a save version and a conversion of the worlds, for nothing a player sees.) Chosen.

## My calls (the builder's)

- **Compost lasts for good**, as watering does (the user did not say; it is one line to change).
- **One at a time:** compost on a watered plot takes the water's place (the compost used); water on a composted plot
  is refused ("This plot is already composted."), so a stray bucket never throws away compost. The same again is
  refused too ("already watered" / "already composted"), keeping the bucket or the compost.
- **Numbers:** the bonuses in `data/plants.json` (`"farmland": { "watered": 1.4, "composted": 2 }`); the crops'
  `growTicks` in `data/crops.json` times 1.4 (wheat and frostgrass 70, the sunflower 8.4: they may now have tenths). A
  random tick grows a crop `GROWTH_STEP` (10) times its plot's bonus.
- **Applying compost:** a right click on the plot holding it, as a bucket is poured.
- **Colours:** plain, the light dry soil it is now; watered, the dark wet soil of a freshly watered plot now; composted,
  a warm reddish brown with dark crumbs of compost over the ridges.
- **Old worlds:** a plot with any water left in it is watered for good.
- The debug overlay says which a plot has.

## Checks

Tests: each bonus's growth a tick (from the data), neither fading over time, and the room's rules for applying them
(one at a time, the same again refused, what is used up). Screenshots of the three colours side by side.
