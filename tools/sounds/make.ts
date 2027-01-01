// Makes the game's sound files (res/sounds/) from their recipes (recipes/). A sound `step/grass` with several takes is
// step-grass-1.ogg, step-grass-2.ogg and so on.
//
//   npm run sounds                    makes the sounds that have no file yet
//   npm run sounds -- door            makes every sound with "door" in its name again, over its files
//   npm run sounds -- all             makes every one again, over any files of your own too
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createOggEncoder } from 'wasm-media-encoders'
import { RATE, type Wave } from './dsp.ts'
import { FOLDERS } from './recipes.ts'

const SOUNDS = resolve(import.meta.dirname, '../../res/sounds')
// How closely the files keep to what was made: -1 smallest to 10 best.
const QUALITY = 5
// (What goes on and on is soft noise, which loses nothing by it, and long.)
const LOOP_QUALITY = 1

const encoder = await createOggEncoder()

function encoded(wave: Wave, quality: number): Uint8Array {
  encoder.configure({ sampleRate: RATE, channels: 1, vbrQuality: quality })
  // (What the encoder gives is its own, and written over the next time: hence the copies.)
  return Buffer.concat([Buffer.from(encoder.encode([wave])), Buffer.from(encoder.finalize())])
}

const wanted = process.argv.slice(2)
mkdirSync(SOUNDS, { recursive: true })
const files = readdirSync(SOUNDS, { recursive: true }).map((path) => String(path).replaceAll('\\', '/'))
let [made, bytes] = [0, 0]
for (const [folder, recipes] of Object.entries(FOLDERS)) {
  for (const [id, { takes, loop, make }] of Object.entries(recipes)) {
    const name = id.replace('/', '-')
    const old = files.filter((path) => new RegExp(`(^|/)${name}(-\\d+)?\\.(ogg|mp3|wav)$`).test(path))
    if (wanted.length === 0 ? old.length > 0 : !wanted.some((part) => part === 'all' || name.includes(part.replace('/', '-')))) continue
    for (const path of old) rmSync(join(SOUNDS, path))
    mkdirSync(join(SOUNDS, folder), { recursive: true })
    for (let take = 0; take < takes; take++) {
      const file = encoded(make(id, take), loop ? LOOP_QUALITY : QUALITY)
      writeFileSync(join(SOUNDS, folder, takes === 1 ? `${name}.ogg` : `${name}-${take + 1}.ogg`), file)
      made++
      bytes += file.length
    }
  }
}
console.log(made === 0 ? 'Nothing to make: every sound has a file.' : `Made ${made} files (${Math.round(bytes / 1024)} KB) in res/sounds.`)
