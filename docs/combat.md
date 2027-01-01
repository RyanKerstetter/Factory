# Combat

How attacks work, the weapon families, and every monster. Each weapon's numbers are in `data/items/weapons.json` (the comment at the top of `weapons.ts` explains every field), and each monster's in its file in `data/creatures/mobs/`.

## Attacking

- **Left click attacks**, towards the mouse, with what the picked slot holds: a weapon or tool attacks with it, and anything else (logs, stone, nothing) punches. A few held things use the click for themselves instead: anything put down (a building, an acorn, berries, a seed), which never attacks, even where it cannot go; food, the lunchbox, the building hammer, a bug and the fishing rod. The right click never attacks.
- **Weapons fight in combos of three**: click, click, click. Each hit has its own look, reach and timing, and the last is a **finisher**, bigger and slower to recover from. Click again soon after a hit for the next one; wait too long, and the combo starts over.
- **Tools and bare hands don't.** An axe, a pickaxe, a knife, the oar, the bug net and your fists each have one plain attack, made at once and standing still, over and over while the button is held.
- **One cooldown** covers everything, so switching doesn't get round it. A click a little too early is kept and made the moment it can be, aimed where the mouse was.
- **What it covers is drawn.** A pale swish, painted in the ground's pixels, trails behind the weapon out to exactly where the server judges hits. No indicator is drawn on the ground.
- **Melee hits everything in its shape**: creatures, plants, rocks and buildings alike, so lining things up clears them faster. Swings go through walls; what flies stops at anything solid.
- **You glide into an attack.** Making one takes your feet off the keys until its hit is over, but you slide on the way you were going, slowing smoothly, with a little push from the attack that way too. You move slower for a moment after it. Tools and bare hands stop you dead instead.
- **Two numbers.** A weapon's `damage` is what it does to creatures, before their armour; its `harvest` is what it does to the resources it's for (an axe to trees, a pickaxe to rocks).

**The families:**

- **Fist wraps** jab left and right, then swing. They are the fastest and reach the least.
- **The club and the bronze hammer** swing wide from one side, then the other, then come down overhead.
- **Spears** stab twice, then sweep round. They reach the furthest.
- **The bronze sword** cuts from each side, then all the way round.
- **The bow, sling and bronze crossbow** draw or aim, then shoot, the third shot of three the strongest. A shot flies its range and falls, and misses lie on the ground to be picked up. Ammo comes from the ammo slot first. Bows take arrows or **poison arrows**: what is in the ammo slot, else plain arrows before poison ones. A poison arrow poisons what it hits (another player too, with PvP on) for a while, through any armour. Poison arrows are made from arrows and a poisonous mushroom at the oak workbench, with the mortar and pestle. The crossbow takes bolts and **poison bolts**, which poison harder than poison arrows. A poison potion (from the alchemy table) coats a batch of bolts into poison bolts at the oak workbench.
- **Charged attacks** (weapons only): pressing the button draws the weapon back, and letting go makes the attack: let go soon, it's the combo's next hit; held long enough, it's the charged attack instead. Holding the button never makes a plain attack first. It can follow any hit of a combo. The only sign it's ready is a soft creak. A bow, sling, crossbow or staff works the same way: a plain shot if let go too soon for a charged one. You move slower while charging.
  - The **club** slams a long strip.
  - A **spear** is thrown and sticks in the ground (or in whoever it hits), to be knocked loose and picked up.
  - A **bow** shot goes further and harder.
  - The **bronze sword** rushes you to the spot aimed at and swipes all round where you stop.
  - The **bronze hammer** leaps you there and crashes down, knocking everything away.
  - The **crossbow's** bolt pierces everyone in its line.
  - The lich's weapons: the **skewer** dashes through enemies, the **bone longbow** outshoots the bow, and **Permafrost** shoots icicles, or calls an ice spear down on a spot.
- **Nothing hurts you mid-rush, mid-leap or mid-dash**, until you land.
- **Being knocked out** calls off an attack still winding up; ammunition on the string comes back.

**Moving:** how fast you walk, and how long you take to get going, to stop and to glide to a halt in an attack, are in `data/player/movement.json`.

**A moment's grace:** after something hurts you, nothing hurts you again for a short while (you flicker). The cold still bites.

**Hitting a creature** takes off its damage less its armour (always at least 1), stops whatever it was doing, stuns it and knocks it back. A combo's hits stun for longer than the next takes to land, so whoever is in it is held until the finisher, and they draw a crowd in towards the line of the attack rather than scattering it. The finisher knocks them away and stuns only briefly: **their turn comes after your combo**. Bosses only take the damage. Hit creatures flash red, cry out and show the damage as a rising number. Animals run from whoever hit them.

Code: `game/combat/attacks.ts`, `attack-shapes.ts`, `render3d/swings.ts` (the swishes), `render3d/player-pose.ts` (how the player moves), the room's `combat.ts`, `resourceDamage` in `breaking.ts`, `movement.ts` and `pace.ts` (how fast a player goes).

## How attacks stay fair online

- **Steps are movement.** A lunge's step is part of the movement input itself, so the page and the server move you identically. The server limits how far a player can be pushed in a while, so a page can't fly about.
- **An attack hits from where its step takes you.** Movement and commands travel separately, so each attack names the movement input it was made at, and the server lands its hit so many inputs after that one.
- **Lunges stop short.** A lunge never carries you into a creature.
- **Creatures are judged where you saw them.** The page draws creatures slightly in the past, so the server rewinds to the moment the attacker saw before checking. Shots fly on the server as they are.

Code: `withPush` in `movement.ts`, the push allowance in the room's `server-player.ts`, `inputReached` in `game-room.ts`, `nearAt` in `creatures.ts`.

## Monsters

Monsters have no hunger or breeding: just health, armour, speed, size, how far they notice you, how far from home they'll chase, an attack, and drops. A monster keeps its post (a camp's patrol, a dungeon room) until it sees a player in range (walls hide you). It then goes for them and calls every monster nearby that can see it. Hurt, it goes for whoever hurt it. It gives up once you're too far from its post or out of sight for a while, and goes back. Those after the same player **bunch up** as they come, whatever their kinds, so one swing can catch them all. A hunter after a player shows a red **!** over it.

- **Skeletons** have two attacks. Up close they raise the sword over a shoulder and cut round. From further off, sometimes, they crouch with blazing eyes and then **dash** straight through you, aimed slightly behind where you are.
- **Skeleton archers** shoot from range with no warning line, aiming where you were a moment ago, so keep moving. They stay out of the crowd and shoot while you fight the others.
- **Goblins** are quick. They either run up and swipe at you, or throw their spear from range.
- **Goblin archers** shoot like skeleton archers.
- **Goblin shamans** lob a hex in an arc at where you stand, which bursts into poison. It always takes long enough to land that you can step away.
- Every goblin drops **goblin meat**; archers drop arrows as well, and shamans essence.
- **Mummies** are slow, tough and hit hard. Now and then they raise both arms and **slam** the ground in front of them.
- **Dust elementals** loose a **twister** that blows through everything and lingers where it stops, hurting anyone it passes.
- The **frost lich** and the **golem** are in [world.md](world.md). Bees are in [creatures.md](creatures.md).

Code: `app/room/src/creatures/monsters/monsters.ts`, `hunting.ts`, `steering.ts` (pathfinding round walls), the attack kinds in `app/shared/src/creatures/monsters.ts`.

## Windups, marks and effects

**Any hit stops an enemy's attack**, whatever it is (a blow, a skeleton's swing or dash, an archer's aim, a mummy's slam, a scarab's roll), and it has to start again once its stun is over. A new creature should follow the same rule. **Bosses are the exception**: nothing stops the frost lich's or the golem's attacks. Nor are the player's own charged attacks stopped by being hit.

**Every attack has a windup you can see** (arms raised, a spear drawn aside, an animal drawing back), except a bee's sting. A plain blow or a bite ends with its attacker throwing itself a little way forward, and lands only if you are still in reach: get out of the way in time and it misses.

**Red marks:** when an enemy's wound-up attack lands, what it covered flashes red for a moment (a skeleton's swing and dash, a mummy's slam, a scarab's roll). Plain melee attacks show no mark, and the golem's attacks show only dust (its laser and the ground it splits show themselves).

**Effects:** poison hurts twice a second through any armour, with green damage numbers, on players and creatures alike. A poisoned creature is drawn green and goes for whoever's pet poisoned it. Armour and healing effects also work on creatures, though nothing gives them any yet.

**The target dummy** sways and shows the damage a hit would do to a creature, before armour. It never breaks; Ctrl + right click picks it back up.

Code: `stepBlow` in the room's `hunting.ts`, `enemySwishes` in `game/combat/effects.ts`, the room's `effects.ts`.
