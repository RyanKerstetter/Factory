import { TPS } from '../core/constants.ts'

// The dungeons: an ice crypt deep in the mountains' snow (its way in is a landmark of the terrain, see `dungeonEntrance`
// in terrain.ts), fought through room by room to the frost lich's hall; and a pyramid in the desert (`pyramidSite` in
// terrain.ts), fought through to the golem's square hall. They are instanced: whoever goes in gets a copy of their own
// (or joins the copy of that dungeon someone is already in), so each copy is fought through from the start, and is
// cleared away once nobody is in it.
//
// The copies are laid out side by side in a far corner of the world, further out at sea than anyone could sail
// (DUNGEON_ORIGIN, near the world's edge: see WORLD_RADIUS_CHUNKS): for each kind of dungeon (DUNGEON_KINDS, in order,
// left to right), a grid of DUNGEON_GRID by DUNGEON_GRID slots DUNGEON_SPACING tiles apart, each copy in the middle of
// its slot, far enough from the next that a page in one is never sent what is in another), where nobody can walk to:
// players only get there through the way in, and back through the stairs out. Each copy of a kind is the same layout,
// below. Like the rest of the ground, it is worked out from the tile alone, the same on the server and every page: its
// floor can be walked on, and its walls (and the solid rock round them) cannot.

export type DungeonKind = 'crypt' | 'pyramid'
export const DUNGEON_KINDS: readonly DungeonKind[] = ['crypt', 'pyramid']

// The layouts, drawn by hand (edit them to change the dungeons). From the stairs at the bottom, the way goes through
// every room in turn, then through the door to the boss's rooms. Each room's guards stand in it, and the rooms are far
// enough apart that no guard notices a player in another room (a monster notices within its `aggroRadius`, see
// its file in data/mobs; tests/dungeon.test.ts checks it).
//
//   '#' rock                     '.' floor
//   'S' where a player arrives   'E' the stairs out
//   the guards, by the layout's own letters (see `guards` in PLANS): in the crypt 'k' a skeleton and 'a' a skeleton
//   archer; in the pyramid 'm' a mummy and 'e' a dust elemental
//   'x' spikes in the floor      '<' '>' '^' 'v' spikes in a wall, shooting that way across the floor beside it
//   'D' the door to the boss's rooms: shut until every guard in the copy is dead (see dungeons.ts)
//   ',' the waiting room          '=' the line across the mouth of the boss's hall: whoever crosses it starts the fight
//   'W' a sandstone wall across the way (floor under it), which only a bronze pickaxe breaks, put up again in every
//       fresh copy (see dungeons.ts); in the pyramid, three thick across every way between two rooms
//
// The boss's hall itself, above all this, is made by `roundHall` (the frost lich's, a great round chamber) or
// `squareHall` (the golem's), with the boss ('M') in its middle, and set into the wall at the top, a second way out
// ('X'), so nobody has to walk all the way back: sealed until the boss falls (see dungeons.ts). Rows shorter than the
// longest are filled out with rock.
export const BOSS_HALL_RADIUS = 11.4
const CRYPT_BELOW_HALL = [
  '############################===###########################',
  '############################,,,###########################',
  '#########################,,,,,,,,,########################',
  '#########################,,,,,,,,,########################',
  '#########################,,,,,,,,,########################',
  '#########################,,,,,,,,,########################',
  '#########################,,,,,,,,,########################',
  '#############################D############################',
  '############################...###########################',
  '############################...###########################',
  '############################...###########################',
  '####################...................###################',
  '####################.....a.......a.....###################',
  '####################........xxx........###################',
  '####################.##.............##.###################',
  '####################.##....k........##.###################',
  '####################...........k.......###################',
  '####################...................###################',
  '####################...................###################',
  '####################...................###################',
  '#######################...################################',
  '#######################...################################',
  '#######################...################################',
  '#######################...################################',
  '#######################xxx################################',
  '#######################...################################',
  '#######################...################################',
  '######################>...################################',
  '#######################...################################',
  '#######################...################################',
  '#######################...################################',
  '#################...................######################',
  '#################....a........a.....######################',
  '#################...................######################',
  '#################........k..........######################',
  '#################...................######################',
  '#################.xx................######################',
  '#################...................######################',
  '###############################...########################',
  '###############################...########################',
  '###############################...########################',
  '###############################...########################',
  '###############################...########################',
  '###############################...########################',
  '###############################...########################',
  '###############################...########################',
  '##########################...................#############',
  '##########################...................#############',
  '##########################....k.......k......#############',
  '##########################...................#############',
  '##########################...................#############',
  '##########################........k..........#############',
  '##########################................xx.#############',
  '##########################................xx.#############',
  '#########################################...##############',
  '#########################################xxx##############',
  '#########################################...##############',
  '#########################################...##############',
  '#######################################........###########',
  '#######################################...S....###########',
  '#######################################........###########',
  '#######################################...E....###########',
  '##########################################################',
]

// The pyramid: sandstone halls, from the way in at the bottom through the first room, the mummies' gallery and the
// chamber of the elementals (each big, with pillars and short walls to fight round, and five or six mummies and three
// or four dust elementals in it), every way between two of them walled off with sandstone three thick, to the door,
// the waiting room and the golem's square hall (PYRAMID_HALL_SIDE tiles of floor a side).
export const PYRAMID_HALL_SIDE = 21
const PYRAMID_BELOW_HALL = [
  '############################===###########################',
  '############################,,,###########################',
  '########################,,,,,,,,,,,#######################',
  '########################,,,,,,,,,,,#######################',
  '########################,,,,,,,,,,,#######################',
  '########################,,,,,,,,,,,#######################',
  '#############################D############################',
  '############################...###########################',
  '############################...###########################',
  '############################...###########################',
  '############...................................###########',
  '############...................................###########',
  '############........e.....m......m....e........###########',
  '############....##.......................##....###########',
  '############....##...........e.....#.....##....###########',
  '############.......................#...........###########',
  '############...........#...........#...........###########',
  '############..m........#...........#........m..###########',
  '############...........#.....e.....#...........###########',
  '############...........#.......................###########',
  '############....##.....#.................##....###########',
  '############....##.......................##....###########',
  '############........m......#####......m........###########',
  '############...................................###########',
  '############...................................###########',
  '########################################...###############',
  '########################################...###############',
  '########################################...###############',
  '########################################...###############',
  '########################################WWW###############',
  '########################################WWW###############',
  '########################################WWW###############',
  '########################################...###############',
  '########################################...###############',
  '########################################...###############',
  '########################################...###############',
  '########################################...###############',
  '##########...................................#############',
  '##########...................................#############',
  '##########..........m.....#.....m............#############',
  '##########....##..........#...........e......#############',
  '##########....##..........#..................#############',
  '##########................#..................#############',
  '##########..........................####.....#############',
  '##########..m......###.e.....................#############',
  '##########......................e............#############',
  '##########................#..................#############',
  '##########....##..........#.............m....#############',
  '##########....##..........#..................#############',
  '##########...........m....#....m.............#############',
  '##########...................................#############',
  '##########...................................#############',
  '##############...#########################################',
  '##############...#########################################',
  '##############...#########################################',
  '##############...#########################################',
  '##############WWW#########################################',
  '##############WWW#########################################',
  '##############WWW#########################################',
  '##############...#########################################',
  '##############...#########################################',
  '##############...#########################################',
  '##############...#########################################',
  '##############...#########################################',
  '######...................................#################',
  '######...................................#################',
  '######........m.........m................#################',
  '######....##.....................##......#################',
  '######....##..................e..##......#################',
  '######...................................#################',
  '######............######.............m...#################',
  '######..m................................#################',
  '######......................#............#################',
  '######...............e......#............#################',
  '######....##................#....##......#################',
  '######....##................#....##......#################',
  '######...........m.............e.........#################',
  '######...................................#################',
  '######...................................#################',
  '########################...###############################',
  '########################...###############################',
  '########################WWW###############################',
  '########################WWW###############################',
  '########################WWW###############################',
  '########################...###############################',
  '########################...###############################',
  '########################...###############################',
  '###################.............##########################',
  '###################......S......##########################',
  '###################.............##########################',
  '###################......E......##########################',
  '###################.............##########################',
  '##########################################################',
]

// A hall over the rooms below it (`below`), its middle over the middle of their line ('='), its bottom open onto the
// line, the boss ('M') in its middle and the way out ('X') cut into the wall at its very top (a notch of floor in the
// rock, the stairs going up into it), just left of the middle. `inside` says which tiles are its floor, from its middle
// (x, y: tiles, in its own rows).
function hall(below: readonly string[], rows: number, middleY: number, inside: (x: number, y: number) => boolean): string[] {
  const width = below[0].length
  const middleX = below[0].indexOf('=') + 1
  const made: string[] = []
  for (let y = 0; y < rows; y++) {
    let row = ''
    for (let x = 0; x < width; x++) row += y > 0 && inside(x - middleX, y - middleY) ? '.' : '#'
    made.push(row)
  }
  const set = (x: number, y: number, mark: string): void => {
    made[y] = made[y].slice(0, x) + mark + made[y].slice(x + 1)
  }
  set(middleX, Math.round(middleY), 'M')
  const top = made.findIndex((row) => row[middleX] === '.')
  set(middleX - 1, top - 1, 'X')
  for (let x = middleX - 1; x <= middleX + 1; x++) set(x, rows - 1, '.')
  return made
}

// The frost lich's: a disc of floor BOSS_HALL_RADIUS tiles round its middle.
function roundHall(below: readonly string[], radius: number): string[] {
  const rows = Math.ceil(radius * 2) + 2
  return hall(below, rows, rows - 1 - radius, (dx, dy) => dx * dx + dy * dy <= radius * radius)
}

// The golem's: a square of floor `side` tiles a side (an odd number, so it has a middle tile), with a wall a tile thick
// between it and the line.
function squareHall(below: readonly string[], side: number): string[] {
  const half = Math.floor(side / 2)
  return hall(below, side + 3, 2 + half, (dx, dy) => Math.abs(dx) <= half && Math.abs(dy) <= half)
}

type Point = { x: number; y: number }
export type DungeonPart = 'floor' | 'wall' | 'void'
// A guard's post in a layout, the kind of monster that keeps it, and its room (guards are in one room if they stand within
// ROOM_SPAN tiles of each other, or of another guard in it: a guard woken wakes every other in its room, see the
// server's monsters.ts).
export type DungeonPost = Readonly<Point & { monster: string; room: number }>
const ROOM_SPAN = 14
// Where things are in a copy of a dungeon, in tiles from its top left corner. `line` is the row of the line across the
// mouth of the boss's hall; `boss` the kind of monster in its middle; `posts` the guards'; `walls` the sandstone walls
// that only a bronze pickaxe breaks ('W').
export type DungeonLayout = Readonly<{
  kind: DungeonKind
  width: number
  height: number
  start: Point
  exit: Point
  hallExit: Point
  boss: Point
  bossKind: string
  door: Point
  line: number
  posts: readonly DungeonPost[]
  walls: readonly Point[]
}>

// The spike traps (see dungeons.ts): each one some tiles of floor (in a copy, from its top left corner), all of which
// go off together when a player steps on any of them; spikes in a wall (`wall`, those tiles, and `dir` the way they
// shoot) cover the floor beside it, up to WALL_SPIKE_REACH tiles across. Spikes in the floor next to each other are one
// trap, and so are spikes side by side in a wall shooting the same way. Only the crypt has any (DUNGEON_TRAPS).
export type DungeonTrap = { tiles: readonly Point[]; wall?: { tiles: readonly Point[]; dir: Point } }

// Spikes in a wall, by the way they shoot.
const WALL_SPIKES: Readonly<Record<string, Point>> = { '<': { x: -1, y: 0 }, '>': { x: 1, y: 0 }, '^': { x: 0, y: -1 }, v: { x: 0, y: 1 } }
// How far across the floor spikes from a wall reach, in tiles.
const WALL_SPIKE_REACH = 3

function isRock(mark: string): boolean {
  return mark === '#' || WALL_SPIKES[mark] !== undefined
}

// A dungeon worked out from its rows: its layout; each tile, floor, rock beside floor (a wall, drawn as one) or rock
// further in (solid, and dark); its traps, and which trap each tile is part of (its floor, or the wall it shoots from),
// by its index; -1 for none.
type Plan = {
  layout: DungeonLayout
  rows: readonly string[]
  width: number
  height: number
  parts: readonly DungeonPart[]
  traps: readonly DungeonTrap[]
  trapAt: Int16Array
}

function plan(kind: DungeonKind, rows: readonly string[], guards: Readonly<Record<string, string>>, bossKind: string): Plan {
  const width = Math.max(...rows.map((row) => row.length))
  const height = rows.length
  const cell = (x: number, y: number): string => rows[y]?.[x] ?? '#'
  const find = (mark: string): Point[] => {
    const found: Point[] = []
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (cell(x, y) === mark) found.push({ x, y })
    return found
  }
  const parts: DungeonPart[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isRock(cell(x, y))) {
        parts.push('floor')
        continue
      }
      let wall = false
      for (let oy = -1; oy <= 1 && !wall; oy++) {
        for (let ox = -1; ox <= 1 && !wall; ox++) {
          if (x + ox >= 0 && y + oy >= 0 && x + ox < width && y + oy < height && !isRock(cell(x + ox, y + oy))) wall = true
        }
      }
      parts.push(wall ? 'wall' : 'void')
    }
  }
  const found: Array<Point & { monster: string }> = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const monster = guards[cell(x, y)]
      if (monster) found.push({ x, y, monster })
    }
  }
  // The rooms: guards near each other, chained together, numbered in the order they are first come to.
  const roomOf = found.map((_, i) => i)
  const root = (i: number): number => (roomOf[i] === i ? i : (roomOf[i] = root(roomOf[i])))
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) if (Math.hypot(found[i].x - found[j].x, found[i].y - found[j].y) < ROOM_SPAN) roomOf[root(i)] = root(j)
  }
  const numbers = new Map<number, number>()
  const posts: DungeonPost[] = found.map((post, i) => {
    if (!numbers.has(root(i))) numbers.set(root(i), numbers.size)
    return { ...post, room: numbers.get(root(i))! }
  })
  const traps = findTraps(cell, width, height)
  const trapAt = new Int16Array(width * height).fill(-1)
  traps.forEach((trap, index) => {
    for (const tile of [...trap.tiles, ...(trap.wall?.tiles ?? [])]) trapAt[tile.y * width + tile.x] = index
  })
  const layout: DungeonLayout = {
    kind,
    width,
    height,
    start: find('S')[0],
    exit: find('E')[0],
    hallExit: find('X')[0],
    boss: find('M')[0],
    bossKind,
    door: find('D')[0],
    line: find('=')[0].y,
    posts,
    walls: find('W'),
  }
  return { layout, rows, width, height, parts, traps, trapAt }
}

function findTraps(cell: (x: number, y: number) => string, width: number, height: number): DungeonTrap[] {
  const traps: DungeonTrap[] = []
  const done = new Set<number>()
  // Tiles of the same mark joined side by side.
  const group = (x: number, y: number, mark: string): Point[] => {
    const tiles: Point[] = []
    const queue: Point[] = [{ x, y }]
    done.add(y * width + x)
    while (queue.length > 0) {
      const at = queue.shift()!
      tiles.push(at)
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = at.x + dx
        const ny = at.y + dy
        if (cell(nx, ny) !== mark || done.has(ny * width + nx)) continue
        done.add(ny * width + nx)
        queue.push({ x: nx, y: ny })
      }
    }
    return tiles.sort((a, b) => a.y - b.y || a.x - b.x)
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const mark = cell(x, y)
      if (done.has(y * width + x)) continue
      if (mark === 'x') traps.push({ tiles: group(x, y, mark) })
      const dir = WALL_SPIKES[mark]
      if (!dir) continue
      const wall = group(x, y, mark)
      const tiles: Point[] = []
      for (const from of wall) {
        for (let step = 1; step <= WALL_SPIKE_REACH; step++) {
          const tx = from.x + dir.x * step
          const ty = from.y + dir.y * step
          if (isRock(cell(tx, ty))) break
          tiles.push({ x: tx, y: ty })
        }
      }
      traps.push({ tiles, wall: { tiles: wall, dir } })
    }
  }
  return traps
}

// Each kind of dungeon: its rows (its hall over the rest), what guards it (by their letters), and its boss.
const PLANS: Readonly<Record<DungeonKind, Plan>> = {
  crypt: plan('crypt', [...roundHall(CRYPT_BELOW_HALL, BOSS_HALL_RADIUS), ...CRYPT_BELOW_HALL], { k: 'skeleton', a: 'skeleton-archer' }, 'frost-lich'),
  pyramid: plan('pyramid', [...squareHall(PYRAMID_BELOW_HALL, PYRAMID_HALL_SIDE), ...PYRAMID_BELOW_HALL], { m: 'mummy', e: 'dust-elemental' }, 'golem'),
}
export const DUNGEON_LAYOUTS: Readonly<Record<DungeonKind, DungeonLayout>> = { crypt: PLANS.crypt.layout, pyramid: PLANS.pyramid.layout }
// The ice crypt's layout, and the pyramid's.
export const DUNGEON_LAYOUT = PLANS.crypt.layout
export const PYRAMID_LAYOUT = PLANS.pyramid.layout
// The ice crypt's spike traps (the pyramid has none).
export const DUNGEON_TRAPS: readonly DungeonTrap[] = PLANS.crypt.traps

// Where the copies are: the top left tile of the first kind's slot 0, how far apart the slots are, and how many there
// are each way for each kind.
export const DUNGEON_ORIGIN: Readonly<Point> = { x: -31_000, y: -31_000 }
export const DUNGEON_SPACING = 128
export const DUNGEON_GRID = 3
// How far round the dungeons' corner the ground is drawn as solid rock, so the sea is never seen from inside.
export const DUNGEON_DARK_PAD = 48
// The slots of one kind (each kind's are numbered on from the last kind's: the crypt's 0 to 8, the pyramid's 9 to 17),
// and of all of them.
export const DUNGEON_SLOTS_PER_KIND = DUNGEON_GRID * DUNGEON_GRID
export const DUNGEON_SLOTS = DUNGEON_SLOTS_PER_KIND * DUNGEON_KINDS.length
// The air inside the ice crypt, in °C: a crypt of ice, colder even than the mountains' heart outside. (The pyramid's is
// the desert's: see airTemperatureAt in terrain.ts.)
export const DUNGEON_AIR = -40
// The air in the frost lich's rooms while it is fought: BOSS_AIR (°C) as the fight starts, a degree colder every
// BOSS_COLD_EVERY ticks (see the server's Dungeons.airAt).
export const BOSS_AIR = -40
export const BOSS_COLD_EVERY = 6 * TPS

// The kind of dungeon a slot is a copy of; and the slots of a kind.
export function dungeonKindOf(slot: number): DungeonKind {
  return DUNGEON_KINDS[Math.floor(slot / DUNGEON_SLOTS_PER_KIND)]
}
export function dungeonSlotsOf(kind: DungeonKind): number[] {
  const first = DUNGEON_KINDS.indexOf(kind) * DUNGEON_SLOTS_PER_KIND
  return Array.from({ length: DUNGEON_SLOTS_PER_KIND }, (_, i) => first + i)
}

// The layout of a slot's copy.
export function dungeonLayoutOf(slot: number): DungeonLayout {
  return PLANS[dungeonKindOf(slot)].layout
}

// The slot a tile is in, if it is in the dungeons' corner of the world.
export function dungeonSlotAt(x: number, y: number): number | undefined {
  const sx = Math.floor((x - DUNGEON_ORIGIN.x) / DUNGEON_SPACING)
  const sy = Math.floor((y - DUNGEON_ORIGIN.y) / DUNGEON_SPACING)
  if (sx < 0 || sy < 0 || sx >= DUNGEON_GRID * DUNGEON_KINDS.length || sy >= DUNGEON_GRID) return undefined
  return Math.floor(sx / DUNGEON_GRID) * DUNGEON_SLOTS_PER_KIND + sy * DUNGEON_GRID + (sx % DUNGEON_GRID)
}

export function isInDungeons(x: number, y: number): boolean {
  return dungeonSlotAt(x, y) !== undefined
}

// The kind of dungeon a tile is in, if it is in one.
export function dungeonKindAt(x: number, y: number): DungeonKind | undefined {
  const slot = dungeonSlotAt(x, y)
  return slot === undefined ? undefined : dungeonKindOf(slot)
}

// The top left tile of a slot's copy (worked out once a slot: walking and drawing ask for it all the time), and the plan
// of it.
const PLAN_OF: readonly Plan[] = Array.from({ length: DUNGEON_SLOTS }, (_, slot) => PLANS[dungeonKindOf(slot)])
const CORNERS: ReadonlyArray<Readonly<Point>> = Array.from({ length: DUNGEON_SLOTS }, (_, slot) => {
  const kind = Math.floor(slot / DUNGEON_SLOTS_PER_KIND)
  const local = slot % DUNGEON_SLOTS_PER_KIND
  const { width, height } = PLAN_OF[slot]
  const margin = Math.floor((DUNGEON_SPACING - Math.max(width, height)) / 2)
  return {
    x: DUNGEON_ORIGIN.x + (kind * DUNGEON_GRID + (local % DUNGEON_GRID)) * DUNGEON_SPACING + margin,
    y: DUNGEON_ORIGIN.y + Math.floor(local / DUNGEON_GRID) * DUNGEON_SPACING + margin,
  }
})
export function dungeonCorner(slot: number): Readonly<Point> {
  return CORNERS[slot]
}

// Where a tile is in its copy (from the copy's top left corner), if it is in one, and the plan of that copy.
function local(x: number, y: number): (Point & { slot: number; plan: Plan }) | undefined {
  const slot = dungeonSlotAt(x, y)
  if (slot === undefined) return undefined
  const corner = CORNERS[slot]
  const lx = x - corner.x
  const ly = y - corner.y
  const at = PLAN_OF[slot]
  return lx >= 0 && ly >= 0 && lx < at.width && ly < at.height ? { x: lx, y: ly, slot, plan: at } : undefined
}

function cellOf(at: Plan, x: number, y: number): string {
  return at.rows[y]?.[x] ?? '#'
}

// The trap a tile is part of (its floor, or the wall its spikes shoot from), by its index in DUNGEON_TRAPS (only the
// crypt has traps).
export function dungeonTrapAt(x: number, y: number): number | undefined {
  const at = local(x, y)
  const index = at && at.plan === PLANS.crypt ? at.plan.trapAt[at.y * at.plan.width + at.x] : -1
  return index >= 0 ? index : undefined
}

// What is marked on a tile of floor, for drawing it: the line across the hall's mouth, the waiting room, or nothing.
export function dungeonMarkAt(x: number, y: number): 'line' | 'waiting' | undefined {
  const at = local(x, y)
  const mark = at ? cellOf(at.plan, at.x, at.y) : '#'
  return mark === '=' ? 'line' : mark === ',' ? 'waiting' : undefined
}

// Whether a tile of a copy is in its boss's hall (the floor above the line), or anywhere in the boss's rooms (the hall,
// the line, and the waiting room).
export function inBossHall(slot: number, x: number, y: number): boolean {
  const corner = CORNERS[slot]
  const at = PLAN_OF[slot]
  const lx = x - corner.x
  const ly = y - corner.y
  return lx >= 0 && lx < at.width && ly >= 0 && ly < at.layout.line && !isRock(cellOf(at, lx, ly))
}
export function inBossRooms(slot: number, x: number, y: number): boolean {
  const corner = CORNERS[slot]
  const mark = cellOf(PLAN_OF[slot], x - corner.x, y - corner.y)
  return mark === '=' || mark === ',' || inBossHall(slot, x, y)
}

// Whether a tile is drawn as the dungeons' rock: in their corner, or within DUNGEON_DARK_PAD tiles of it.
export function inDungeonDark(x: number, y: number): boolean {
  return (
    x >= DUNGEON_ORIGIN.x - DUNGEON_DARK_PAD &&
    y >= DUNGEON_ORIGIN.y - DUNGEON_DARK_PAD &&
    x < DUNGEON_ORIGIN.x + DUNGEON_GRID * DUNGEON_KINDS.length * DUNGEON_SPACING + DUNGEON_DARK_PAD &&
    y < DUNGEON_ORIGIN.y + DUNGEON_GRID * DUNGEON_SPACING + DUNGEON_DARK_PAD
  )
}

// What a tile of the dungeons' corner is (undefined outside it): floor, wall, or solid rock (all of a slot outside its
// copy's layout is rock).
export function dungeonPartAt(x: number, y: number): DungeonPart | undefined {
  const slot = dungeonSlotAt(x, y)
  if (slot === undefined) return undefined
  const corner = CORNERS[slot]
  const at = PLAN_OF[slot]
  const lx = x - corner.x
  const ly = y - corner.y
  if (lx < 0 || ly < 0 || lx >= at.width || ly >= at.height) return 'void'
  return at.parts[ly * at.width + lx]
}

// Whether a tile of the dungeons cannot be walked into (wall or rock). False outside them.
export function dungeonBlocks(x: number, y: number): boolean {
  const part = dungeonPartAt(x, y)
  return part !== undefined && part !== 'floor'
}

// A point of a slot's layout, as a world tile.
export function dungeonTile(slot: number, at: Point): Point {
  const corner = CORNERS[slot]
  return { x: corner.x + at.x, y: corner.y + at.y }
}
