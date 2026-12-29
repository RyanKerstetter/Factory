import { addItems, cloneInventory, dataKeys, itemId, type FactoryWorld, type Terrain } from '@factory/shared'
import type { Pipes } from '../buildings/pipes.ts'
import type { Bees } from '../creatures/bees.ts'
import type { Mobs } from '../creatures/mobs.ts'
import type { Digging } from '../players/digging.ts'
import type { Rafts } from '../players/rafts.ts'
import { playerSave } from '../players/server-player.ts'
import { linkFromSave, linkToSave, remapPlayer, remapsFrom, type PlayerSave, type WorldSave } from '../save/save.ts'
import { SAVE_VERSION } from '../save/save-schema.ts'
import type { ChunkGrowth } from '../world/chunk-growth.ts'
import type { Dungeons } from '../world/dungeons.ts'
import type { RoomPlayers } from './room-players.ts'
import type { RoomState } from './room-state.ts'

// What saving a room, and loading one, are handed of it.
export type RoomSaveParts = {
  code: string
  name: string
  seed: number
  world: FactoryWorld
  terrain: Terrain
  growth: ChunkGrowth
  mobs: Mobs
  bees: Bees
  rafts: Rafts
  pipes: Pipes
  digging: Digging
  dungeons: Dungeons
  players: RoomPlayers
  // What loading a save had to say (a chunk grown differently than when it was saved), for the server's log.
  loadWarnings: string[]
}

// The world as it is now, to write to disk or export (see save.ts). A rope on an animal or a raft is put back in its
// leader's things in the save (players come back as new players, so they cannot pick the rope up where it was).
export function exportSave(state: RoomState, parts: RoomSaveParts, now: number): WorldSave {
  const { settings } = state
  const players: Record<string, PlayerSave> = {}
  for (const [name, saved] of state.savedPlayers) players[name] = saved
  const leads = parts.players.leads()
  for (const player of state.players.values()) {
    const inventory = cloneInventory(player.inventory)
    addItems(inventory, itemId('rope'), leads.filter(({ lead }) => lead.leader === player.id).length)
    players[player.name.toLowerCase()] = playerSave({ ...player, inventory }, parts.terrain)
  }
  const swarms = parts.bees.toSave()
  const rafts = parts.rafts.toSave()
  const pipes = parts.pipes.toSave()
  const dug = parts.digging.toSave()
  const dungeons = parts.dungeons.toSave(parts.world, parts.mobs.monsters)
  const { grown, generated, chunks } = parts.growth.toSave()
  return {
    version: SAVE_VERSION,
    code: parts.code,
    name: parts.name,
    seed: parts.seed,
    savedAt: now,
    tick: state.tick,
    next: { ...state.ids },
    grown,
    keys: dataKeys(),
    generation: parts.growth.rates,
    terrain: parts.terrain.settings,
    generated,
    chunks,
    links: [...parts.world.linkIds].map((id) => linkToSave(parts.world.link(id)!)),
    animals: parts.mobs.animals.toSave(),
    ...(swarms.length > 0 ? { swarms } : {}),
    ...(rafts.length > 0 ? { rafts } : {}),
    ...(pipes.length > 0 ? { pipes } : {}),
    ...(dug.length > 0 ? { dug } : {}),
    ...(Object.keys(dungeons).length > 0 ? { dungeons } : {}),
    players,
    ...(settings.host ? { host: settings.host } : {}),
    pvp: settings.pvp,
    ...(settings.itemSpawning ? { itemSpawning: true } : {}),
    time: Math.floor(settings.timeOfDay(state.tick)),
    ...(settings.dayNight ? {} : { dayNight: false }),
    ...(state.bound.size > 0 ? { bound: [...state.bound].filter(([id]) => parts.world.drop(id)).sort((a, b) => a[0] - b[0]) } : {}),
  }
}

// A saved world put back into a new room (see GameRoom.fromSave), its numbers put right by key (see remapsFrom).
export function loadSave(state: RoomState, parts: RoomSaveParts, save: WorldSave): void {
  const { settings } = state
  const remaps = remapsFrom(save.keys)
  if (save.host) settings.host = save.host
  settings.pvp = save.pvp
  if (save.itemSpawning) settings.itemSpawning = true
  if (save.dayNight === false) settings.dayNight = false
  for (const [id, name] of save.bound ?? []) state.bound.set(id, name)
  state.tick = save.tick
  // The clock as it was, going on from the tick the world was saved at.
  settings.clock = { time: save.time, at: save.tick, speed: 1 }
  Object.assign(state.ids, save.next)
  parts.growth.loadSave(save, remaps, parts.loadWarnings)
  for (const link of save.links) parts.world.addLink(linkFromSave(link))
  if (save.animals) parts.mobs.animals.loadSave(save.animals)
  if (save.swarms) parts.bees.loadSave(save.swarms)
  if (save.rafts) parts.rafts.loadSave(save.rafts)
  if (save.pipes) parts.pipes.loadSave(save.pipes)
  parts.digging.loadSave(save.dug ?? [])
  if (save.dungeons) parts.dungeons.loadSave(save.dungeons)
  for (const [name, player] of Object.entries(save.players)) state.savedPlayers.set(name.toLowerCase(), remapPlayer(player, remaps.items))
}
