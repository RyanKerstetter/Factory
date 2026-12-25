# Fishing tweaks

Changes to fishing as first built (see `2026-12-23-fishing-design.md`).

## What the user decided

- The line goes about 4 tiles: the starting rod's `castDistance` is 4.
- No cast when too far from the water (a fish was never brought all the way in from far up the shore).
- An animation when the line is cast out.
- The rod bends as tension builds.
- Pulling by the mouse instead of A, S and D: holding the left button pulls the fish straight toward the player;
  dragging sideways while holding angles the pull to that side, the further the drag the more angled. The pull is
  always the same strength. Pulling sideways shifts the rod sideways in the player's hands.
- A creaking noise as the tension nears breaking; a small splash when a fish first takes the bobber.
- A shorter rod.

## Approaches

The pull reaches the server as a `reel` command sent when it changes (on press, as the drag angle changes in steps,
on release), not in the per-tick movement input: the input carries movement keys, which fishing roots anyway, and a
command needs no change to input prediction or replay. Chosen. (The other way, a pull field on every tick's input,
touches the lockstep input path for no gain: the server is the only one that runs the fight.)

## My calls (the builder's)

- **Side:** the pull's side is −1 (fully to the player's left as they face the fish) to 1 (fully right); its angle is
  the side times a quarter turn from straight toward the player. The page works it out from the drag on the ground
  (`view.pick`), across the line only (toward or away does nothing), full at 3 tiles of drag (about 150 px at the
  usual zoom). Sent in steps of 0.05.
- **Clicks:** with no fish on, a click reels the line in (as now). With a fish on, holding pulls; switching slots gives
  up. Movement stays locked while fishing; A, S and D no longer do anything then.
- **Shore:** a cast needs water within `shoreReach` tiles of the player along the cast (2, in `data/fishing.json`),
  else it is refused: "Too far from the water: stand nearer it to cast." The line still snaps at `lineLength` (12).
- **Cast animation:** for half a second after a line appears, the rod whips from over the shoulder to out in front and
  the bobber flies in an arc from the rod tip to where it lands. Every page sees it (it starts when a page first hears
  of the line).
- **Rod:** about 1.25 tiles from the fist to the tip (was 1.85), built of jointed sections; with tension the sections
  curve toward the line, more toward the tip, as well as the arms drawing back as before. Pulling sideways turns the
  arms (and the rod) up to 35° that way, for everyone (the state message carries each line's pull).
- **Sounds:** `fish/creak` once the tension is past 70%, again every 0.7 s down to every 0.25 s at breaking point;
  `fish/splash` at the bobber when a fish takes it; both from where they happen, so others near hear them.
  Generated, as the other sounds (a file in `res/sounds/` replaces either).

## Checks

Tests: the pull's direction from its side; the reel command pulling and letting go; a cast too far from the water
refused; a careful player landing the fish with reel commands. The page's side from a drag (a pure function). The
creak's timing (a pure function). The fishing browser check pulls with the mouse; screenshots of the cast, the bent
rod and a sideways pull are looked at.
