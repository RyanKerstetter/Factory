// The code's layers: no import cycles anywhere (type imports included), and in the shared package and the room every
// import points down the layer order below. A module's layer is its folder's, unless LAYER_OF names it (see
// docs/architecture.md, "Layers"). Dynamic imports (import('…')) are left out: they load later, on purpose.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const PACKAGES = ['shared', 'room', 'client', 'server']

// Bottom to top. A module may import from its own layer or any layer below it.
const SHARED_LAYERS = ['core', 'items', 'content', 'sim', 'rules', 'net', 'index'] as const
const ROOM_LAYERS = ['base', 'parts', 'creatures', 'commands', 'room'] as const

// Each folder's layer (paths from the package's src), and the modules that sit in a layer other than their folder's.
const SHARED_FOLDERS: Record<string, (typeof SHARED_LAYERS)[number]> = {
  core: 'core',
  items: 'items',
  buildings: 'content',
  crafting: 'content',
  creatures: 'content',
  world: 'rules',
  sim: 'sim',
  player: 'rules',
  net: 'net',
  '.': 'index',
}
const SHARED_MODULES: Record<string, (typeof SHARED_LAYERS)[number]> = {
  'buildings/kinds': 'items',
  'crafting/crucible-setup': 'items',
  'crafting/machine-data': 'items',
  'creatures/pet-kinds': 'items',
  'buildings/light': 'rules',
  'buildings/tanks': 'rules',
  'buildings/pipes': 'rules',
  'creatures/bugs': 'rules',
  'world/plants': 'content',
  'world/crops': 'content',
  'world/drops-data': 'content',
  'world/daylight': 'content',
  'world/data-keys': 'sim',
}
const ROOM_FOLDERS: Record<string, (typeof ROOM_LAYERS)[number]> = {
  creatures: 'creatures',
  'creatures/animals': 'creatures',
  'creatures/monsters': 'creatures',
  players: 'parts',
  world: 'parts',
  save: 'parts',
  buildings: 'parts',
  combat: 'parts',
  commands: 'commands',
  'game-room': 'room',
  '.': 'room',
}
const ROOM_MODULES: Record<string, (typeof ROOM_LAYERS)[number]> = {
  'creatures/mob': 'base',
  'creatures/creatures': 'base',
  'creatures/bodies': 'base',
  'creatures/steering': 'base',
  'creatures/hunting': 'base',
  'combat/effects': 'base',
  'combat/drops': 'base',
  'commands/command-context': 'parts',
  'world/dungeons': 'creatures',
  'players/digging': 'creatures',
}

type Graph = Map<string, Set<string>>

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) sourceFiles(path, out)
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(path)
  }
  return out
}

const repoPath = (path: string): string => relative(ROOT, path).split(sep).join('/')

// '@factory/<name>' and its subpaths, as each package's own exports map says.
function packageEntries(): Map<string, string> {
  const entries = new Map<string, string>()
  for (const name of PACKAGES) {
    const file = join(ROOT, 'app', name, 'package.json')
    const json = JSON.parse(readFileSync(file, 'utf8')) as { exports?: Record<string, string> }
    for (const [sub, target] of Object.entries(json.exports ?? {})) {
      entries.set(sub === '.' ? `@factory/${name}` : `@factory/${name}/${sub.slice(2)}`, repoPath(resolve(dirname(file), target)))
    }
  }
  return entries
}

function importGraph(): Graph {
  const entries = packageEntries()
  const graph: Graph = new Map()
  const files = PACKAGES.flatMap((name) => sourceFiles(join(ROOT, 'app', name, 'src')))
  for (const file of files) {
    const from = repoPath(file)
    const targets = new Set<string>()
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(/^(?:import|export)\s(?:[^;'"]*?\sfrom\s)?['"]([^'"]+)['"]/gm)) {
      const spec = match[1]
      const target = spec.startsWith('.') ? repoPath(resolve(dirname(file), spec)) : entries.get(spec)
      if (target && target.endsWith('.ts') && existsSync(join(ROOT, target))) targets.add(target)
    }
    graph.set(from, targets)
  }
  return graph
}

// Strongly connected components with more than one module, or a module importing itself (Tarjan's algorithm).
function cycles(graph: Graph): string[][] {
  let next = 0
  const index = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: string[] = []
  const onStack = new Set<string>()
  const found: string[][] = []
  const visit = (node: string): void => {
    index.set(node, next)
    low.set(node, next)
    next++
    stack.push(node)
    onStack.add(node)
    for (const to of graph.get(node) ?? []) {
      if (!index.has(to)) {
        visit(to)
        low.set(node, Math.min(low.get(node)!, low.get(to)!))
      } else if (onStack.has(to)) low.set(node, Math.min(low.get(node)!, index.get(to)!))
    }
    if (low.get(node) === index.get(node)) {
      const group: string[] = []
      let member: string
      do {
        member = stack.pop()!
        onStack.delete(member)
        group.push(member)
      } while (member !== node)
      if (group.length > 1 || graph.get(node)?.has(node)) found.push(group.sort())
    }
  }
  for (const node of graph.keys()) if (!index.has(node)) visit(node)
  return found
}

function layerOf<L extends string>(module: string, folders: Record<string, L>, modules: Record<string, L>): L | undefined {
  if (modules[module]) return modules[module]
  const folder = module.includes('/') ? module.slice(0, module.lastIndexOf('/')) : '.'
  return folders[folder]
}

function upwardImports<L extends string>(graph: Graph, pkg: string, layers: readonly L[], folders: Record<string, L>, modules: Record<string, L>): string[] {
  const base = `app/${pkg}/src/`
  const moduleOf = (path: string): string | undefined => (path.startsWith(base) ? path.slice(base.length, -'.ts'.length) : undefined)
  const problems: string[] = []
  for (const [from, targets] of graph) {
    const fromModule = moduleOf(from)
    if (fromModule === undefined) continue
    const fromLayer = layerOf(fromModule, folders, modules)
    if (fromLayer === undefined) {
      problems.push(`${fromModule} has no layer`)
      continue
    }
    for (const to of targets) {
      const toModule = moduleOf(to)
      if (toModule === undefined) continue
      const toLayer = layerOf(toModule, folders, modules)
      if (toLayer !== undefined && layers.indexOf(toLayer) > layers.indexOf(fromLayer)) {
        problems.push(`${fromModule} (${fromLayer}) imports ${toModule} (${toLayer})`)
      }
    }
  }
  return problems.sort()
}

const graph = importGraph()

test('no module imports itself back through others, type imports included', () => {
  const found = cycles(graph).map((group) => group.map((path) => path.replace(/^app\//, '')).join(' -> '))
  assert.deepEqual(found, [], `import cycles:\n${found.join('\n')}`)
})

test("the shared package's imports point down its layers", () => {
  const problems = upwardImports(graph, 'shared', SHARED_LAYERS, SHARED_FOLDERS, SHARED_MODULES)
  assert.deepEqual(problems, [], problems.join('\n'))
})

test("the room's imports point down its layers", () => {
  const problems = upwardImports(graph, 'room', ROOM_LAYERS, ROOM_FOLDERS, ROOM_MODULES)
  assert.deepEqual(problems, [], problems.join('\n'))
})
