# Combat

How attacks work, the weapon families, and every monster. Each weapon's numbers are in `data/weapons.json` (the comment at the top of `weapons.ts` explains every field), and each monster's in its file in `data/mobs/`.

## Attacking

- **Left click attacks**, towards the mouse, with what the picked slot holds: a weapon or tool attacks with it, and anything else (logs, stone, nothing) punches. A few held things use the click for themselves instead: anything put down (a building, an acorn, berries, a seed), which never attacks, even where it cannot go; food, the lunchbox, the spade, the building hammer, a bug and the fishing rod. The right click never attacks.
- **One cooldown** covers every weapon, so switching doesn't get round it. An attack clicked in the second half of the wait is kept and made the moment it can be, aimed where the mouse was. A ranged attack clicked too soon is let go instead.
- **What it covers is drawn.** A pale swish traces exactly the area the server judges hits by. No indicator is drawn on the ground.
- **Melee hits everything in its shape**: creatures, plants, rocks and buildings alike, so lining things up clears them faster. Swings go through walls; what flies stops at anything solid.
- **Attacking slows you** briefly. Standing weapons (fists, tools, the knife) root you for the whole swing.
- **Two numbers.** A weapon's `damage` is what it does to creatures, before their armour; its `harvest` is what it does to the resources it's for (an axe to trees, a pickaxe to rocks).

**The families:**

- **Fists and tools** jab, swing or strike in place.
- **Clubs and spears** step you forward with each blow (a lunge), then slide you to a stop (end lag) with no control. The next step of a sequence can cut the slide short.
- **The bow, sling and bronze crossbow** draw or aim, then shoot. A shot flies its range and falls, and misses lie on the ground to be picked up. Ammo comes from the ammo slot first. Bows take arrows or **poison arrows**: what is in the ammo slot, else plain arrows before poison ones. A poison arrow poisons what it hits (another player too, with PvP on) for a while, through any armour. Poison arrows are made from arrows and a poisonous mushroom at the oak workbench, with the mortar and pestle. The crossbow takes bolts and **poison bolts**, which poison harder than poison arrows. A poison potion (from the alchemy table) coats a batch of bolts into poison bolts at the oak workbench.
- **Charged attacks**: hold the button and nothing happens until you let go. Held long enough, it's the weapon's charged attack; let go sooner, it's the plain one. The only sign it's ready is a soft creak. You move slower while charging.
  - The **club** slams a long strip.
  - A **spear** is thrown and sticks in the ground (or in whoever it hits), to be knocked loose and picked up.
  - A **bow** shot goes further and harder.
  - The **bronze sword** rushes you to the spot aimed at and swipes all round where you stop.
  - The **bronze hammer** leaps you there and crashes down, knocking everything away.
  - The **crossbow's** bolt pierces everyone in its line.
  - The lich's weapons: the **skewer** dashes through enemies, the **bone longbow** outshoots the bow, and **Permafrost** shoots icicles, or calls an ice spear down on a spot.
- **Nothing hurts you mid-rush, mid-leap or mid-dash**, until you land.
- **Being knocked out** calls off an attack still winding up; ammunition on the string comes back.
- **Attack sequences** (a chain of steps, each quick only if made in time) are switched on and off by `comboSteps` at the top of `weapons.json` (one step means none).

**A moment's grace:** after something hurts you, nothing hurts you again for a short while (you flicker). The cold still bites.

**Hitting a creature** takes off its damage less its armour (always at least 1), knocks it back, and stuns it briefly. Melee knockbacks are tuned so that swinging repeatedly at a walker (a skeleton, a mummy) keeps it from reaching you; fists and the knife reach too short for that. Hit creatures flash red, cry out and show the damage as a rising number. Animals run from whoever hit them.

Code: `game/combat/attacks.ts`, `attack-shapes.ts`, the room's `combat.ts`, `resourceDamage` in `breaking.ts`.

## How attacks stay fair online

- **Steps are movement.** A lunge's step is part of the movement input itself, so the page and the server move you identically. The server limits how far a player can be pushed in a while, so a page can't fly about.
- **An attack comes out of where its step takes you.** Movement and commands travel separately, so each attack names the movement input it belongs after, and the server makes it right there.
- **Lunges stop short of free hits.** A lunge never carries you into the reach of an enemy that hits on contact.
- **Creatures are judged where you saw them.** The page draws creatures slightly in the past, so the server rewinds to the moment the attacker saw before checking. Shots fly on the server as they are.

Code: `withPush` in `movement.ts`, the push allowance in the room's `server-player.ts`, `inputReached` in `game-room.ts`, `nearAt` in `creatures.ts`.

## Monsters

Monsters have no hunger or breeding: just health, armour, speed, size, how far they notice you, how far from home they'll chase, an attack, and drops. A monster keeps its post (a camp's patrol, a dungeon room) until it sees a player in range (walls hide you). It then goes for them and calls every monster nearby that can see it. Hurt, it goes for whoever hurt it. It gives up once you're too far from its post or out of sight for a while, and goes back. A hunter after a player shows a red **!** over it.

- **Skeletons** have two attacks. Up close they raise the sword over a shoulder and cut round. From further off, sometimes, they crouch with blazing eyes and then **dash** straight through you, aimed slightly behind where you are.
- **Skeleton archers** shoot from range with no warning line, aiming where you were a moment ago, so keep moving.
- **Goblins** are quick. They either run up and stab, with little warning, or throw their spear from range.
- **Goblin archers** shoot like skeleton archers.
- **Goblin shamans** lob a hex in an arc at where you stand, which bursts into poison. It always takes long enough to land that you can step away.
- Every goblin drops **goblin meat**; archers drop arrows as well, and shamans essence.
- **Mummies** are slow, tough and hit hard. Now and then they raise both arms and **slam** the ground in front of them.
- **Dust elementals** loose a **twister** that blows through everything and lingers where it stops, hurting anyone it passes.
- The **frost lich** and the **golem** are in [world.md](world.md). Bees are in [creatures.md](creatures.md).

Code: `app/room/src/creatures/monsters/monsters.ts`, `hunting.ts`, `steering.ts` (pathfinding round walls), the attack kinds in `app/shared/src/creatures/monsters.ts`.

## Windups, marks and effects

**Weapon and ability windups are committed.** A skeleton's swing or charge, a mummy's slam, a golem's attack and the player's own charged attacks can't be interrupted, and the attacker isn't knocked back while winding up. Get out of the way.

**Plain walk-up blows are not.** A mummy's or goblin's blow, a bee's sting, and a wolf's or scarab's bite come after a small windup that a hit interrupts (knocking the attacker back and stunning it as usual). Stepping out of reach doesn't save you: once it has begun in reach, the blow lands at the end of its windup unless you've gone far away. A new creature with a walk-up blow should use the same rule.

**Red marks:** when an enemy's wound-up attack lands, what it covered flashes red for a moment (a skeleton's swing and dash, a mummy's slam, a scarab's roll). Plain walk-up blows show no mark, and the golem's attacks show only dust (its laser and the ground it splits show themselves).

**Effects:** poison hurts twice a second through any armour, with green damage numbers, on players and creatures alike. A poisoned creature is drawn green and goes for whoever's pet poisoned it. Armour and healing effects also work on creatures, though nothing gives them any yet.

**The target dummy** sways and shows the damage a hit would do to a creature, before armour. It never breaks; Ctrl + right click picks it back up.

Code: `stepBlow` in the room's `hunting.ts`, `enemySwishes` in `game/combat/effects.ts`, the room's `effects.ts`.
