import {
  BOSS_MASS,
  coldSpeedPercent,
  isFoggedAt,
  isSeatKind,
  mobDef,
  canStandAt,
  PLAYER_HALF_SIZE,
  PLAYER_MASS,
  slowIn,
  solidIn,
  timeOfDay,
  type Command,
  type IsSolid,
  type MobInfo,
} from '@factory/shared'
import { Sounds } from './audio/sound-player.ts'
import { Zoom } from './camera.ts'
import { connect, connectLocal } from './net/connection.ts'
import type { OfflineWorld } from './net/local-server.worker.ts'
import { CreatureTracks } from './net/creature-tracks.ts'
import { DesyncDumps } from './net/desync-diff.ts'
import { FactoryMirror } from './net/factory-mirror.ts'
import { FrameTimer } from './frame-timer.ts'
import { tethersOf } from './game/creatures/animals.ts'
import { OpenPanel, Pointer, Selection, Session, type Game, type TrackedPet } from './game/context.ts'
import { Controls } from './game/controls.ts'
import { DebugInfo } from './game/debug.ts'
import { frameLoop } from './game/frame-loop.ts'
import { listenToServer } from './game/news.ts'
import { PageUi } from './game/page-ui.ts'
import { panelActions, waystoneActions } from './game/panel-actions.ts'
import { hearPanels } from './game/panel-sounds.ts'
import { makeParts } from './game/parts.ts'
import { HeldKeys } from './input.ts'
import { LocalPlayer, type Surroundings } from './net/local-player.ts'
import { Prediction } from './net/prediction.ts'
import { BoatTracks } from './net/boat-tracks.ts'
import { RemotePlayers } from './net/remote-players.ts'
import { createThreeView } from './render3d/three-view.ts'
import { Settings } from './settings.ts'
import { createBossBar } from './ui/boss-bar-view.ts'
import { createDebugOverlay } from './ui/debug-overlay.ts'
import { copyText, element } from './ui/dom.ts'
import { createFrostView } from './ui/frost-view.ts'
import { createHotbarView } from './ui/hotbar-view.ts'
import { createHudView } from './ui/hud-view.ts'
import { setIconStyle } from './ui/icons.ts'
import { applyInterfaceLook } from './ui/ui-pack.ts'
import { setSnowAmount } from './render3d/snowfall.ts'
import { weatherAmount } from './render3d/view-quality.ts'
import { createInventoryPanels, type InventoryPanels } from './ui/inventory-view.ts'
import { createMapView } from './ui/map-view.ts'
import { createPetMenu } from './ui/pet-menu-view.ts'
import { createPauseMenu, type PauseMenu } from './ui/pause-menu-view.ts'
import { createQuestView } from './ui/quest-view.ts'
import type { GameSettings } from './ui/settings-view.ts'
import { createSnowstorm } from './ui/snowstorm-view.ts'
import { createTooltips } from './ui/tooltip.ts'
import { createWaystonePanel, type WaystonePanel } from './ui/waystone-view.ts'

export type GameOptions = {
  container: HTMLElement
  code: string
  name: string
  // Singleplayer: the world is run in this browser (see connectLocal), made new or loaded from the browser's storage,
  // and nobody else can join.
  local?: OfflineWorld
  // The player is going back to the menu: they chose to, or the game was lost. The message says why, if anything.
  onLeave: (message?: string, isError?: boolean) => void
}

// How long to wait for the server's welcome before giving up. (A singleplayer world is waited for however long it takes:
// a slow computer can be a while making one, and if it cannot be started the page is told.)
const CONNECT_TIMEOUT_MS = 12_000

// Runs one game: the connection, the page's copy of the world, the player's input, and each frame. It makes the page's
// elements (ui/) and the parts of a game (game/; see context.ts for what they share, and parts.ts), and ties them to
// each other, to the server's messages (see game/news.ts) and to each frame (see game/frame-loop.ts, which gathers what
// they would draw and hands it to the 3D view, render3d/). It draws nothing itself.
export async function startGame({ container, code, name, onLeave, local: solo }: GameOptions): Promise<() => void> {
  const root = element('div', 'game')
  const stage = element('div', 'game-stage')
  const hudRoot = element('div', 'game-hud')
  root.append(stage, hudRoot)
  container.replaceChildren(root)

  const settings = new Settings()
  const view = await createThreeView(stage, settings.graphics)
  // The icons, in the style the player chose, the metals' pictures painted from their base pictures (see ui/icons.ts).
  await setIconStyle(settings.graphics.icons)

  let disposed = false
  const session = new Session(solo ? 'Singleplayer' : code)
  const selection = new Selection()
  const open = new OpenPanel()
  const pointer = new Pointer(view)
  const remotes = new RemotePlayers()
  const prediction = new Prediction()
  const keys = new HeldKeys(settings)
  const sounds = new Sounds()
  sounds.setLevels({ ...settings.volumes, muted: settings.muted })
  const mobTracks = new CreatureTracks<MobInfo>()
  const petTracks = new CreatureTracks<TrackedPet>()
  const boatTracks = new BoatTracks()
  const zoom = new Zoom()

  // ---- the page's elements (each made over those before it: the pause menu is over them all)

  const inviteLink = (): string => `${window.location.origin}${window.location.pathname}?game=${code}`
  const copyInvite = async (): Promise<void> => {
    if (solo) {
      hud.toast('This is a singleplayer world, run in this browser: nobody else can join it.')
      return
    }
    hud.toast((await copyText(inviteLink())) ? 'Invite link copied.' : `Invite others with the code ${code}.`)
  }
  // Those always on the screen, which are greyed out with the world while something is open: the shade goes over them,
  // and under what is made after it.
  const behindShade = element('div', 'hud-behind')
  const bossBar = createBossBar(behindShade)
  const fpsCounter = element('div', 'fps-counter')
  behindShade.append(fpsCounter)
  const hotbar = createHotbarView(behindShade, (slot) => {
    selection.slot = slot
  })
  const shade = element('div', 'screen-shade')
  shade.hidden = true
  hudRoot.append(behindShade, shade)
  const hud = createHudView(hudRoot, behindShade, () => void copyInvite())
  const map = createMapView(hudRoot)
  const quests = createQuestView(hudRoot)
  // The snow blowing over the view in the cold, and the frost creeping over it as the player's body cools.
  const snow = createSnowstorm(stage)
  const frost = createFrostView(stage)
  hud.setConnecting(solo ? (solo.make ? 'Making the world…' : 'Loading the world…') : `Connecting to ${code}…`)

  // A place on the page, among the elements made over each other in this order, for one made later (what it does is
  // done by parts of the game made after it): made into a holder, it is put there.
  const placeFor = <T>(name: string): ((make: (holder: HTMLElement) => T) => T) => {
    const mark = document.createComment(name)
    hudRoot.append(mark)
    return (make) => {
      const holder = element('div', '')
      const made = make(holder)
      mark.replaceWith(...holder.childNodes)
      return made
    }
  }
  const waystoneSpot = placeFor<WaystonePanel>('waystones')
  const panelsSpot = placeFor<InventoryPanels>('panels')
  const debugOverlay = createDebugOverlay(hudRoot)

  const pauseSpot = placeFor<PauseMenu>('pause')
  // The menu over the player's own pet (held open with the right mouse button: see Controls).
  const petMenu = createPetMenu()
  hudRoot.append(petMenu.root)
  const disposeTooltips = createTooltips(hudRoot)

  // ---- the world and the connection

  // Those to tell when the room's settings change (the pause menu's settings, while they are open).
  const roomListeners = new Set<() => void>()
  const desyncs = new DesyncDumps(import.meta.env.DEV)
  const mirror = new FactoryMirror()
  // Online, the game server; in singleplayer, the world run in this browser.
  const connection = solo ? connectLocal(solo, name) : connect(code, name)
  // The server's tick now, as near as the page can tell: by the connection's clock once it has one; until then, the
  // room's clock's.
  const serverTickNow = (now = performance.now()): number => (connection.clock.ready ? connection.clock.serverTick(now) : session.room.clock.at)

  // Sends a command; gives its number (undefined if not sent).
  const send = (command: Command): number | undefined => {
    if (!session.welcomed) return undefined
    // Every number in a command must be a real one: NaN and Infinity go over the wire as null, which the server cannot
    // read. Such a command is a bug here; it is not sent.
    if (!finiteThroughout(command)) {
      console.error('Not sent: a command with a number that is not a number.', command)
      return undefined
    }
    const now = performance.now()
    const seq = connection.sendCommand(connection.clock.commandTick(now), command)
    prediction.add(seq, command, now)
    return seq
  }
  const pause = pauseSpot((holder) =>
    createPauseMenu(
      holder,
      settings,
      { onCopyInvite: () => void copyInvite(), onLeave: () => leave(), onRespawn: (at) => send({ k: 'respawn', at }) },
      roomSettings({ name, session, mirror, send, serverTickNow, roomListeners }),
    ),
  )
  // How the game is drawn (the Graphics settings): the 3D view's quality, the icons, how much of the snow shows, how big
  // the interface is and its UI pack (the size the screen offers nearest the one chosen: worked out again when the
  // screen's scaling changes, the window moved to another screen or the page zoomed), and the frames a second (read
  // from the view twice a second while shown).
  let fpsTimer = 0
  let pixelRatio = window.devicePixelRatio
  const applyGraphics = (): void => {
    const graphics = settings.graphics
    view.setGraphics(graphics)
    void setIconStyle(graphics.icons)
    snow.setAmount(weatherAmount(graphics.weather))
    setSnowAmount(weatherAmount(graphics.weather))
    void applyInterfaceLook(graphics)
    fpsCounter.hidden = !graphics.fpsCounter
    window.clearInterval(fpsTimer)
    if (graphics.fpsCounter) fpsTimer = window.setInterval(() => (fpsCounter.textContent = `${view.stats().fps} FPS`), 500)
  }
  applyGraphics()
  const onResize = (): void => {
    if (window.devicePixelRatio === pixelRatio) return
    pixelRatio = window.devicePixelRatio
    applyGraphics()
  }
  window.addEventListener('resize', onResize)
  const unsubscribeSettings = settings.subscribe(() => {
    sounds.setLevels({ ...settings.volumes, muted: settings.muted })
    applyGraphics()
  })

  // ---- the player, in the page's copy of the world, with the others as they were drawn on the last frame

  const local = new LocalPlayer(surroundingsOf({ mirror, session, mobTracks, remotes, boatTracks }, () => game.remoteTick))

  // ---- the parts of the game (see game/)

  const game: Game = {
    name,
    code,
    solo: solo !== undefined,
    settings,
    view,
    sounds,
    hud,
    pause,
    mirror,
    connection,
    local,
    remotes,
    prediction,
    mobTracks,
    petTracks,
    boatTracks,
    session,
    selection,
    open,
    pointer,
    // (Set each frame: see frame-loop.ts.)
    remoteTick: 0,
    send,
    predicted: () => prediction.predictInventories(session.inventory, mirror.world),
    predictedInventory: () => game.predicted().player,
    inFog: (x, y) => !session.truesight && mirror.terrain !== undefined && isFoggedAt(mirror.terrain, Math.floor(x), Math.floor(y)),
    later: (ms, go) => {
      setTimeout(() => {
        if (!disposed) go()
      }, ms)
    },
  }
  hearPanels(game)

  const parts = makeParts(game, stage)
  const { attacks, crafting, crucible, lunchbox, pets, travel, use } = parts
  // The panels, in their places on the page (made here, after the parts of the game they hand on to).
  const waystonePanel = waystoneSpot((holder) => createWaystonePanel(holder, waystoneActions(game, travel)))
  const panels = panelsSpot((holder) => createInventoryPanels(holder, panelActions(game, parts)))
  // What each part of a frame takes, for the debug view.
  const timer = new FrameTimer()
  const debug = new DebugInfo(game, timer, () => zoom.drawn)
  const pageUi = new PageUi(game, { shade, map, quests, bossBar, hotbar, panels, waystonePanel }, { crafting, crucible, lunchbox, travel, use })
  const controls = new Controls(game, { keys, zoom, attacks, use, pageUi, panels, debug, pets, petMenu, reeling: parts.reeling, rigging: parts.rigging })
  // Closing the tab while playing (Ctrl+W, which a page cannot take for itself, or the tab's ×) or reloading asks first:
  // the browser's own "Leave site?".
  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    event.preventDefault()
    event.returnValue = ''
  }
  window.addEventListener('beforeunload', onBeforeUnload)

  // What the server tells of goes to the part of the game it is for (see news.ts); and each frame (see frame-loop.ts).
  const handlers = listenToServer(game, parts, { roomListeners, desyncs, leave })
  const frame = frameLoop(game, parts, {
    timer,
    debug,
    controls,
    keys,
    zoom,
    frost,
    snow,
    panels,
    pageUi,
    debugOverlay,
    serverTickNow,
    disposed: () => disposed,
  })

  // ---- leaving (from the pause menu, or the connection lost, which only come once the game has started: functions, so
  // what is made before them can call them)

  function dispose(): void {
    if (disposed) return
    disposed = true
    clearTimeout(connectTimer)
    connection.close()
    controls.dispose()
    disposeTooltips()
    window.removeEventListener('beforeunload', onBeforeUnload)
    map.dispose()
    unsubscribeSettings()
    window.clearInterval(fpsTimer)
    window.removeEventListener('resize', onResize)
    document.documentElement.style.removeProperty('--ui-scale')
    pause.dispose()
    panels.dispose()
    snow.dispose()
    frost.dispose()
    sounds.dispose()
    view.destroy()
  }
  function leave(message?: string, isError = false): void {
    if (disposed) return
    dispose()
    onLeave(message, isError)
  }

  // ---- starting
  //
  // Everything is made: only now does anything start that calls into it (what comes in over the connection, the
  // frames, and the time the server is given to answer).
  connection.start(handlers)
  const connectTimer = solo
    ? undefined
    : setTimeout(() => {
        if (!session.welcomed) leave('Could not reach the game server.', true)
      }, CONNECT_TIMEOUT_MS)
  view.start(frame)

  return dispose
}

// What is round the player, as the page knows it (see Surroundings), with the others where they were drawn on the last
// frame (at `drawnTick`: see Game.remoteTick).
function surroundingsOf(page: Pick<Game, 'mirror' | 'session' | 'mobTracks' | 'remotes' | 'boatTracks'>, drawnTick: () => number): Surroundings {
  const { mirror, session, mobTracks, remotes, boatTracks } = page
  // The player walks into what the page's copy of the world says is solid, and is pushed out of it, and is slowed by
  // what it says is slow (bushes). Without truesight, the far islands' fog is as solid as a wall (as on the server).
  const solid = solidIn(mirror.world, () => (mirror.started ? mirror.terrain : undefined))
  const solidForPlayer: IsSolid = (x, y) =>
    !session.truesight && mirror.started && mirror.terrain !== undefined && isFoggedAt(mirror.terrain, x, y) ? true : solid(x, y)
  return {
    solid: solidForPlayer,
    slow: slowIn(mirror.world),
    // Freezing, the player is slowed here as on the server (see cold.ts), by how cold the server says its body is.
    speedPercent: () => coldSpeedPercent(session.bodyTenths),
    // Flying (the host, from the settings), as the server last said.
    flying: () => session.fly,
    // Fishing (see the room's fishing.ts): rooted, as the server has them, the keys pulling the fish instead.
    rooted: () => session.fishing.has(mirror.playerId),
    // The boats, where they are drawn, to step aboard and ride; and the land, to step off one onto.
    boats: () => boatTracks.posesAt(drawnTick()),
    canLand: (point) => canStandAt(point, solidForPlayer),
    // The seats, where the page's world has them, to sit in and get up from.
    seatAt: (id) => {
      const seat = mirror.world.entity(id)
      return seat && isSeatKind(seat.kind) ? { x: seat.x, y: seat.y } : undefined
    },
    // The mobs and the other players, where they are drawn, which the player is pushed off when on top of them.
    crowd: () => {
      const crowd: Array<{ x: number; y: number; half: number; mass: number }> = []
      for (const { info, x, y } of mobTracks.drawn()) {
        const def = mobDef(info.kind)
        // Wisps are not bodies: they burst against whoever they touch. A boss never budges.
        if (def.fight?.attack.kind !== 'touch') crowd.push({ x, y, half: def.halfSize, mass: def.fight?.boss ? BOSS_MASS : def.mass })
      }
      for (const remote of remotes.positionsAt(drawnTick())) crowd.push({ x: remote.x, y: remote.y, half: PLAYER_HALF_SIZE, mass: PLAYER_MASS })
      return crowd
    },
    // The animals this player leads, which the rope pulls the player towards.
    tethers: () => tethersOf(mobTracks, mirror.playerId),
  }
}

// The room's settings, as the pause menu shows them and changes them (see ui/settings-view.ts): as the server last said
// (each listener told when that changes), and changed by asking it.
function roomSettings(page: {
  readonly name: string
  readonly session: Session
  readonly mirror: FactoryMirror
  readonly send: (command: Command) => number | undefined
  readonly serverTickNow: () => number
  readonly roomListeners: Set<() => void>
}): GameSettings {
  const { name, session, mirror, send, serverTickNow, roomListeners } = page
  return {
    // The room's settings, as the server last said. Until the server has welcomed the player, the name they asked for
    // stands in for the one it gave them.
    get: () => {
      const { room } = session
      const me = session.welcomed ? (session.roster.get(mirror.playerId) ?? name) : name
      return {
        host: room.host,
        pvp: room.pvp,
        items: room.items,
        dayNight: room.dayNight,
        time: timeOfDay(room.clock, serverTickNow()),
        speed: room.clock.speed,
        isHost: room.host !== '' && room.host.toLowerCase() === me.toLowerCase(),
        fly: session.fly,
        flySpeed: session.flySpeed,
      }
    },
    // Flying: the server says whether it took (only the host flies: see `fly` in the protocol).
    setFly: (on, percent) => {
      session.flySpeed = percent
      send({ k: 'fly', on, percent })
    },
    setPvp: (on) => send({ k: 'pvp', on }),
    setItems: (on) => send({ k: 'items', on }),
    setDayNight: (on) => send({ k: 'dayNight', on }),
    setTime: (time) => send({ k: 'setTime', time }),
    setClockSpeed: (speed) => send({ k: 'clockSpeed', speed }),
    subscribe: (listener) => {
      roomListeners.add(listener)
      return () => roomListeners.delete(listener)
    },
  }
}

// Whether every number in a value is a finite number.
function finiteThroughout(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(finiteThroughout)
  if (value && typeof value === 'object') return Object.values(value).every(finiteThroughout)
  return true
}
