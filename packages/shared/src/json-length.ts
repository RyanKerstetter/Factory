// How long a piece of plain data is as JSON (what JSON.stringify would make of it, to the character), worked out without
// making it: for sizing what is sent, which is turned into JSON once, when it goes. Plain data: numbers, text, true and
// false, null, and lists and records of them; a field that is undefined is left out (in a list, it is null), as
// JSON.stringify does.
export function jsonLength(value: unknown): number {
  switch (typeof value) {
    case 'number':
      return Number.isFinite(value) ? numberLength(value) : 4
    case 'string':
      return stringLength(value)
    case 'boolean':
      return value ? 4 : 5
    case 'object': {
      if (value === null) return 4
      if (Array.isArray(value)) {
        let length = 2 + Math.max(0, value.length - 1)
        for (const item of value) length += item === undefined || typeof item === 'function' ? 4 : jsonLength(item)
        return length
      }
      let length = 2
      let fields = 0
      for (const [key, field] of Object.entries(value)) {
        if (field === undefined || typeof field === 'function') continue
        length += stringLength(key) + 1 + jsonLength(field)
        fields++
      }
      return length + Math.max(0, fields - 1)
    }
    default:
      return 0
  }
}

// A whole number of up to 15 digits is counted digit by digit; any other number as it is written.
function numberLength(value: number): number {
  if (Number.isInteger(value) && Math.abs(value) < 1e15) {
    // (Minus zero is written 0.)
    let length = value < 0 ? 2 : 1
    for (let rest = Math.abs(value); rest >= 10; rest = Math.floor(rest / 10)) length++
    return length
  }
  return String(value).length
}

// Text, quoted, with what JSON escapes (a quote, a backslash, a control character) counted as it is escaped.
function stringLength(text: string): number {
  let length = text.length + 2
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code === 0x22 || code === 0x5c || code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) length += 1
    else if (code < 0x20) length += 5
    else if (code >= 0xd800 && code <= 0xdfff) {
      // A lone surrogate is escaped (\uXXXX); a pair is written as it is.
      const pair = code <= 0xdbff ? text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff : false
      if (pair) i++
      else length += 5
    }
  }
  return length
}
