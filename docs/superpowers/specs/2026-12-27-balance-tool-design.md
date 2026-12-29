# Balance tool: design

## Why

Combat numbers are tuned by hand in `data/*.json`, and checking them takes playing the game. The balance tool is a separate page that shows, for every weapon attack against every animal and monster, what it does after armour and how many hits it takes; and for every creature attack, what it does to a player in a chosen loadout. Numbers can be changed in place until they feel right, and the changed files exported back into `data/`.

## Goals

- **Grid, the page it opens on.** A row for every weapon attack, a column for every creature (animals and monsters), and in each cell how many hits that attack takes to kill that creature, with the damage per hit after armour. Cells are coloured from few hits to many.
- **Duel, the other view of the same page** (Grid and Duel at the top switch between them; clicking a cell opens the duel on that creature, with that weapon added to your weapons). The duel is also where the loadout is picked, so there is no loadout page or panel of its own. Everything picked in it is kept when the creature is changed, from the duel or the grid:
  - **Your card, on the left,** with slots like the game's gear:
    - **Weapons:** as many as you like (a whole loadout, such as a spear and a bow), each added from a list and taken off again; a weapon that shoots has its ammo picked beside it.
    - **Helmet, chestplate, boots** and **four accessories**: a click on a slot lists what can go in it (and "None"). Accessories count each kind once, as in the game.
    - **Active effects:** one list of what is working on you, added to from every effect a food or potion can give (`food.json`: armour, regen, poison) and truesight, and taken off again. As in the game, one of each kind works at a time: adding another of a kind takes its place. Each shows its amount, editable.
    - **Sets:** a set worn whole shows with its bonus, and applies it: its attack is added to every weapon attack, its armour to your armour, its health to your health.
    - **Totals, before and after:** armour as what is worn, plus a set's, plus the accessories', plus the effect's, making the total; health as the base, plus truesight's, plus a set's; the attack bonus; and regen and heal on hit (shown, not counted in hits).
  - **The creature's card, on the right:** its picture, name, health and armour, and a button to change it, listing every creature.
  - **The breakdown between them, split in half.** The top half is your attacks: each attack of each of your weapons (plain and charged, with its ammo), with its damage as the data has it, the set bonus added, the creature's armour taken off, the hit that leaves, poison if any, hits to kill and seconds to kill. The bottom half is its attacks: each one's damage as the data has it, your armour taken off (or "through armour"), the hit that leaves, and hits to down you.
- **The grid uses the gear picked in the duel** (a whole set's attack changes every cell), and says at its top what that gear adds.
- **Item pictures** in the slots and lists: the game's own icons (`res/icons/`), drawn sharp at a whole multiple of their size. They are the one bit of pixel art. (The high-res icons are left out: they are not drawn yet.)
- **Every number the maths uses can be edited where it is shown,** and everything updates as you type. Edited numbers are marked, and can be reset one at a time or all at once. Edits are kept in the browser across reloads until reset.
- **Export:** each file with edits, its text exactly as it is in `data/` but for the numbers edited (the files are laid out by hand), with its path (`data/mobs/goblin.json`), and a button to copy it and one to download it.
- **Pictures:** every creature drawn from its own 3D model in the game.
- **Look:** clean, flat and minimal, in the colours of the Gray UI pack (taken from its pictures); one plain sans-serif font; no pixel art and no pixel fonts.

## Non-goals

- No simulation of movement, aim, range, dodging, knockback or interrupted windups: hits come one after another at the attack's pace.
- Pets, drops and anything outside combat numbers.
- The game itself does not change, and the tool is not part of the game's build or what is hosted.
- Writing into `data/` directly: export is copy and download.

## Anti-goals

- Numbers that differ from what the game does.
- An export that reformats the files.

## Approaches

- **A page inside the game's client** (beside `render-bench.html`): quickest to set up, but mixed in with the game's own pages and build.
- **Its own workspace, `app/balance`,** with its own Vite setup and `npm run balance`: separate as asked; it reads the data files and imports the shared package and the client's creature models by path. **Picked.**
- **A published web page with the data copied in:** it could not read the live files or render the game's models. Dropped.

The main screen is the grid, with the duel on a click (the user's choice).

## The rules (as the game has them)

- **A hit on a creature** does `max(1, round(damage + set attack) - creature armour)`. A creature hit on the player does `max(1, round(damage) - player armour)`. Player armour is the armour worn, plus a whole set's armour, plus each accessory kind's armour, plus the armour effect. One exception, a rule in the code rather than the data: the frost lich's blizzard goes through armour.
- **Poison** (`ammo.json`: so much a second, for so many seconds) goes through armour, hurting twice a second. A new hit starts it again rather than adding to it.
- **Pace:** a weapon's plain attack comes every windup plus cooldown. A charged one is charged through the cooldown of the one before, as the game lets it, so it comes every charge (the game's default charge when it has none) or every windup plus travel (a rush's or a leap's) plus cooldown, whichever is longer.
- **Hits and seconds to kill** come from playing that out: hits at that pace and poison ticking in between, until the creature's health is gone (so poison can finish one off after the last hit).
- **Player health** is the game's base health, plus truesight's, plus a whole set's health.

## What is in the grid and the duel

- **Weapon attacks:** each weapon in `weapons.json` (named as in `items.json`; the fists by their own `name`), its plain attack and its charged one. A weapon that shoots something has a row for each kind it shoots (its `ammo`), so the bow has rows for arrows and for poison arrows. What catches rather than hurts (the bug net) shows a dash; any other attack, even one of no damage, does the least a hit does, as in the game.
- **Creature attacks:** everything with a `damage` in a creature's file, found by going through the file: the goblin's melee and its throw, the lich's spells, the golem's moves, a bull's guard. Each is named by where it sits (the top attack by its `kind`, the rest by their keys), so a new attack shows up by itself.

## Editable numbers

- `weapons.json`: each attack's damage, windup, cooldown and charge.
- `data/mobs/*.json`: health, armour, and each attack's damage.
- `armor.json`: each piece's defence.
- `armor-sets.json`: each set's attack, health, heal on hit and armour.
- `accessories.json`: armour and regen.
- `food.json`: the amount of each armour or regen effect, and truesight's health.
- `ammo.json`: poison a second, and seconds.

## Calls made while writing this up

- Edits are kept in the browser across reloads, so a refresh doesn't lose a balancing session. Reloading still picks up hand edits to the files.
- Export copies and downloads rather than writing into `data/`, so hand edits made meanwhile are never overwritten.
- Animals are drawn as their males (the bull, the stag), which carry the attacks.
- Your card has no picture of you, only the slots and totals (the user didn't like the picture of the player in the game's gear panel).
- The gear, the weapon, its ammo and the creature picked are kept in the browser, as the edits are.
- Creature attacks show hits to down the player, not seconds: their pace is spread over too many fields (cast timers, waves) to be one number.

## Left to the builder

The exact layout, sizes and colours (from the Gray pack's pictures), the camera framing of the pictures, and the wording of labels.
