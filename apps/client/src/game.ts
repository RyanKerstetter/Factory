import {
  airTemperatureAt,
  animalDef,
  BOSS_MASS,
  coldSpeedPercent,
  daylightAt,
  frostOf,
  getItem,
  isFoggedAt,
  dungeonKindAt,
  isInDungeons,
  MONSTER_MASS,
  monsterDef,
  overlapsSolid,
  PLAYER_HALF_SIZE,
  PLAYER_MASS,
  REFUSALS,
  slowIn,
  solidIn,
  SUB,
  TICK_MS,
  tileOfUnits,
  timeOfDay,
  withPush,
  type AnimalInfo,
  type Command,
  type MonsterInfo,
  type TerrainSettings,
} from '../../../packages/shared/src/index.ts'
import { Sounds } from './audio/sounds.ts'
import { Zoom } from './camera.ts'
import { connect, connectLocal, type ConnectionHandlers } from './connection.ts'
import { CreatureTracks } from './creature-tracks.ts'
import { DesyncDumps } from './desync-diff.ts'
import { FactoryMirror } from './factory-mirror.ts'
import { FrameTimer } from './frame-timer.ts'
import { Animals } from './game/animals.ts'
import { Attacks } from './game/attacks.ts'
import { BuildingViews } from './game/building-views.ts'
import { OpenPanel, Pointer, Selection, Session, tilesOf, type Game } from './game/context.ts'
import { Controls } from './game/controls.ts'
import { Crafting } from './game/crafting.ts'
import { Crucible, CRUCIBLE_PANEL } from './game/crucible.ts'
import { hearLunchboxes, Lunchbox, LUNCHBOX_PANEL } from './game/lunchbox.ts'
import { Bugs } from './game/bugs.ts'
import { DebugInfo } from './game/debug.ts'
import { Effects } from './game/effects.ts'
import { Footsteps } from './game/footsteps.ts'
import { Monsters } from './game/monsters.ts'
import { Pets, type TrackedPet } from './game/pets.ts'
import { overlayView } from './game/overlay.ts'
import { PageUi } from './game/page-ui.ts'
import { PlayerViews } from './game/players.ts'
import { ropeEnd } from './game/ropes.ts'
import { Shots } from './game/shots.ts'
import { Traps } from './game/traps.ts'
import { Use } from './game/use.ts'
import { Travel } from './game/waystones.ts'
import { HeldKeys } from './input.ts'
import { LightTracker } from './light-tracker.ts'
import { ritualLights } from './ritual-timeline.ts'
import { LocalPlayer } from './local-player.ts'
import { Prediction } from './prediction.ts'
import { RaftTracks } from './raft-tracks.ts'
import { REMOTE_DELAY_TICKS, RemotePlayers } from './remote-players.ts'
import type { AttackView, WorldFrame } from './render3d/frame.ts'
import { createThreeView } from './render3d/three-view.ts'
import { skyLightLevel } from './render3d/lighting.ts'
import { hallSnowIntensity, snowIntensity } from './render3d/snowfall.ts'
import { Settings } from './settings.ts'
import { createBossBar } from './ui/boss-bar-view.ts'
import { createDebugOverlay } from './ui/debug-overlay.ts'
import { copyText, element } from './ui/dom.ts'
import { createFrostView } from './ui/frost-view.ts'
import { createHotbarView } from './ui/hotbar-view.ts'
import { createHudView } from './ui/hud-view.ts'
import { prepareIcons } from './ui/icons.ts'
import { createInventoryPanels } from './ui/inventory-view.ts'
import { createMapView } from './ui/map-view.ts'
import { createPetMenu } from './ui/pet-menu-view.ts'
import { createPauseMenu } from './ui/pause-menu-view.ts'
import { createSnowstorm } from './ui/snowstorm-view.ts'
import { createTooltips } from './ui/tooltip.ts'
import { createWaystonePanel } from './ui/waystone-view.ts'

export type GameOptions = {
  container: HTMLElement
  code: string
  name: string
  // Singleplayer: the world is run in this browser (see connectLocal), from this seed and land, and nobody else can
  // join.
  local?: { seed: number; terrain?: TerrainSettings }
  // The player is going back to the menu: they chose to, or the game was lost. The message says why, if anything.
  onLeave: (message?: string, isError?: boolean) => void
}

// How often the page's own elements are brought up to date, and the debug text.
const UI_MS = 100
const DEBUG_MS = 250
// How long to wait for the server's welcome before giving up.
const CONNECT_TIMEOUT_MS = 12_000
// Refusals answered with a sound only.
const QUIET_REFUSALS: ReadonlySet<string> = new Set(['busy', 'noWork', 'needsTool', 'noRecipe', 'notFood', 'fullHealth', 'eatTooSoon'])
// How long a command can go unanswered before the player is told something is wrong.
const STALL_WARN_MS = 6_000

// Runs one game: the connection, the page's copy of the world, the player's input, and each frame. It makes the parts
// of a game (game/; see context.ts for what they share) and ties them to the server's messages, to the page's elements
// (ui/) and to each other; each frame it gathers what they would draw and hands it to the 3D view (render3d/). It draws
// nothing itself.
export async function startGame({ container, code, name, onLeave, local: solo }: GameOptions): Promise<() => void> {
  const root = element('div', 'game')
  const stage = element('div', 'game-stage')
  const hudRoot = element('div', 'game-hud')
  root.append(stage, hudRoot)
  container.replaceChildren(root)

  const settings = new Settings()
  const view = await createThreeView(stage)
  // The metals' pictures, painted from their base pictures (see ui/icons.ts).
  await prepareIcons()

  let disposed = false
  const session = new Session(solo ? 'Singleplayer' : code)
  const selection = new Selection()
  const open = new OpenPanel()
  const pointer = new Pointer(view)
  const local = new LocalPlayer()
  const remotes = new RemotePlayers()
  const prediction = new Prediction()
  const keys = new HeldKeys(settings)
  const sounds = new Sounds()
  sounds.setLevels({ ...settings.volumes, muted: settings.muted })
  const animalTracks = new CreatureTracks<AnimalInfo>()
  const monsterTracks = new CreatureTracks<MonsterInfo>()
  const petTracks = new CreatureTracks<TrackedPet>()
  const raftTracks = new RaftTracks()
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
  const hud = createHudView(hudRoot, () => void copyInvite())
  const map = createMapView(hudRoot)
  // The snow blowing over the view in the cold, and the frost creeping over it as the player's body cools.
  const snow = createSnowstorm(stage)
  const frost = createFrostView(stage)
  const bossBar = createBossBar(hudRoot)
  hud.setConnecting(solo ? 'Making the world…' : `Connecting to ${code}…`)
  const hotbar = createHotbarView(hudRoot, (slot) => {
    selection.slot = slot
  })
  const waystonePanel = createWaystonePanel(hudRoot, {
    rename: (id, waystoneName) => send({ k: 'rename', id, name: waystoneName }),
    // Picking where to go sets off, and the panel closes.
    travel: (from, to) => {
      travel.go(from, to)
      open.close()
    },
    close: () => open.close(),
  })
  const panels = createInventoryPanels(hudRoot, {
    take: (id, item, max) => {
      if (id === CRUCIBLE_PANEL) return crucible.take(item, max)
      if (id === LUNCHBOX_PANEL) return lunchbox.take(item, max)
      send({ k: 'take', id, item, max })
      sounds.play('move')
    },
    put: (id, item, max, slot) => {
      if (id === CRUCIBLE_PANEL) return slot === undefined ? undefined : crucible.put(slot, max)
      if (id === LUNCHBOX_PANEL) return slot === undefined ? undefined : lunchbox.put(slot, max)
      send({ k: 'put', id, item, max, ...(slot !== undefined ? { slot } : {}) })
      sounds.play('move')
    },
    chest: (id, action) => {
      send({ k: 'chest', id, action })
      sounds.play('pickup')
    },
    rename: (id, chestName) => send({ k: 'rename', id, name: chestName }),
    give: (item, count) => {
      send({ k: 'give', item, count })
      sounds.play('pickup')
    },
    slot: (from, to, count) => {
      // Into the open crucible, or out of it (it has no slots of its own to move between).
      if (to.id === CRUCIBLE_PANEL && from.id === 0) return crucible.put(from.i, count)
      if (from.id === CRUCIBLE_PANEL && to.id === 0) return crucible.takeAt(from.i)
      if (from.id === CRUCIBLE_PANEL || to.id === CRUCIBLE_PANEL) return
      // Into the open lunchbox (onto the slot it is dropped on), or out of it (nor does it move things between its own).
      if (to.id === LUNCHBOX_PANEL && from.id === 0) return lunchbox.put(from.i, count, to.i)
      if (from.id === LUNCHBOX_PANEL && to.id === 0) return lunchbox.takeAt(from.i, count)
      if (from.id === LUNCHBOX_PANEL || to.id === LUNCHBOX_PANEL) return
      send({ k: 'slot', from, to, count })
      sounds.play('move')
    },
    drop: (from, count, screen) => {
      if (from.id === CRUCIBLE_PANEL || from.id === LUNCHBOX_PANEL) return
      const rect = view.canvas.getBoundingClientRect()
      const at = view.pick({ x: screen.x - rect.left, y: screen.y - rect.top })
      send({ k: 'drop', from, count, x: Math.round(at.x * SUB), y: Math.round(at.y * SUB) })
    },
    craft: (recipe, times) => crafting.byHand(recipe, times),
    press: (id, buttonId) => crafting.pressMachine(id, buttonId),
    recipe: (id, index, times) => crafting.machineRecipe(id, index, times),
    select: (slot) => {
      selection.slot = slot
    },
    close: () => open.close(),
  })
  const debugOverlay = createDebugOverlay(hudRoot)

  // ---- the world and the connection

  // Those to tell when the room's settings change (the pause menu's settings, while they are open).
  const roomListeners = new Set<() => void>()
  const desyncs = new DesyncDumps(import.meta.env.DEV)
  // What the server tells of, as the page's copy of the world reaches each tick (see factory-mirror.ts), goes to the
  // part of the game it is for.
  const mirror = new FactoryMirror({
    onWelcome: (welcome) => {
      session.welcomed = true
      if (welcome.name) session.worldName = welcome.name
      hud.setConnecting(undefined)
    },
    onRoster: (players) => {
      // Who has come and gone since the last time (not everyone already here, the first time).
      const { joined, left } = session.setRoster(players)
      for (const [id, playerName] of joined) if (id !== mirror.playerId) hud.notice(`${playerName} joined the game`)
      for (const playerName of left) hud.notice(`${playerName} left the game`)
    },
    onRoom: (room) => {
      session.room = room
      for (const listener of roomListeners) listener()
    },
    // A player hurt by another: it flashes red with the damage rising off it; knocked out, it wakes up where it last
    // slept.
    onHurt: ({ id, amount, died, poison }) => {
      const now = performance.now()
      playerViews.hurt(id, now)
      const spot = id === mirror.playerId ? local.position : remotes.positionOf(id, game.remoteTick)
      if (spot) effects.damage(spot.x / SUB, spot.y / SUB, amount, now, poison === true)
      // Hurt yourself: a thud and a grunt; someone else, the dull thump of the hit, from where they are.
      if (id === mirror.playerId) sounds.play('hurt')
      else if (spot) sounds.play('hit/animal', { ...tilesOf(spot), other: true })
      if (died) hud.toast(id === mirror.playerId ? 'You were knocked out, and woke up where you last slept (or back at the start).' : `${session.roster.get(id) ?? 'Someone'} was knocked out.`)
    },
    // The player has truesight: the far islands' fog lifts (and they are told so, having just eaten what gives it).
    onSight: () => {
      session.truesight = true
      if (session.expectingSight) hud.toast('The fog over the far islands lifts: you can see your way there now.')
      session.expectingSight = false
    },
    // What the player ate that is still working on them: shown in the buff bar, each wearing off when the server said.
    onEffects: (list) => {
      const now = performance.now()
      session.effects = list.map(([kind, item, left, total]) => ({ kind, item, until: now + left * TICK_MS, total: total * TICK_MS }))
    },
    onFly: (percent) => {
      session.fly = percent
      for (const listener of roomListeners) listener()
    },
    // A target dummy hit (by anyone): it sways, with how hard rising off it.
    onDummyHit: (id, amount) => {
      const dummy = mirror.world.entity(id)
      if (!dummy) return
      const now = performance.now()
      effects.shake(id, now)
      effects.damage(dummy.x + 0.5, dummy.y + 0.5, amount, now)
    },
    onAnimal: (info) => animals.heard(info),
    onAnimalGone: (id, died, poison) => animals.gone(id, died, poison),
    onGear: (gear) => playerViews.dress(gear),
    onSwung: (swing) => {
      attacks.swung(swing)
      playerViews.turn(swing.id, swing.angle)
    },
    onMonster: (info) => monsters.heard(info),
    onMonsterGone: (id, died, poison) => monsters.gone(id, died, poison),
    onPet: (info) => pets.heard(info),
    onPetGone: (id) => pets.gone(id),
    onBug: (info) => bugs.heard(info),
    onBugGone: (id) => bugs.gone(id),
    onDug: (tiles, on) => bugs.dug(tiles, on),
    onTrap: (trap) => traps.heard(trap),
    onSpell: (spell) => monsters.spell(spell),
    onWaystones: (list) => {
      session.waystones = list
    },
    onPipeNet: (id, net) => {
      session.pipeNet = { id, net }
    },
    onWarp: (warp) => travel.started(warp),
    onWarpEnd: (id, arrived) => travel.ended(id, arrived),
    onSleep: (sleep) => playerViews.sleep(sleep, performance.now()),
    onResult: (result) => {
      prediction.settle(result.seq)
      travel.answered(result)
      // A punch a little too soon after the last is simply not counted; it is not worth a message. Crafting and eating
      // that cannot be done only make their sound.
      if (!result.ok && result.why && QUIET_REFUSALS.has(result.why)) sounds.play('craft/fail')
      else if (!result.ok && result.why && result.why !== 'tooSoon') hud.toast(REFUSALS[result.why], 'error')
    },
    onPlayerInventory: (inventory, lunch) => {
      hearLunchboxes(lunch)
      const gained = session.setInventory(inventory)
      for (const { item, count } of gained) hud.pickup(`+${count} ${getItem(item).name}`)
      if (gained.length > 0) sounds.play('pickup')
    },
    onDesync: (report, snapshot) => {
      connection.sendDesync(report)
      desyncs.found(report, snapshot)
    },
    onDump: (chunk, tick, server) => desyncs.compare(chunk, tick, server),
  })

  // The tick of the last state message heard (they can come out of order: an older one is passed over).
  let lastStateTick = -1
  const handlers: ConnectionHandlers = {
    onLog: (message) => mirror.receiveLog(message),
    onState: (state) => {
      if (state.t <= lastStateTick) return
      lastStateTick = state.t
      mirror.noteState(state.t, state.s)
      raftTracks.update(state.t, state.r ?? [], state.q ?? [])
      crafting.heard(state.c, performance.now())
      const self = state.p.find((player) => player[0] === mirror.playerId)
      const aboard = state.o ? { raft: state.o[0], x: state.o[1], y: state.o[2] } : undefined
      if (self && mirror.started) {
        if (!session.placed) {
          local.place({ x: self[1], y: self[2] }, aboard)
          session.placed = true
        } else local.reconcile({ x: self[1], y: self[2] }, state.a, aboard, state.v ? { x: state.v[0], y: state.v[1] } : undefined)
      }
      remotes.update(state.t, state.p, mirror.playerId)
      animalTracks.update(state.t, state.n ?? [])
      monsterTracks.update(state.t, state.m ?? [])
      petTracks.update(state.t, state.e ?? [])
      bugs.update(state.t, state.g ?? [])
      shots.update(state.t, state.j ?? [])
      if (state.h !== undefined) session.health = state.h
      if (state.b !== undefined) session.bodyTenths = state.b
      session.hallAir = state.w
    },
    onError: (message) => {
      if (!session.welcomed) leave(message, true)
      else hud.toast(message, 'error')
    },
    onDisconnect: () => leave('The connection to the game was lost.', true),
  }
  // Online, the game server; in singleplayer, the world run in this browser.
  const connection = solo ? connectLocal(solo.seed, name, handlers, solo.terrain) : connect(code, name, handlers)
  // The server's tick now, as near as the page can tell: by the connection's clock once it has one; until then, the
  // room's clock's.
  const serverTickNow = (now = performance.now()): number => (connection.clock.ready ? connection.clock.serverTick(now) : session.room.clock.at)
  const connectTimer = setTimeout(() => {
    if (!session.welcomed) leave(solo ? 'The world could not start in this browser.' : 'Could not reach the game server.', true)
  }, CONNECT_TIMEOUT_MS)

  const pause = createPauseMenu(
    hudRoot,
    settings,
    { onCopyInvite: () => void copyInvite(), onLeave: () => leave(), onRespawn: (at) => send({ k: 'respawn', at }) },
    {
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
    },
  )
  const unsubscribeSettings = settings.subscribe(() => {
    sounds.setLevels({ ...settings.volumes, muted: settings.muted })
  })

  // ---- the parts of the game (see game/)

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
    animalTracks,
    monsterTracks,
    petTracks,
    raftTracks,
    session,
    selection,
    open,
    pointer,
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
  const effects = new Effects(sounds)
  const attacks = new Attacks(game, effects)
  const animals = new Animals(game, effects)
  const monsters = new Monsters(game, effects)
  const pets = new Pets(game)
  // The menu over the player's own pet (held open with the right mouse button: see Controls).
  const petMenu = createPetMenu()
  hudRoot.append(petMenu.root)
  const shots = new Shots(sounds, effects)
  const traps = new Traps(sounds)
  const travel = new Travel(game)
  const buildingViews = new BuildingViews(game, effects)
  const playerViews = new PlayerViews(game, attacks)
  const footsteps = new Footsteps(game)
  const use = new Use(game, stage)
  const crafting = new Crafting(game)
  const crucible = new Crucible(game)
  const lunchbox = new Lunchbox(game)
  const bugs = new Bugs(game)
  // What each part of a frame takes, for the debug view.
  const timer = new FrameTimer()
  const debug = new DebugInfo(game, timer, () => zoom.drawn)
  const pageUi = new PageUi(game, { map, bossBar, hotbar, panels, waystonePanel }, { crafting, crucible, lunchbox, travel, use })
  const disposeTooltips = createTooltips(hudRoot)
  const controls = new Controls(game, { keys, zoom, attacks, use, pageUi, map, panels, debug, pets, petMenu })
  // Closing the tab while playing (Ctrl+W, which a page cannot take for itself, or the tab's ×) or reloading asks first:
  // the browser's own "Leave site?".
  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    event.preventDefault()
    event.returnValue = ''
  }
  window.addEventListener('beforeunload', onBeforeUnload)

  // ---- the player, in the page's copy of the world

  // The player walks into what the page's copy of the world says is solid, and is pushed out of it, and is slowed by
  // what it says is slow (bushes). Without truesight, the far islands' fog is as solid as a wall (as on the server).
  const solid = solidIn(mirror.world, () => (mirror.started ? mirror.terrain : undefined))
  local.solid = (x, y) => (!session.truesight && mirror.started && mirror.terrain !== undefined && isFoggedAt(mirror.terrain, x, y) ? true : solid(x, y))
  local.slow = slowIn(mirror.world)
  // Freezing, the player is slowed here as on the server (see cold.ts), by how cold the server says its body is.
  local.speedPercent = () => coldSpeedPercent(session.bodyTenths)
  // Flying (the host, from the settings), as the server last said.
  local.flying = () => session.fly
  // The rafts, where they are drawn, to step aboard and ride; and the land, to step off one onto.
  local.rafts = () => raftTracks.posesAt(game.remoteTick)
  local.canLand = (point) => {
    const isSolid = local.solid
    return isSolid !== undefined && isSolid(tileOfUnits(point.x), tileOfUnits(point.y)) === false && !overlapsSolid(point, isSolid)
  }
  // The animals, the monsters and the other players, where they are drawn, which the player is pushed off when on top
  // of them.
  local.crowd = () => {
    const crowd: Array<{ x: number; y: number; half: number; mass: number }> = []
    for (const { info, x, y } of animalTracks.drawn()) {
      const def = animalDef(info.kind)
      crowd.push({ x, y, half: def.halfSize, mass: def.mass })
    }
    for (const { info, x, y } of monsterTracks.drawn()) {
      const def = monsterDef(info.kind)
      // Wisps are not bodies: they burst against whoever they touch; nor is the golem up in the air in a leap.
      if (def.attack.kind !== 'touch' && info.act?.k !== 'airborne') crowd.push({ x, y, half: def.halfSize, mass: def.boss ? BOSS_MASS : MONSTER_MASS })
    }
    for (const remote of remotes.positionsAt(game.remoteTick)) crowd.push({ x: remote.x, y: remote.y, half: PLAYER_HALF_SIZE, mass: PLAYER_MASS })
    return crowd
  }
  // The animals this player leads, which the rope pulls the player towards.
  local.tethers = () => animals.tethers()

  // ---- each frame

  let lastFrameAt = performance.now()
  let localClock = 0
  let lastUiAt = 0
  let lastDebugAt = 0
  // When the player was last told the game is not answering.
  let stallWarnedAt = Number.NEGATIVE_INFINITY
  // The light of fires and torches round the player (see light-tracker.ts).
  const lights = new LightTracker()

  // The time of day now, by the room's clock at the server's tick, and how much daylight there is (see daylight.ts);
  // with day and night off, no time, and all the light. Underground, in the dungeons, there is no day or night: always
  // the light it had before there was any.
  const daylightNow = (now: number): { daylight: number; time?: number } => {
    if (!session.room.dayNight || isInDungeons(tileOfUnits(local.position.x), tileOfUnits(local.position.y))) return { daylight: 1 }
    const time = timeOfDay(session.room.clock, serverTickNow(now))
    return { daylight: daylightAt(time), time }
  }

  // The attacks being made and what they leave (see AttackView), each part in the order it is drawn: this player's
  // swishes at x, y (tiles), the others' as drawn at `tick`.
  const attackView = (now: number, x: number, y: number, tick: number): AttackView => {
    const drawn: AttackView = { marks: [], swishes: [], shots: [], sparks: [], numbers: [], puffs: [] }
    attacks.drawSwishes(drawn.swishes, now, x, y, tick)
    effects.drawHits(drawn, now)
    if (debug.on) drawn.marks.push(...debug.hitboxes(x, y, tick))
    monsters.drawActs(drawn, now)
    shots.draw(drawn, now, tick)
    effects.drawBursts(drawn.puffs, now)
    return drawn
  }

  const frame = (): void => {
    if (disposed) return
    const now = performance.now()
    const elapsed = Math.min(250, now - lastFrameAt)
    lastFrameAt = now
    const clock = connection.clock
    // The view drew the last frame after this was last called.
    timer.add('render', view.stats().renderMs)
    timer.start(now)

    // The player's own movement, a tick at a time, sent as it is played. While the game is paused, an attack is made,
    // or the player travels by waystone or pours metal, they stand still; a step an attack takes (a lunge, a dash) moves
    // them instead of the keys; and attacking slows them (see Attacks.keyFlags).
    if (session.placed && clock.ready) {
      localClock = Math.min(localClock + elapsed, TICK_MS * 6)
      while (localClock >= TICK_MS) {
        localClock -= TICK_MS
        const at = performance.now()
        const push = attacks.nextPush()
        const still = pause.isOpen || attacks.holdsStill(at) || travel.holds(at) || playerViews.sleeping(mirror.playerId, at)
        connection.sendInputs(local.step(push ? withPush(0, push.angle, push.speed) : still ? 0 : keys.movement() | attacks.keyFlags(at)))
        footsteps.step()
      }
    }

    timer.lap('input')

    // The world, as soon as it can be: every tick the server's log is complete for is simulated now, so what the player
    // did shows a round trip after they did it, and no later. (A long way behind, after a stall, it catches up a slice
    // at a time, so a frame is never held up for long.)
    let alpha = 1
    if (mirror.started && clock.ready) {
      const behind = mirror.through - mirror.simTick
      const deadline = now + 8
      let steps = 0
      while (mirror.canStep()) {
        mirror.step()
        steps++
        if (behind > 10 && (steps & 15) === 0 && performance.now() > deadline) break
      }
      alpha = Math.min(1, Math.max(0, clock.arrivalTick(now) - mirror.simTick))
    }
    timer.lap('world')

    // The animals, drawn a little in the past like the other players, and the one under the mouse.
    const remoteTick = clock.ready ? clock.arrivalTick(now) - REMOTE_DELAY_TICKS : 0
    game.remoteTick = remoteTick
    const animalList = animals.views(remoteTick, now)
    pointer.animal = animalList.find((animal) => animal.hovered)?.id

    // Holding the left button charges the weapon's charged attack, or attacks again as the cooldown allows.
    attacks.update(now, controls.leftDown && !pause.isOpen)

    // The camera follows the player, drawn between its last two ticks (aboard a raft, on it as it is drawn now), and
    // eased onto where the server last put it right (see `LocalPlayer.smoothing`).
    local.follow()
    const t = localClock / TICK_MS
    const smoothing = local.smoothing(now)
    const playerX = local.previous.x + (local.position.x - local.previous.x) * t + smoothing.x
    const playerY = local.previous.y + (local.position.y - local.previous.y) * t + smoothing.y
    // Sounds are heard from where the player is; the other players' footsteps from where they walk.
    sounds.listen(playerX / SUB, playerY / SUB)
    footsteps.othersAt(remoteTick)
    // (Thrown about while the screen shakes: see Effects.quake.)
    const quake = effects.quakeOffset(now)
    view.look({ x: playerX / SUB + quake.x, y: playerY / SUB + quake.y }, zoom.ease(performance.now()))

    const rituals = buildingViews.rituals(alpha)
    const buildings = buildingViews.buildings(remoteTick, rituals)
    const removing = prediction.removals()
    // The cold: frost creeping over the view as the body cools, and the white haze of the snow in cold air, as heavy as
    // the snow (see snowIntensity): none in the dungeons, but for the frost lich's rooms as it is fought, colder and
    // colder. The snow itself falls in the world (see render3d/snowfall.ts).
    if (mirror.terrain) {
      const position = { x: Math.round(playerX), y: Math.round(playerY) }
      const inside = dungeonKindAt(tileOfUnits(position.x), tileOfUnits(position.y))
      frost.update(frostOf(session.bodyTenths / 10), elapsed)
      snow.update(session.hallAir !== undefined ? hallSnowIntensity(session.hallAir) : inside ? 0 : snowIntensity(airTemperatureAt(mirror.terrain, position.x / SUB, position.y / SUB)), elapsed, skyLightLevel())
    }
    const players = playerViews.views(playerX, playerY, remoteTick, now)
    // The pets; and each player petting theirs, so posed.
    const petList = pets.views(remoteTick, now)
    pets.poseOwners(players, petList)
    const worldFrame: WorldFrame = {
      terrain: mirror.terrain,
      fogLifted: session.truesight,
      buildings,
      removingIds: removing,
      shaking: effects.shaking(now),
      now,
      alpha,
      players,
      drops: buildingViews.drops(alpha, now),
      animals: animalList,
      monsters: monsters.views(remoteTick, now),
      pets: petList,
      bugs: bugs.views(remoteTick),
      dug: bugs.dugTilesView,
      traps: traps.views(now),
      rafts: raftTracks.posesAt(remoteTick).map(({ id, pose }) => {
        const on = raftTracks.ropes.get(id)
        const rope = on ? ropeEnd(game, on.leader, on.post, remoteTick) : undefined
        return { id, x: pose.x / SUB, y: pose.y / SUB, angle: pose.angle, ...(rope ? { rope } : {}) }
      }),
      attacks: attackView(now, playerX / SUB, playerY / SUB, remoteTick),
      overlay: overlayView(game, attacks, use, buildings),
      rituals,
      warps: travel.views(now, playerX / SUB, playerY / SUB, remoteTick),
      warpFlashes: travel.flashViews(now),
      ...daylightNow(now),
      ...(session.hallAir !== undefined ? { hallAir: session.hallAir } : {}),
      // The light round the player, with the players where they are (who open the doors they come to) and what each
      // holds (a torch).
      light: lights.update(mirror.world, playerX, playerY, [local.position, ...remotes.positionsAt(remoteTick)], players, ritualLights(rituals, now)),
      ...(debug.on ? { debug: debug.view() } : {}),
    }
    timer.lap('scene')
    view.draw(worldFrame)
    timer.lap('draw')

    if (open.building !== undefined) panels.setProgress(buildingViews.workProgress(alpha))
    else if (open.inventory && crafting.isMaking) panels.setHandProgress(crafting.handFraction())

    if (now - lastUiAt >= UI_MS) {
      lastUiAt = now
      prediction.expire(now)
      // Commands waiting a long time for their answer: the server is not hearing them (or not answering), so say so
      // rather than leaving the player wondering why nothing they do takes effect.
      const oldest = prediction.oldestSentAt()
      if (oldest !== undefined && now - oldest > STALL_WARN_MS && now - stallWarnedAt > STALL_WARN_MS * 3) {
        stallWarnedAt = now
        hud.toast('The game has not answered for a while: what you do may not be taking effect. Leaving and joining again will fix it.', 'error')
      }
      pageUi.update()
    }
    if (now - lastDebugAt >= DEBUG_MS) {
      lastDebugAt = now
      debugOverlay.update(debug.on ? debug.lines(now) : undefined)
    }
    timer.lap('ui')
    timer.end()
  }
  view.start(frame)

  // ---- leaving

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    clearTimeout(connectTimer)
    connection.close()
    controls.dispose()
    disposeTooltips()
    window.removeEventListener('beforeunload', onBeforeUnload)
    map.dispose()
    unsubscribeSettings()
    pause.dispose()
    panels.dispose()
    snow.dispose()
    frost.dispose()
    sounds.dispose()
    view.destroy()
  }
  const leave = (message?: string, isError = false): void => {
    if (disposed) return
    dispose()
    onLeave(message, isError)
  }

  return dispose
}

// Whether every number in a value is a finite number.
function finiteThroughout(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(finiteThroughout)
  if (value && typeof value === 'object') return Object.values(value).every(finiteThroughout)
  return true
}
