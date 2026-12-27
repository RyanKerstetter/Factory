import type { LogMessage, StateMessage } from './protocol.ts'
import { BUILDINGS } from '../buildings/buildings.ts'
import { recordOf } from '../sim/entity.ts'
import { type BuildingKind } from '../buildings/kinds.ts'

// What the server sends a page over the network, as bytes rather than JSON text: the state message every tick (see
// StateMessage) and the log (see LogMessage), which are nearly all a page is sent. So every field can have a name that
// says what it is, at no cost: a name the game uses is a byte or two (its place in KEYS), however long it is.
//
// A value is a varint (7 bits a byte, the lowest first, the top bit set on every byte but the last), the lowest three
// bits of which say what it is, and the rest:
//   0: a whole number, zigzagged (0, -1, 1, -2, ... as 0, 1, 2, 3, ...), for any within 2^48 of 0;
//   1: any other number: the 8 bytes of a float64 (little-endian) follow;
//   2: a list, the rest how many are in it: they follow, in order;
//   3: text, the rest how many bytes of UTF-8 it is: they follow;
//   4: a record, the rest how many fields it has: each follows as its key, then its value;
//   5: false (the rest 0), true (1) or null (2).
// A key is a varint too: an even one is twice a place in KEYS (a name the game uses); an odd one is twice the length of
// any other name, in bytes of UTF-8, and one more, the name following (so a field the table does not have still goes,
// only longer). A field that is undefined is left out (as JSON leaves it out), and undefined in a list goes as null.
// So a creature's position is 7 to 10 bytes, not 15 to 25 characters, and a building in a chunk's snapshot its numbers
// and a byte for each of their names.

// The names the game's messages use: the state message's fields, the log's, what its events and the creatures' infos
// keep, and what every building keeps (see recordOf). In this order on both ends of the wire (the server and the page
// run the same code); a name added changes nothing that is sent but its size.
const NAMES = `tick logSeq lastInput players mobs pets bugs shots health body hallAir rafts aboard standingOn crafting rope
s throughTick events k t event entity drop link result id kind x y dir lane inv invData name item count born data chunk
entities links drops last from to fromChunk toChunk entry blocked liquid delta info died poison seq ok why moved hash at
dump tiles on list amount angle charged step slot trap delay spell radius ticks arrived net percent held armor players
playerId seed code terrain host pvp items dayNight clock time speed sex stats growth hunger fed leader post milk doing angry
act effects poisoned maxHp struck mode cast power target owner hp fishing outcome seats sittingIn rising`
const KEYS: readonly string[] = [
  ...new Set([
    ...NAMES.split(/\s+/).filter(Boolean),
    ...(Object.keys(BUILDINGS) as BuildingKind[]).flatMap((kind) => [...(recordOf(kind)?.fields ?? []), ...(recordOf(kind)?.lists ?? [])]),
  ]),
]
const PLACE = new Map(KEYS.map((key, place) => [key, place]))

// The biggest whole number written as one (others are written as a float64).
const WHOLE_MOST = 2 ** 48

class Writer {
  bytes = new Uint8Array(256)
  length = 0
  private readonly text = new TextEncoder()

  private room(more: number): void {
    if (this.length + more <= this.bytes.length) return
    const bigger = new Uint8Array(Math.max(this.bytes.length * 2, this.length + more))
    bigger.set(this.bytes.subarray(0, this.length))
    this.bytes = bigger
  }

  byte(value: number): void {
    this.room(1)
    this.bytes[this.length++] = value
  }

  // A whole number from 0 to 2^53. (No bitwise sums: they are 32-bit.)
  varint(value: number): void {
    this.room(8)
    while (value >= 128) {
      this.bytes[this.length++] = (value % 128) + 128
      value = Math.floor(value / 128)
    }
    this.bytes[this.length++] = value
  }

  private utf8(text: string, head: (length: number) => number): void {
    const bytes = this.text.encode(text)
    this.varint(head(bytes.length))
    this.room(bytes.length)
    this.bytes.set(bytes, this.length)
    this.length += bytes.length
  }

  value(value: unknown): void {
    if (typeof value === 'number') {
      if (Number.isInteger(value) && Math.abs(value) < WHOLE_MOST) {
        this.varint((value >= 0 ? value * 2 : -value * 2 - 1) * 8)
        return
      }
      this.varint(1)
      this.room(8)
      new DataView(this.bytes.buffer).setFloat64(this.length, value, true)
      this.length += 8
      return
    }
    if (typeof value === 'string') return this.utf8(value, (length) => length * 8 + 3)
    if (value === false || value === true || value === null || value === undefined) {
      this.varint((value === false ? 0 : value === true ? 1 : 2) * 8 + 5)
      return
    }
    if (Array.isArray(value)) {
      this.varint(value.length * 8 + 2)
      for (const item of value) this.value(item)
      return
    }
    if (typeof value !== 'object') throw new Error(`Not something that can be sent: ${typeof value}.`)
    const fields = Object.entries(value).filter(([, field]) => field !== undefined)
    this.varint(fields.length * 8 + 4)
    for (const [key, field] of fields) {
      const place = PLACE.get(key)
      if (place !== undefined) this.varint(place * 2)
      else this.utf8(key, (length) => length * 2 + 1)
      this.value(field)
    }
  }
}

class Reader {
  at = 0
  private readonly view: DataView
  private readonly text = new TextDecoder()

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  private byte(): number {
    if (this.at >= this.bytes.length) throw new Error('The message ends too soon.')
    return this.bytes[this.at++]
  }

  varint(): number {
    let value = 0
    let scale = 1
    for (;;) {
      const byte = this.byte()
      value += (byte % 128) * scale
      if (byte < 128) return value
      scale *= 128
    }
  }

  private utf8(length: number): string {
    if (this.at + length > this.bytes.length) throw new Error('The message ends too soon.')
    const text = this.text.decode(this.bytes.subarray(this.at, this.at + length))
    this.at += length
    return text
  }

  value(): unknown {
    const head = this.varint()
    const kind = head % 8
    const rest = (head - kind) / 8
    switch (kind) {
      case 0:
        return rest % 2 === 0 ? rest / 2 : -(rest + 1) / 2
      case 1: {
        if (this.at + 8 > this.bytes.length) throw new Error('The message ends too soon.')
        const number = this.view.getFloat64(this.at, true)
        this.at += 8
        return number
      }
      case 2: {
        const list: unknown[] = []
        for (let i = 0; i < rest; i++) list.push(this.value())
        return list
      }
      case 3:
        return this.utf8(rest)
      case 4: {
        const record: Record<string, unknown> = {}
        for (let i = 0; i < rest; i++) {
          const key = this.varint()
          const name = key % 2 === 0 ? KEYS[key / 2] : this.utf8((key - 1) / 2)
          if (name === undefined) throw new Error('A field with a name the game does not have.')
          record[name] = this.value()
        }
        return record
      }
      case 5:
        if (rest > 2) throw new Error('Not a value.')
        return [false, true, null][rest]
      default:
        throw new Error('Not a value.')
    }
  }

  get done(): boolean {
    return this.at >= this.bytes.length
  }
}

// Plain data (numbers, text, true, false, null, and lists and records of them) as bytes, and back (see above).
export function encodeWire(value: unknown): Uint8Array {
  const writer = new Writer()
  writer.value(value)
  return writer.bytes.slice(0, writer.length)
}

export function decodeWire(bytes: Uint8Array): unknown {
  const reader = new Reader(bytes)
  const value = reader.value()
  if (!reader.done) throw new Error('The message goes on past its end.')
  return value
}

// What the server sends a page over the network as bytes: the state, or a log message. Its first byte says which (1, 2).
export type Frame = { k: 'state'; message: StateMessage } | { k: 'log'; message: LogMessage }

export function encodeFrame(frame: Frame): Uint8Array {
  const writer = new Writer()
  writer.byte(frame.k === 'state' ? 1 : 2)
  writer.value(frame.message)
  return writer.bytes.slice(0, writer.length)
}

// Throws if the bytes are not a frame.
export function decodeFrame(bytes: Uint8Array): Frame {
  if (bytes.length === 0 || (bytes[0] !== 1 && bytes[0] !== 2)) throw new Error('Not a message from the server.')
  const message = decodeWire(bytes.subarray(1)) as Record<string, unknown>
  if (typeof message !== 'object' || message === null || Array.isArray(message)) throw new Error('Not a message from the server.')
  return bytes[0] === 1 ? { k: 'state', message: message as StateMessage } : { k: 'log', message: message as LogMessage }
}
