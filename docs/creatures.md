# Creatures

Animals, pets and bees. Monsters are in [combat.md](combat.md). Each creature's numbers are in its file in `data/mobs/`, pets' in `data/pets.json`, and bees' in `data/bees.json`.

## Animals

**Each island keeps its own population** of each kind that lives there, scaled by the island's area: chickens and deer in the forest, wolves in the mountains, cows on the meadow, scarabs in the desert. A new world starts stocked. After that, every so often, a kind that's short on an island a player is on gets a new herd, out of sight of every player. Only wild animals count; tamed, led, fed or bred ones don't.

**Animals only run where something is going on**: near a player, or in a chunk with something built in it, so a farm keeps going while its players are away. Everywhere else they wait as they are, not getting hungry, growing up or wandering. An animal on a rope always runs.

- **Chickens** lay eggs and are fed seed.
- **Deer** are skittish. One runs from a player who comes close or hurts it, faster than a player runs, and its herd runs with it, steering along shores rather than into the water. A deer killed sets the rest of its herd running too. Hunt them with a bow or sling: one thrown spear or one charged arrow kills a deer, but one plain arrow from the bow doesn't. A deer on a rope drags you along.
- **Cows** wander the meadow. Their **bulls** defend the herd: hurt a cow and the grown bulls nearby charge you, butting until you're far enough away, then walk back.
- **Wolves** are territorial and hunt in packs. Come close or hurt one and its pack goes for you, faster than you can run. They **never give up** while they can reach you: they only leave you alone for a while if they can't get at you (behind a fence or water). They circle you and dart in to bite. Hit one and it backs off before biting again. Packs keep away from each other.
- **Scarabs** hunt in packs too. They chase and bite for a while, then curl up and **roll** at you in a straight line, through anyone in the way. Hit one and it stops rolling, but keeps coming.

Hunters notice only players they can see, find their way round walls and fences, and spread apart rather than bunching up.

**Hunger and feeding.** Hunger rises over time. A hungry animal eats grass, but grass never makes it well fed. A **feed trough** with food it likes does, for a while, and a hungry animal prefers a trough it can see. Penned animals with a trough nearby never graze, so planted grass is left alone. A gate must be open for an animal to pass, and even then only one led on a rope or going for food goes through, so herds don't wander out of an open gate.

**Breeding.** Every animal is male or female, and the sexes look different at a glance. Two well-fed adults of a kind, one of each sex, near each other and not bred recently, have a baby. Breeding uses up being well fed. The baby's stats are the average of its parents', give or take a little. It starts small and grows up. Wild animals' stats are rolled from their kind's range. Wolves and scarabs are tamed by feeding them too, and breed the same way, though penned wolves and scarabs still go for you.

**Products.** Hens lay eggs. Cows build up milk, one bucket per right-click with an empty bucket. Killed, a grown animal drops meat by its meat stat, and a hide or feathers; a baby drops nothing. An animal hurt heals by itself if left alone. F3 over an animal shows what it's doing, its hunger and its stats.

Code: `app/room/src/creatures/animals/animals.ts` (`isActive`, spawning), `herd-life.ts` (eating, breeding, running), `animal-hunting.ts`, `steering.ts`.

## Ropes

A rope leads an animal: right-click it with a rope, and again to take the rope back. The rope is a **spring**: slack up to a length, then pulling both ends together, the lighter one more. So a cow follows you, while a deer that bolts drags you along. Pulled too far, it snaps. Ropes also tow rafts and tie animals or rafts to fences (see [building.md](building.md)).

Code: `ropeForce` and `ropeStep`, with the numbers in `constants.ts`.

## Pets

A pet is an item: put it in the **pet slot** on the Gear panel and it's out at your side, for as long as it's there. There's a straw golem (made at the stump) and a wolf (made at the altar).

- **It keeps near you.** It stands still while close, catches up when you walk on, and keeps pace behind you while you run. Left far behind or stuck, it jumps to you. Nothing hurts it, and it passes through creatures and players.
- **Hold right-click on it** for its menu. **Aggressive** goes for any hostile creature near you. **Defensive** (the default) goes for anything that's after you. **Neutral** goes only for what you've fought recently. **Pet** brings it over to be stroked.
- **It fights for you.** The straw golem rushes in and punches. The wolf stalks: it waits crouched, darts in to bite, and backs off. A pet's hits can poison, though none do yet.

Code: `app/shared/src/creatures/pets.ts`, the room's `pets.ts`, `ui/pet-menu-view.ts`.

## Bees

Every beehive (wild on the meadow, or a **bee box** you build) can keep a **colony**: a queen and her workers, counted on the hive. A bee in the hive is just a number; a bee out of it is a monster, and becomes a number again when it flies home. Colonies, like animals, only run where something is going on.

- **Honey**: a hive sends workers to sunflowers nearby, and each one that returns adds a honey, up to a limit. With no sunflowers near, it makes none.
- **Honeycomb**: punch a hive bare-handed and a honeycomb comes out for each honey, without hurting the hive. Honey is boiled out of honeycomb in a barrel.
- **Anger**: hit or punch a hive and its workers come after you, a few at a time, until you're far away or they fly into **smoke** (a fire cooking leaves). Smoke a hive first and hitting it angers nobody.
- **Moving a colony**: when a queen's last worker dies or her hive is destroyed, she flies to the nearest empty hive or bee box and moves in, and her calm workers follow. So to move a colony, put a bee box near a wild hive and break the wild one.
- **Catching**: a bug net catches bees (a worker or a queen) as items. Let go, a queen looks for a hive again.

Bees fly over everything and aren't bodies. Colonies are saved with their hives.

Code: `app/room/src/creatures/bees.ts`, `app/shared/src/creatures/bees.ts`.
