import {
  BUILDINGS,
  crucibleHolds,
  isLunchbox,
  distanceToTileSquared,
  POTION_SLOT,
  hasInventory,
  HOTBAR_SLOTS,
  isInDungeons,
  isMolten,
  isStation,
  isWithinReach,
  mobDef,
  nearWaystone,
  NO_ITEM,
  PLAYER_REACH,
  playerMaxHealth,
  SUB,
  tileOfUnits,
  type Entity,
} from '@factory/shared'
import { machineView, pipeView } from './buildings/machine-views.ts'
import { HOTBAR_ACTIONS } from '../settings.ts'
import type { BossBar } from '../ui/boss-bar-view.ts'
import type { HotbarView } from '../ui/hotbar-view.ts'
import type { InventoryPanels, PanelsView } from '../ui/inventory-view.ts'
import type { MapView } from '../ui/map-view.ts'
import type { WaystonePanel } from '../ui/waystone-view.ts'
import { tilesOf, type Game, type Predicted } from './context.ts'
import { surroundingsOf, type Crafting } from './buildings/crafting.ts'
import type { Crucible } from './buildings/crucible.ts'
import type { Lunchbox } from './buildings/lunchbox.ts'
import type { Use } from './player/use.ts'
import type { Travel } from './buildings/waystones.ts'

// How far past reach (as a share of it) the player can walk from what they have open before it closes.
const CLOSE_AWAY = 1

// The page's elements over the world (see ui/), brought up to date ten times a second (see `update`): the map, the
// list of who is playing, the top bar, a boss's health, the hotbar, and the panels open.
export type PageViews = { map: MapView; bossBar: BossBar; hotbar: HotbarView; panels: InventoryPanels; waystonePanel: WaystonePanel }

export class PageUi {
  // Whether the list of who is playing is held open (Tab).
  showingPlayers = false
  // The slot this page last told the server the player holds.
  private holdSent: number | undefined

  constructor(
    private readonly game: Game,
    private readonly views: PageViews,
    private readonly parts: { crafting: Crafting; crucible: Crucible; lunchbox: Lunchbox; travel: Travel; use: Use },
  ) {}

  update(): void {
    const { connection, hud, mirror, open, pause, session, settings } = this.game
    const { crafting, travel, use } = this.parts
    this.updateMap()
    const title = this.game.solo ? session.worldName : `${session.worldName} · ${this.game.code}`
    hud.showPlayers(
      this.showingPlayers && !pause.isOpen
        ? {
            title,
            players: [...session.roster.entries()]
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, playerName]) => ({
                name: playerName,
                you: id === mirror.playerId,
                host: playerName.toLowerCase() === session.room.host.toLowerCase(),
              })),
          }
        : undefined,
    )
    hud.update({ code: title, players: [...session.roster.values()], pingMs: connection.clock.ready ? connection.clock.rttMs : undefined })
    const predicted = this.game.predicted()
    // A boss that is after someone: its name and health over the top of the screen.
    const boss = [...this.game.mobTracks.info.values()].find((info) => mobDef(info.kind).fight?.boss && info.angry)
    this.views.bossBar.show(boss ? { name: mobDef(boss.kind).name, hp: boss.hp, maxHp: boss.maxHp } : undefined)
    // The server is told which slot the player holds, so the others see it in their hand.
    const slot = this.game.selection.slot
    if (session.welcomed && this.holdSent !== slot) {
      this.holdSent = slot
      this.game.send({ k: 'hold', slot })
    }
    this.views.hotbar.update({
      slots: predicted.player.slots.slice(0, HOTBAR_SLOTS),
      selected: slot,
      keys: HOTBAR_ACTIONS.map((action) => settings.keyLabel(action)),
      health: session.health,
      maxHealth: playerMaxHealth(predicted.player, session.truesight),
      potion: predicted.player.slots[POTION_SLOT] ?? { item: NO_ITEM, count: 0 },
      potionKey: settings.keyLabel('eat'),
      potionReady: use.potionReady(performance.now()),
      potionCooldown: use.potionCooldown(performance.now()),
      buffs: session.effects,
      now: performance.now(),
    })
    this.closeWhatIsGone(predicted)
    const opened = open.building !== undefined ? mirror.world.entity(open.building) : undefined
    this.views.panels.show(
      open.inventory || opened || open.crucible !== undefined || open.lunchbox !== undefined ? this.panelsView(opened, predicted) : undefined,
    )
    const stone = open.waystone !== undefined ? mirror.world.entity(open.waystone) : undefined
    this.views.waystonePanel.show(stone?.kind === 'waystone' ? travel.panel(stone) : undefined)
    crafting.tellOpen(opened && (isStation(opened) || opened.kind === 'pipe') ? opened.id : 0, open.inventory)
  }

  // What is open closes once it is gone; a building's panel once the player has walked off well out of its reach, and
  // a waystone's out of WAYSTONE_REACH (or arrived away from it); a crucible's once it is not in its slot any more
  // (moved, dropped), or is molten; a lunchbox's once it is not in its slot any more.
  private closeWhatIsGone(predicted: Predicted): void {
    const { local, mirror, open } = this.game
    if (open.building !== undefined) {
      const opened = mirror.world.entity(open.building)
      const far = opened !== undefined && Math.sqrt(distanceToTileSquared(local.position.x, local.position.y, opened.x, opened.y)) > PLAYER_REACH * CLOSE_AWAY
      if (!opened || !(hasInventory(opened) || opened.kind === 'pipe') || far) open.close()
    }
    if (open.crucible !== undefined) {
      const crucible = predicted.player.slots[open.crucible]
      if (!crucible || crucible.count === 0 || !crucibleHolds(crucible) || isMolten(crucible)) open.close()
    }
    if (open.lunchbox !== undefined) {
      const lunchbox = predicted.player.slots[open.lunchbox]
      if (!lunchbox || lunchbox.count === 0 || !isLunchbox(lunchbox.item)) open.close()
    }
    if (open.waystone !== undefined) {
      const stone = mirror.world.entity(open.waystone)
      if (stone?.kind !== 'waystone' || !nearWaystone(local.position, stone.x, stone.y)) open.close()
    }
  }

  // The map: explored as the player goes, and drawn while it is open (see map-view.ts).
  private updateMap(): void {
    const { local, mirror, session } = this.game
    if (!mirror.terrain || !session.placed) return
    this.views.map.update({
      terrain: mirror.terrain,
      key: `${mirror.seed}:${session.worldName}:${this.game.name}`,
      me: { ...tilesOf(local.position), facing: local.facing },
      others: this.game.remotes
        .positionsAt(this.game.remoteTick)
        .filter((remote) => !isInDungeons(tileOfUnits(remote.x), tileOfUnits(remote.y)) && !this.game.inFog(remote.x / SUB, remote.y / SUB))
        .map((remote) => ({ ...tilesOf(remote), name: session.roster.get(remote.id) ?? '?' })),
      away: isInDungeons(tileOfUnits(local.position.x), tileOfUnits(local.position.y)),
      loadedChunks: mirror.world.chunkIds,
      things: (chunk) => mirror.world.chunk(chunk)?.entities ?? [],
      fogLifted: session.truesight,
    })
  }

  // The panels: the player's inventory, beside the crucible, the lunchbox or the building open (`opened`), or with nothing else the
  // recipes to make by hand.
  private panelsView(opened: Entity | undefined, predicted: Predicted): PanelsView {
    const { local, open, session } = this.game
    const { crafting, crucible, lunchbox } = this.parts
    const shown = { player: predicted.player.slots, selected: this.game.selection.slot, ...(session.room.items ? { spawning: true } : {}) }
    if (open.crucible !== undefined) return { ...shown, building: crucible.panel(open.crucible, predicted.player) }
    if (open.lunchbox !== undefined) return { ...shown, building: lunchbox.panel(open.lunchbox, predicted.player) }
    // A pipe's panel: no slots, only what its whole network holds (as the server last said).
    if (opened?.kind === 'pipe') {
      const net = session.pipeNet?.id === opened.id ? session.pipeNet.net : undefined
      return {
        ...shown,
        building: {
          id: opened.id,
          kind: 'pipe',
          title: BUILDINGS.pipe.name,
          slots: [],
          machine: pipeView(net),
          acceptsDeposits: false,
          inReach: isWithinReach(local.position, opened.x, opened.y),
        },
      }
    }
    if (!opened || !hasInventory(opened)) {
      const making = crafting.handView()
      return { ...shown, recipes: crafting.book(predicted.player), ...(making ? { crafting: making } : {}) }
    }
    const def = BUILDINGS[opened.kind]
    const inv = predicted.buildings.get(opened.id) ?? opened.inv
    const machine = machineView(opened, predicted.player, inv, opened.kind === 'altar' ? surroundingsOf(this.game.mirror.world, opened) : undefined)
    return {
      ...shown,
      building: {
        id: opened.id,
        kind: opened.kind,
        title: def.name,
        ...(opened.kind === 'chest' && opened.name ? { name: opened.name } : {}),
        slots: inv.slots,
        ...(machine ? { machine } : {}),
        acceptsDeposits: def.acceptsDeposits,
        inReach: isWithinReach(local.position, opened.x, opened.y),
        ...(opened.kind === 'barrel' && opened.sealed ? { locked: true } : {}),
      },
    }
  }
}
