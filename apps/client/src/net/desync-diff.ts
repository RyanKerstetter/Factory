import { chunkCoords, runningFieldsOf, type ChunkSnapshot, type EntityState, type LinkState } from '@factory/shared'

// What differs between the page's copy of a chunk and the server's at the same tick, one line for each difference,
// for the console in a development build when a chunk's hash does not match. (Not the running numbers of a building
// the server alone runs, which a page only draws on, and which differ: see `server` in sim/entity.ts.)
export function diffChunkSnapshots(local: ChunkSnapshot, server: ChunkSnapshot): string[] {
  const lines: string[] = []
  for (const [id, mine, theirs] of pairedById(local.entities, server.entities, (entity) => entity.id)) {
    if (!mine) lines.push(`building ${id} (${describe(theirs!)}) is missing here`)
    else if (!theirs) lines.push(`building ${id} (${describe(mine)}) is here but not on the server`)
    else {
      const running = runningFieldsOf(mine.kind)
      for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
        if (running.includes(key)) continue
        const a = JSON.stringify((mine as Record<string, unknown>)[key])
        const b = JSON.stringify((theirs as Record<string, unknown>)[key])
        if (a !== b) lines.push(`building ${id} (${describe(mine)}) ${key}: here ${a}, server ${b}`)
      }
    }
  }
  for (const [id, mine, theirs] of pairedById(local.links, server.links, (link) => link.id)) {
    if (!mine) lines.push(`link ${id} ${describeLink(theirs!)} is missing here`)
    else if (!theirs) lines.push(`link ${id} ${describeLink(mine)} is here but not on the server`)
    else if (JSON.stringify({ ...mine, blocked: false }) !== JSON.stringify({ ...theirs, blocked: false })) {
      lines.push(`link ${id}: here ${describeLink(mine)}, server ${describeLink(theirs)}`)
    }
  }
  for (const [id, mine, theirs] of pairedById(local.drops ?? [], server.drops ?? [], (drop) => drop.id)) {
    const a = JSON.stringify(mine ?? null)
    const b = JSON.stringify(theirs ?? null)
    if (a !== b) lines.push(`item on the ground ${id}: here ${a}, server ${b}`)
  }
  return lines
}

// The chunks this page has found out of step with the server, said in the console; and, in a development build
// (`keep`), this page's copies of the last few, to compare with the server's copy when it sends it (see `onDump` in
// factory-mirror.ts), the differences going to the console too.
export class DesyncDumps {
  private readonly kept = new Map<string, ChunkSnapshot>()

  constructor(private readonly keep: boolean) {}

  found(report: { chunk: number; tick: number }, snapshot: ChunkSnapshot): void {
    const { cx, cy } = chunkCoords(report.chunk)
    console.warn(`Chunk ${cx},${cy} differs from the server's at tick ${report.tick}; it is being sent again.`)
    if (!this.keep) return
    this.kept.set(`${report.chunk}@${report.tick}`, snapshot)
    if (this.kept.size > 8) this.kept.delete(this.kept.keys().next().value!)
  }

  // The server's copy of a chunk this page found out of step (null if it had none to send).
  compare(chunk: number, tick: number, server: ChunkSnapshot | null): void {
    const mine = this.kept.get(`${chunk}@${tick}`)
    const { cx, cy } = chunkCoords(chunk)
    if (!mine || !server) {
      console.info(`Chunk ${cx},${cy} at tick ${tick}: there is no copy from ${mine ? 'the server' : 'this page'} to compare.`)
      return
    }
    const lines = diffChunkSnapshots(mine, server)
    console.groupCollapsed(`Desync in chunk ${cx},${cy} at tick ${tick}: ${lines.length} difference(s)`)
    for (const line of lines) console.log(line)
    console.log('this page:', mine)
    console.log('server:', server)
    console.groupEnd()
  }
}

// Every ID on either side, in order, with what each side has under it (undefined where it has nothing).
function* pairedById<T>(mine: readonly T[], theirs: readonly T[], idOf: (thing: T) => number): Generator<[number, T | undefined, T | undefined]> {
  const here = new Map(mine.map((thing) => [idOf(thing), thing]))
  const there = new Map(theirs.map((thing) => [idOf(thing), thing]))
  for (const id of [...new Set([...here.keys(), ...there.keys()])].sort((a, b) => a - b)) yield [id, here.get(id), there.get(id)]
}

function describe(entity: EntityState): string {
  return `${entity.kind} at ${entity.x},${entity.y}`
}

function describeLink(link: LinkState): string {
  return `${link.from} → ${link.to}`
}
