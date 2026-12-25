// What a page is told of a creature it already knew on the last tick (an animal, a monster, a pet or a bug: see their
// infos in protocol.ts): only the fields of its info that have changed since, each with its new value, or null for one
// it no longer has (one that is only there sometimes, as an animal's `angry`). An info is plain data: numbers, text,
// true and false, and lists and records of them, with a field it does not have left out (never undefined on the wire).
export type InfoChange<I> = { [K in keyof I]?: I[K] | null }

// Whether two pieces of plain data are the same.
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const list = b as unknown[]
    if (a.length !== list.length) return false
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], list[i])) return false
    return true
  }
  const one = a as Record<string, unknown>
  const other = b as Record<string, unknown>
  const keys = Object.keys(one)
  if (keys.length !== Object.keys(other).length) return false
  for (const key of keys) if (!(key in other) || !sameValue(one[key], other[key])) return false
  return true
}

// A copy of plain data, as it is now (so it stays so, whatever is done later to what it was copied from).
export function copyValue<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value
  if (Array.isArray(value)) return value.map(copyValue) as T
  const copy: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(value)) copy[key] = copyValue(field)
  return copy as T
}

// What changed from one info to the next, or undefined if nothing did. (A field that is undefined counts as one it does
// not have.)
export function infoChange<I extends object>(before: I, after: I): InfoChange<I> | undefined {
  const was = before as Record<string, unknown>
  const now = after as Record<string, unknown>
  let change: Record<string, unknown> | undefined
  for (const key of Object.keys(now)) {
    const value = now[key]
    if (value === undefined) continue
    if (!sameValue(was[key], value)) (change ??= {})[key] = value
  }
  for (const key of Object.keys(was)) {
    if (was[key] !== undefined && now[key] === undefined) (change ??= {})[key] = null
  }
  return change as InfoChange<I> | undefined
}

// An info with a change made to it: a new info (the one before is left as it was), so whoever kept the one before can
// still tell what has changed.
export function withChange<I extends object>(before: I, change: InfoChange<I>): I {
  const after: Record<string, unknown> = { ...(before as Record<string, unknown>) }
  for (const [key, value] of Object.entries(change)) {
    if (value === null) delete after[key]
    else after[key] = value
  }
  return after as I
}
