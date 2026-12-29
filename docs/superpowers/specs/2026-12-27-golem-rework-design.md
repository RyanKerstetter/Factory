# Golem rework: design

## Why

The golem boss fight is being reworked: a new look, and two of its four attacks replaced, so it punishes keeping far away (camping) and gives the close fight a dodgeable throw.

## Goals

- **A new model, the pyramid guardian:** upright and taller than now, built of carved sandstone blocks, with the golem core (as the golem-core icon: an orange orb with a dark band and three lit windows) set in its chest, and long arms that reach the ground. The old model is removed.
- **Gravel, in place of the stomp (close in):** it scoops gravel, dragging a hand through the ground, then flings it in a cone. The cone is aimed at where the player was 0.2 seconds before it throws, so moving dodges it. The gravel is a fan of bits that fly a few tiles and can be stepped out of; a player is hurt once however many bits reach them.
- **The laser, in place of the leap (further off):** the core brightens and a thin warning line shows where the beam will start, a little counter-clockwise of the player (as seen on the screen), following them while it winds up. Then a beam fires from the core out to the hall's walls and sweeps clockwise one full turn, the golem standing still. It turns at the player's run speed divided by 4.5 tiles. A player within 4.5 tiles of the golem can keep ahead of it by running round; further out they can't unless they first run in, so camping far off gets hit. It hurts once per pass.
- **Which it picks:** close in, gravel or the swing; further off, the launch or the laser (each half the time, as now).
- **Unchanged:** the swing (with its sweep), the launch and the rockfall.
- **Data:** every number in `data/mobs/golem.json`: the gravel's windup, how far behind it aims, its count, cone, speed, range, width, damage and projectile; the laser's windup, how far counter-clockwise it starts, the 4.5 tiles (`outrun`, so it stays right if the player's speed changes), how far it turns, its length, width and damage. The leap's `afterLeap` goes with the leap.

## Non-goals

- New sound files: the existing creak, rumble and throw sounds are used.
- Any change to the swing, the launch, the rockfall, the golem's health, armour, speed or the hall.

## Approaches

- **Gravel as projectiles** (as the frost lich's shards and the golem's boulders): dodgeable, and drawn already. **Picked.** An instant cone hit would be simpler but not dodgeable mid-air.
- **The laser as an act the pages draw from what the golem is doing** (its start angle and how far through it is), checked on the server tick by tick, as the golem's other attacks are. **Picked.** Sending the beam's angle every tick would cost bandwidth for nothing.
- The visual: A (pyramid guardian), the user's pick, over a rubble brute and a basalt golem.

## Calls made

- **Damage:** the gravel does the stomp's 50; the laser the leap's 60. Both are taken off by armour like the other attacks.
- **Laser timing:** a 1 s windup, starting 25° counter-clockwise of the player, turning 360°.
- **Gravel:** a 0.6 s windup, 7 bits over a 50° cone, flying 7 tiles.
- **The laser follows the player while it winds up** (as the launch does), so it starts beside them when it fires.
- **What "outrun" means:** a player can keep pace by running round; running flat out very close in can lap the beam and meet it from behind, which is fair.
- **Drawing:** the beam is drawn as a bright strip on the ground, glowing, with the core brighter while it fires. The warning line is a thin, faint strip.

## Left to the builder

The model's exact shapes and the poses (a scooping crouch and a throw; leaning back with the core blazing while it fires), and the colours, from the golem's sandstone and the core's orange.
