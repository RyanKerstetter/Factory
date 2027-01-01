# Survival Game

A multiplayer survival and crafting game in the browser, built with TypeScript, three.js, Geckos (WebRTC) and Vite.

Players start on a forest island, punching trees and bushes for their first materials, and work their way out along a chain of islands: the forest, the mountains, the meadow and the desert. Along the way they build work stations, fire clay and cast bronze, farm, fish and sail, raise animals, keep bees, clear monster camps, and fight the bosses of the dungeons. Worlds are played together online or alone offline. The factory (belts and extractors) is built and simulated, but put away for later.

## Run it

```sh
npm install
npm run dev
```

Open the address Vite prints (port 5173) and type your name. Then:

- **Create game** makes a new world, with a name, a seed (empty for a random one) and a size. Its name and six-letter code are shown at the top left; click them to copy an invite link.
- **Load game** lists saved worlds that aren't running. From there you can **Load**, **Export** (download as a file), **Import from file**, or **Delete** one.
- **Join game** lists the worlds running now, or joins one by its code.
- **Play offline** runs a world entirely in your browser. Nothing goes to a server and nobody else can join. Offline worlds are kept in the browser, and show under Load game.

## Saving

The server saves each world as a file, `<code>.json.gz`, in its saves folder: every minute, when the world closes (ten minutes after the last player leaves), and when the server is stopped. The saves folder is:

- `SAVES_DIR`, if set;
- otherwise a `saves` folder inside `DATA_DIR`, if set;
- otherwise outside the project, so git never touches it: `%APPDATA%\FactoryGame\saves` on Windows, `~/Library/Application Support/FactoryGame/saves` on a Mac, and `~/.local/share/factory-game/saves` elsewhere.

Come back to a world with the same name and you are where you left off, with what you had. So two players in one world can't share a name.

## Commands

| Command                                                                                                                                | What it does                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run dev`                                                                                                                          | Runs the page (Vite) and the server together, both reloading on changes                           |
| `npm run dev:client` / `npm run dev:server`                                                                                            | Runs one side only                                                                                |
| `npm test`                                                                                                                             | Runs the tests in `tests/`                                                                        |
| `npm run typecheck`                                                                                                                    | Type-checks everything: client, server, balance tool, tests, benchmarks and tools                 |
| `npm run lint`                                                                                                                         | ESLint                                                                                            |
| `npm run format` / `npm run format:check`                                                                                              | Prettier: lays the code out, or only checks it                                                    |
| `npm run build`                                                                                                                        | Builds the page and the server for hosting (without type-checking)                                |
| `npm start`                                                                                                                            | Runs the built server, which serves the page too                                                  |
| `npm run bench` / `bench:render` / `bench:profile -- <name>`                                                                           | Performance benchmarks (see [docs/architecture.md](docs/architecture.md))                         |
| `npm run balance`                                                                                                                      | Opens a page for trying out combat numbers (see [docs/adding-content.md](docs/adding-content.md)) |
| `npm run sounds`                                                                                                                       | Makes the sound files that are missing (see Pictures and sounds)                                  |
| `npm run fuzz -- <seed> <ticks> <loss>`                                                                                                | Plays scripted players over a lossy network and prints a hash of the result                       |
| `npm run browser:smoke` (also `work`, `offline`, `online`, `fishing`, `gear`, `craft`, `place`, `sit`, `quests`, `ui-pack`, `balance`) | Plays the real page in a headless Chrome and checks one thing works                               |

Files are UTF-8 with LF line endings and two-space indents. Prettier lays out the code and docs, but leaves `data/` and `res/` as written. Comments are wrapped at 120 characters by hand.

## Settings

The server reads these environment variables (`CLIENT_PORT` is the dev server's):

| Variable             | Default                          | What it's for                                                                  |
| -------------------- | -------------------------------- | ------------------------------------------------------------------------------ |
| `HOST`               | every address                    | The address the server listens on                                              |
| `PORT`               | `9300`                           | The one web port: the page, `/health`, the API and the game connections' setup |
| `UDP_PORT`           | `10000`                          | The one UDP port all game traffic goes over                                    |
| `CLIENT_PORT`        | `5173`                           | The dev server's port                                                          |
| `DATA_DIR`           | none                             | A folder to keep data in; worlds are saved in its `saves` folder               |
| `SAVES_DIR`          | see Saving                       | Where worlds are saved                                                         |
| `CLIENT_DIR`         | `app/client/dist`                | Where the built page is                                                        |
| `WEBRTC_ICE_SERVERS` | Google STUN                      | Comma-separated STUN/TURN addresses, or empty for none                         |
| `DESYNC_DUMPS`       | on, unless `NODE_ENV=production` | Keeps chunk copies so desyncs can be diffed                                    |

In the game, **Esc → Settings** holds the controls (every key can be rebound), the volumes (master, effects, footsteps, other players, ambience), the graphics (icon style, UI pack, shadows, resolution, frame rate limit, interface size, weather effects, an FPS counter, fullscreen), and the host's game settings: PvP, day and night, item spawning, flying, and the clock. Controls, volumes and graphics are kept in your browser.

## Hosting

**On the game host** ([RyanKerstetter/Host](https://github.com/RyanKerstetter/Host), see its how-to-add guide), the game runs as it is. The host runs `npm ci`, `npm run build` and `npm start`, and sets `HOST`, `PORT`, `UDP_PORT` and `DATA_DIR`. Every push to `main` deploys.

- **One web port.** The server serves everything on `PORT`: the built page, `GET /health` (answers `ok`), the API under `/api/`, and the game connections' setup.
- **One UDP port.** All game traffic goes over `UDP_PORT`.
- **Saves** go in the `saves` folder in `DATA_DIR`. All worlds are saved when the host stops the server for an update.
- **Install scripts.** npm blocks dependencies' install scripts unless `allowScripts` in `package.json` allows them; `esbuild` and `node-datachannel` are allowed.
- **Limits.** Building stays under the host's 700 MB. The server runs in about 100 MB with a world and two players, against the host's 400 MB.
- **Old saves.** New versions must load the saves already on the host, which keeps them across updates and restarts the old version on the same files if an update fails. A change that raises the save version needs an upgrade in `app/room/src/save/upgrades/`: older saves are then brought up to date as they are read, and the file as it was is kept beside the new one.

**To try it the way the host runs it** (Git Bash):

```sh
npm ci
npm run build
HOST=127.0.0.1 PORT=3000 UDP_PORT=10001 NODE_ENV=production DATA_DIR="$(mktemp -d)" node --run start
```

Then open http://127.0.0.1:3000.

**On a machine of your own:** run `npm run build`, then `npm start`, and open TCP 9300 and UDP 10000 (or whatever `PORT` and `UDP_PORT` you set).

To bring local worlds to a server, copy their files from your saves folder into the server's.

## Pictures and sounds

**To replace an item's picture, save a PNG at its path.** Each item's path is its `icon` in `data/items/items.json`, under `res/`. The game uses the file wherever there is one and draws a stand-in where there isn't, so no code changes are needed. Square pixel art at 32 or 64 pixels looks best. The dev server picks a new file up on reload; a hosted build needs `npm run build`.

**High resolution pictures go in `res/high-res-icons/` (create it if it isn't there), at the same path as the pixel one has under `res/icons/`.** They show when **Esc → Settings → Graphics → Icon style** is High resolution; any picture without one falls back to the pixel art. The biggest an icon is ever shown is about 144 pixels (the hotbar, on a sharp screen, at the largest interface size), so 256 pixels a side is plenty: bigger files only cost download and memory.

**To replace a sound, delete its files in `res/sounds/` and put your own there under the same name.** Use `.ogg`, `.mp3` or `.wav`. The folders are only for sorting: a file is found by its name in any of them. Several numbered files make variants, picked at random:

```
res/sounds/gathering/punch-wood.ogg
res/sounds/footsteps/step-grass-1.ogg
res/sounds/footsteps/step-grass-2.ogg
```

The sound names, and how loud each is, are listed in `app/client/src/audio/sounds.ts`. The attack sounds have no files: they are generated in code as they play, unless you add a file for one.

The files that come with the game are made by `npm run sounds`, which only makes the missing ones. `npm run sounds -- door` makes every sound with "door" in its name again, and `-- all` makes every one again; both write over your own files.

## Where things are

| Folder         | What's in it                                                    |
| -------------- | --------------------------------------------------------------- |
| `data/`        | The game's numbers and recipes, as JSON: tune them here         |
| `res/`         | Item icons, sounds and the interface's pictures                 |
| `app/shared/`  | The rules both the server and the page use                      |
| `app/room/`    | One running game: the world, its creatures, commands and saving |
| `app/server/`  | The web server that runs the games                              |
| `app/client/`  | The page: the menu, the 3D view, the panels                     |
| `app/balance/` | The balance tool: a page for trying out combat numbers          |
| `tools/`       | What makes the sound files                                      |
| `tests/`       | The tests                                                       |
| `bench/`       | Benchmarks, the fuzzer and the browser checks                   |
| `docs/`        | How the game works, topic by topic                              |

## The docs

These explain how each part of the game works and why. They're written to be read before designing something new.

- [architecture.md](docs/architecture.md): how the pieces fit, the networking and its rules, saves, performance.
- [adding-content.md](docs/adding-content.md): where things go when adding items, recipes, buildings and creatures.
- [world.md](docs/world.md): the islands, what grows, day and night, the cold, camps, the dungeon and the pyramid.
- [playing.md](docs/playing.md): controls, inventory and gear, health, food, quests, armour, sleeping, rafts and sailing.
- [crafting.md](docs/crafting.md): stations, fires, metalwork, pipes and steam, the altar.
- [building.md](docs/building.md): walls, floors, doors, fences, chests and the building hammer.
- [combat.md](docs/combat.md): how attacks work, the weapons, and every monster.
- [creatures.md](docs/creatures.md): animals, pets and bees.
- [farming-fishing.md](docs/farming-fishing.md): farmland, crops, fishing and bugs.
