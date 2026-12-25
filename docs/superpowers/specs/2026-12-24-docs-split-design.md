# Splitting INFO.md: design

## Why

INFO.md has grown to 46,000 words (about 2,500 lines). It is too long to read whole, and it keeps growing: each change adds a sentence and nothing is ever taken out. Its headings no longer match what is under them (wild plants sit under "Playing", walls and chests under "Farming", day and night under "Fighting", armour and the dungeon under "The world").

## Who reads what

- **README.md is for Ryan**: what the game is, how to run it, the commands, the settings, hosting, how to swap in icons and sounds, a map of the folders, and where the docs are.
- **docs/ is for Claude, when designing the game**: the rules of play and why they are that way, the architecture's constraints, and how content is added, so new work fits what is there.

## Goals

- README.md plus these files in docs/, organised by topic, not by INFO.md's old headings:
  - `architecture.md`: the packages and what runs where, how data is loaded and checked, networking (lockstep, chunks, where a building runs, the log, commands, movement, timing, pipes' networks), the save format, testing the netcode, performance
  - `adding-content.md`: adding an item, recipe, crop, station, building, plant, animal, monster or creature kind; what each data file holds; art and sound from the code's side
  - `world.md`: the islands and biomes, terrain, water and fog, what grows wild, day and night, light, the cold, camps, the dungeon and the lich, the pyramid and the golem
  - `playing.md`: the controls, inventory, hotbar and gear panel, health and respawn, food and potions, sleeping, armour and insulation, PvP, the dev tools (item spawner, F3)
  - `crafting.md`: stations and how they include each other, fires and fuel, the kiln, metals, the anvil, pipes, steam, machines, the altar and the other special buildings, automation
  - `building.md`: walls, floors, doors, fences and gates, chests and the other furniture, the building hammer, breaking what you put down
  - `combat.md`: attacks, windups, charged attacks, each weapon family, hits and grace, effects and red marks, each monster
  - `creatures.md`: animals (noticing, pathfinding, hunger, breeding, genetics, products), pets, bees
  - `farming-fishing.md`: farmland and its bonuses, crops, fishing, spades and bugs
- All of it together comes to about a quarter of INFO.md's length.
- INFO.md is deleted. The two code comments that name it (`apps/server/src/index.ts`, `packages/shared/src/pipes.ts`) point to the new files.
- A memory note tells future sessions where the docs are and how to keep them short.

## How the docs are written

- The rules and the reasons for them, in the present tense.
- No values copied from `data/*.json`: the data files are the truth and Ryan tunes them by hand. Name the file and the field instead, where it helps.
- Code names (files, functions, constants) only for a system's entry points and for what would be hard to find by searching. Every one named must exist.
- No history of fixes.

## Non-goals

- No change to the game's behaviour. No code changes beyond the two comments and `.prettierignore`.
- The old plans and specs in `docs/superpowers/` stay as they are, even where they mention INFO.md.

## Anti-goals

- Losing a rule or a reason that the code and data don't make plain. A rule that is only in INFO.md is moved to the docs in shorter form, not dropped.
- Keeping INFO.md's content in new files without cutting it down. Moving text into files doesn't fix the size.

## Approaches

1. **Split by topic and rewrite shorter** (chosen). It fixes the size, the mismatched headings and the drift from the data, and gives each topic a file small enough to read before designing in it.
2. **Split as it is into files.** It's quick, but it's just as long, the headings stay muddled, and the copied numbers still drift.
3. **Delete most of it and rely on the code.** The shortest, but it loses the design intent and the rules spread across several files, which is what Claude needs when designing.

## Left to the builder (Claude's calls)

- The controls table goes in `docs/playing.md`, not the README. Ryan knows the keys and the game lists them in Settings.
- Paragraphs are one line each, not hard-wrapped, so later edits don't reflow lines.
- `INFO.md` comes out of `.prettierignore`. README.md and docs/ are formatted by Prettier, like the existing specs.
- Exactly where a topic that touches two files goes, such as the bee box (crafting or bees) or chests (building or crafting), with a one-line pointer from the other file.
