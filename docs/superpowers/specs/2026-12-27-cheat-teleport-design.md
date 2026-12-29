# Cheat panel teleport: design

## Why

To test the two boss fights over and over without walking to them each time.

## What

- **The item spawning panel becomes the cheat panel:** its title says "Cheat panel". It shows, as now, while the host has item spawning on, beside the inventory. (The host's setting keeps its name, "Item spawning".)
- **A teleport row at its top:** a dropdown and a Teleport button. The dropdown holds:
  - **Ice crypt entrance:** where players come out of the crypt;
  - **Frost lich's hall:** the crypt's waiting room, one row short of the line across the mouth of the lich's hall, in line with the door;
  - **Pyramid entrance:** where players come out of the pyramid;
  - **Golem's hall:** the pyramid's waiting room, the same way.
- **Into a hall,** the player goes into the copy of that dungeon another player is in, or a fresh one with its guards in place, as walking in does. Arriving starts no fight. The door from the guards' rooms is passed over, and stays shut until the guards are dead.
- **The server does the moving.** It refuses with item spawning off (as it refuses spawning items), or if the world has no such dungeon, with the usual refusal message.
- **The dropdown keeps what was picked** while the panel is drawn again.

## Approaches

- **In the cheat panel, behind the host's item spawning setting.** **Picked** (the user's choice).
- In the pause menu, for everyone, or for the host only: dropped.

## Calls made

- The teleport is a command of its own (`teleport`, with where), handled by the room, which uses the dungeons' own entering to pick the copy.
- A new refusal for a world with no such dungeon.

## Left to the builder

The row's exact look, in the panel's own style.
