// Numbers changed in a JSON file's own text, and nothing else: the data files are laid out by hand (an item to a line,
// an attack to a line), so the balance tool's export puts each edited number where the old one was and leaves every
// other character as it is.
//
// A number's path is the keys and list places down to it, joined by "/" ("club/attacks/0/damage"; in a creature's own
// file, "attack/throw/damage"). A number the file leaves out (a set with no heal on hit) can be given too, where the
// object it would be in is: it goes in at the end of that object, on the line the object ends on.

// Where a number is in the text: from `start` up to (not including) `end`.
export type Span = { start: number; end: number }

// Every number in a JSON text, by its path.
export function numberSpans(text: string): Map<string, Span> {
  return scan(text).numbers
}

// Every object in a JSON text (the whole of it, from its "{" to just past its "}"), by its path ("" for the file's
// own).
export function objectSpans(text: string): Map<string, Span> {
  return scan(text).objects
}

// Whether a number can go in at a path the text has nothing at: the object it would be in is there.
export function canAddNumber(text: string, path: string): boolean {
  const { objects, paths } = scan(text)
  return !paths.has(path) && objects.has(parentOf(path))
}

// The path of what something is in ("" for what is at the top).
const parentOf = (path: string): string => path.split('/').slice(0, -1).join('/')

// Where everything is in a JSON text: its numbers and objects, and the path of every value.
function scan(text: string): { numbers: Map<string, Span>; objects: Map<string, Span>; paths: Set<string> } {
  const spans = new Map<string, Span>()
  const objects = new Map<string, Span>()
  const paths = new Set<string>()
  let at = 0
  const fail = (what: string): never => {
    const before = text.slice(0, at).split('\n')
    throw new Error(`Not JSON: ${what} at line ${before.length}, column ${before.at(-1)!.length + 1}`)
  }
  const space = (): void => {
    while (at < text.length && /\s/.test(text[at])) at++
  }
  const string = (): string => {
    if (text[at] !== '"') fail('a string expected')
    const start = at
    at++
    while (at < text.length && text[at] !== '"') at += text[at] === '\\' ? 2 : 1
    if (at >= text.length) fail('an unclosed string')
    at++
    return JSON.parse(text.slice(start, at)) as string
  }
  const value = (path: string[]): void => {
    space()
    paths.add(path.join('/'))
    const c = text[at]
    if (c === '{') {
      const start = at
      at++
      space()
      if (text[at] === '}') {
        at++
        objects.set(path.join('/'), { start, end: at })
        return
      }
      for (;;) {
        space()
        const key = string()
        space()
        if (text[at] !== ':') fail('":" expected')
        at++
        value([...path, key])
        space()
        if (text[at] === ',') at++
        else if (text[at] === '}') {
          at++
          objects.set(path.join('/'), { start, end: at })
          return
        } else fail('"," or "}" expected')
      }
    }
    if (c === '[') {
      at++
      space()
      if (text[at] === ']') {
        at++
        return
      }
      for (let i = 0; ; i++) {
        value([...path, String(i)])
        space()
        if (text[at] === ',') at++
        else if (text[at] === ']') {
          at++
          return
        } else fail('"," or "]" expected')
      }
    }
    if (c === '"') {
      string()
      return
    }
    const word = /^(?:true|false|null)/.exec(text.slice(at, at + 5))
    if (word) {
      at += word[0].length
      return
    }
    const number = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(at))
    if (!number) return fail('a value expected')
    spans.set(path.join('/'), { start: at, end: at + number[0].length })
    at += number[0].length
  }
  value([])
  space()
  if (at < text.length) fail('more after the end')
  return { numbers: spans, objects, paths }
}

// The text with the number at each path of `edits` put in place of the one there, or, where the file has nothing at
// that path, added at the end of the object it goes in (`, "key": 2`, after the object's last value, so on the line it
// ends on). A path with something other than a number at it, or with no object for it to go in, throws.
export function withNumbers(text: string, edits: ReadonlyMap<string, number>): string {
  const { numbers, objects, paths } = scan(text)
  const changes: Array<{ at: number; end: number; text: string }> = []
  const added = new Map<string, string[]>()
  for (const [path, value] of edits) {
    const span = numbers.get(path)
    // A number put back as it was keeps the way it is written ("1.0" stays "1.0").
    if (span) {
      if (Number(text.slice(span.start, span.end)) !== value) changes.push({ at: span.start, end: span.end, text: formatNumber(value) })
      continue
    }
    const parent = parentOf(path)
    if (paths.has(path) || !objects.has(parent)) throw new Error(`No number at "${path}", nor an object for one`)
    const pairs = added.get(parent) ?? []
    pairs.push(`${JSON.stringify(path.split('/').at(-1))}: ${formatNumber(value)}`)
    added.set(parent, pairs)
  }
  for (const [parent, pairs] of added) {
    const object = objects.get(parent)!
    // Just past its last value, or inside the braces of an empty one.
    let last = object.end - 2
    while (/\s/.test(text[last])) last--
    changes.push(
      text[last] === '{'
        ? { at: last + 1, end: object.end - 1, text: ` ${pairs.join(', ')} ` }
        : { at: last + 1, end: last + 1, text: `, ${pairs.join(', ')}` },
    )
  }
  // From the end back, so each change leaves the places of those before it as they were (one added just past a number
  // changed goes in first).
  changes.sort((a, b) => b.at - a.at || b.end - a.end)
  let out = text
  for (const change of changes) out = out.slice(0, change.at) + change.text + out.slice(change.end)
  return out
}

// A number as short as it reads: to 6 places at most (so 0.1 + 0.2 is written 0.3), with no trailing zeros.
export function formatNumber(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6
  return String(Object.is(rounded, -0) ? 0 : rounded)
}
