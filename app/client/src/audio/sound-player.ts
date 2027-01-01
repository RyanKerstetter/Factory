// Plays the game's sounds (their names and volumes are in sounds.ts), from their files in res/sounds/ or made on the spot
// (see live-sounds.ts). The dev server picks
// a new file up on reload; a hosted build needs `npm run build`.

import { LIVE_SOUNDS, whiteNoise, type LiveSound } from './live-sounds.ts'
import { SOUND_CHANNELS, SOUND_VOLUME, channelOf, type LoopId, type SoundChannel, type SoundId, type SoundLevels } from './sounds.ts'

// How loud everything is at full volume (the volume settings scale it), 0 to 1.
const MASTER_VOLUME = 1

// Where a sound comes from (tiles), and, for one another player makes, that it is theirs (under the "Other players"
// volume). It is quieter the further it is from the player, panned to its side, and not heard at all beyond HEAR_RADIUS.
export type SoundFrom = { x: number; y: number; other?: boolean }
const HEAR_RADIUS = 26
// How many tiles to one side a sound has to be to come from that side only.
const PAN_SPREAD = 12

// How slowly what goes on and on swells and fades (seconds to most of the way).
const FADE = 0.5

// What lasts exactly as long as what it goes with: a waystone's charging, a bell for each of its marks.
const KEEPS_TIME: ReadonlySet<SoundId> = new Set(['warp/charge'])

const files = import.meta.glob('../../../../res/sounds/**/*.{ogg,mp3,wav}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

// A sound's files, in whichever folder of res/sounds/ they are: `step/grass` is step-grass.ogg, step-grass-1.ogg and so on.
function filesFor(id: SoundId): string[] {
  const stem = id.replace('/', '-')
  const pattern = new RegExp(`/${stem}(-\\d+)?\\.(ogg|mp3|wav)$`)
  return Object.entries(files)
    .filter(([path]) => pattern.test(path))
    .map(([, url]) => url)
}

// Plays the sounds. Browsers only let a page make sound after the player has pressed something, so nothing plays until
// `unlock` has been called from a key or click.
export class Sounds {
  private context: AudioContext | undefined
  private out: GainNode | undefined
  private noise: AudioBuffer | undefined
  // What goes on and on, while it is heard.
  private readonly loops = new Map<LoopId, { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode }>()
  // Each sound's files, ready to play (one not here yet is not heard).
  private readonly takes = new Map<SoundId, AudioBuffer[]>()
  private readonly channels = new Map<SoundChannel, GainNode>()
  private levels: SoundLevels = { master: 1, effects: 1, footsteps: 1, others: 0.5, ambience: 1, muted: false }
  // Where the player hears from (tiles).
  private listener = { x: 0, y: 0 }

  constructor() {
    void this.load()
  }

  // How loud the game is: the master volume, each kind's, and whether it is muted (the sound settings).
  setLevels(levels: SoundLevels): void {
    this.levels = { ...levels }
    this.applyLevels()
  }

  private applyLevels(): void {
    if (this.out) this.out.gain.value = this.levels.muted ? 0 : MASTER_VOLUME * this.levels.master
    for (const [channel, gain] of this.channels) gain.gain.value = this.levels[channel]
  }

  unlock(): void {
    if (!this.context) {
      try {
        this.context = new AudioContext()
      } catch {
        return
      }
      this.out = this.context.createGain()
      this.out.connect(this.context.destination)
      for (const channel of SOUND_CHANNELS) {
        const gain = this.context.createGain()
        gain.connect(this.out)
        this.channels.set(channel, gain)
      }
      this.applyLevels()
      this.noise = whiteNoise(this.context)
    }
    if (this.context.state === 'suspended') void this.context.resume()
  }

  // Where the player is, to hear sounds from (tiles).
  listen(x: number, y: number): void {
    this.listener = { x, y }
  }

  // Plays a sound: the player's own, or, `from` somewhere, as loud as it is from there (see SoundFrom).
  play(id: SoundId, from?: SoundFrom): void {
    const context = this.context
    const channel = this.channels.get(from?.other ? 'others' : channelOf(id))
    // A context still starting up plays what it is given as soon as it is running. Nothing is played while muted.
    if (!context || !channel || context.state === 'closed' || this.levels.muted) return
    // How far off it is, and how loud that leaves it: one too far off to hear is not played at all.
    const dx = from ? from.x - this.listener.x : 0
    const near = from ? 1 - Math.hypot(dx, from.y - this.listener.y) / HEAR_RADIUS : 1
    const takes = this.takes.get(id)
    const live: LiveSound | undefined = takes ? undefined : (LIVE_SOUNDS as Partial<Record<SoundId, LiveSound>>)[id]
    if (near <= 0.02 || (!takes && !live)) return
    // This sound's own volume (SOUND_VOLUME).
    const own = context.createGain()
    own.gain.value = SOUND_VOLUME[id]
    own.connect(channel)
    const nodes: AudioNode[] = [own]
    let out: AudioNode = own
    if (from) {
      const gain = context.createGain()
      gain.gain.value = near * near
      const pan = context.createStereoPanner()
      pan.pan.value = Math.max(-1, Math.min(1, dx / PAN_SPREAD))
      gain.connect(pan).connect(own)
      out = gain
      nodes.push(gain, pan)
    }
    const letGo = (): void => {
      for (const node of nodes) node.disconnect()
    }
    if (!takes) {
      live?.(context, out, context.currentTime, this.noise!)
      setTimeout(letGo, 2_000)
      return
    }
    const source = context.createBufferSource()
    source.buffer = takes[Math.floor(Math.random() * takes.length)]
    // Never quite the same twice, but for what has to keep time with what is seen.
    if (!KEEPS_TIME.has(id)) source.playbackRate.value = 0.95 + Math.random() * 0.1
    source.connect(out)
    source.start()
    // Let go once it has played.
    source.addEventListener('ended', letGo)
  }

  // How loud each thing that goes on and on is now where the player is (0 to 1; those left out, not at all), and which side
  // it is on (-1 to 1): it swells and fades to that, and is only running while it is heard.
  hum(now: ReadonlyMap<LoopId, { level: number; side: number }>): void {
    const { context } = this
    const channel = this.channels.get('ambience')
    if (!context || !channel || context.state !== 'running') return
    for (const id of new Set([...now.keys(), ...this.loops.keys()])) {
      const { level, side } = now.get(id) ?? { level: 0, side: 0 }
      let loop = this.loops.get(id)
      const buffer = this.takes.get(id)?.[0]
      if (!loop && buffer && level > 0.01) {
        const source = context.createBufferSource()
        source.buffer = buffer
        source.loop = true
        const gain = context.createGain()
        gain.gain.value = 0
        const pan = context.createStereoPanner()
        source.connect(gain).connect(pan).connect(channel)
        // (Not always from its start, so it is not the same few seconds each time one comes near.)
        source.start(0, Math.random() * buffer.duration)
        loop = { source, gain, pan }
        this.loops.set(id, loop)
      }
      if (!loop) continue
      if (level <= 0.01 && loop.gain.gain.value < 0.002) {
        loop.source.stop()
        loop.pan.disconnect()
        this.loops.delete(id)
        continue
      }
      loop.gain.gain.setTargetAtTime(level <= 0.01 ? 0 : level * SOUND_VOLUME[id], context.currentTime, FADE)
      if (level > 0.01) loop.pan.pan.setTargetAtTime(side, context.currentTime, FADE)
    }
  }

  dispose(): void {
    void this.context?.close()
    this.context = undefined
    this.channels.clear()
    this.loops.clear()
  }

  // Every sound's files fetched and made ready, as soon as the game starts, so the first of each is not missed. (Made
  // ready by a context that plays nothing: the one that does waits for `unlock`.)
  private async load(): Promise<void> {
    const decoder = new OfflineAudioContext(1, 1, 44_100)
    const ids = Object.keys(SOUND_VOLUME) as SoundId[]
    await Promise.all(
      ids.flatMap((id) =>
        filesFor(id).map(async (url) => {
          try {
            const buffer = await decoder.decodeAudioData(await (await fetch(url)).arrayBuffer())
            this.takes.set(id, [...(this.takes.get(id) ?? []), buffer])
          } catch (error) {
            console.warn(`Could not load the sound ${url}.`, error)
          }
        }),
      ),
    )
  }
}
