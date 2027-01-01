import {
  degreesField,
  fieldsOf,
  numberField,
  onlyFields,
  rangeFields,
  secondsField,
  speedField,
  ticksField,
  tilesField,
  wholeField,
  type Fail,
  type Fields,
} from '../core/data-check.ts'
import { itemFromKey } from '../items/items.ts'
import type { GolemAttacks, LichSpells, MeleeSlam, MonsterAttack, SpearThrow } from './monsters.ts'

// A fighting mob's `attack` in its file (see mobs.ts), read: its units and ticks out of tiles and seconds, every field
// checked. By its `kind`:
//
// - "blade" (a skeleton's sword), two attacks, each winding up first (shown on the ground, and by how it holds its
//   sword, so it can be got out of the way of, or stopped by a hit); after either it stands for
//   `recover` seconds, and waits `cooldown` more before it attacks again:
//   - `swing`: close in (within `reach` tiles), it raises its sword for `windup` seconds and swings it round, `arc`
//     degrees wide: everyone in that takes `damage` and is knocked back `knockback` tiles;
//   - `charge`: from further off (between `near` and `from` tiles), every `cooldown` seconds at most, it crouches with
//     its sword out for `windup` seconds, aiming where the player was `lead` seconds before (so one who keeps moving
//     is not where it goes), then dashes `distance` tiles that way at `speed` tiles a second, straight through
//     anyone in its way: each takes `damage` and is knocked back `knockback` tiles. It charges only `chance` of
//     the times it could (0 to 1, 1 if not given); otherwise it closes in to swing, and thinks again after `cooldown`.
// - "bow": it comes within `range` tiles of the player where it has a clear shot, aims for `aim` seconds and looses
//   an arrow (`item`) at `speed` tiles a second for `damage`, which flies through other monsters; then it waits
//   `cooldown` seconds. It aims where the player was `lead` seconds before, so one who keeps moving is missed.
// - "touch": it drifts after the nearest player and bursts against them for `damage`; it lasts `lifetime` seconds.
// - "melee" (a mummy, a goblin): it walks up to the player and hits them for `damage`, knocking them back `knockback`
//   tiles, every `cooldown` seconds: close enough, it draws back for `windup` seconds (0: none), throws itself up to
//   `lunge` tiles forward at the end of it (0 if not given), and hits them if they are then within `reach` tiles (its
//   size and theirs between), so one who gets away in time is missed. With `slam`, now and then (every `cooldown`
//   seconds of the slam's, the first that long into a fight) it slams instead, once the player is within `ahead` and
//   `radius` tiles of it: its arms raised for `windup` seconds, the way to them fixed as it starts, then brought down
//   on the ground `ahead` tiles in front of it, hurting everyone within `radius` tiles of there for `damage` and
//   knocking them back `knockback` tiles. With `throw` (a goblin), it throws its spear now and then instead: each time
//   it is ready to attack it picks which, a throw `chance` of the time (0.3: three throws in ten) and a blow the rest,
//   and sticks to it until it has done it. A throw is from anywhere within `range` tiles where it can see the player:
//   it draws back for `windup` seconds, aiming where the player was `lead` seconds before, and throws a spear (`item`,
//   drawn only: it keeps its own) at `speed` tiles a second for `damage`; then `cooldown` seconds before its next
//   attack.
// - "twister" (a dust elemental): it comes within `range` of the player where it can see them, gathers itself for
//   `aim` seconds and looses a twister (`item`) at where they were `lead` seconds before, at `speed` tiles a second:
//   `width` tiles across, it goes through everything (it is wind), on to `past` tiles beyond where it was aimed, and
//   sits there spinning for `linger` seconds before it dies away, hurting each player it passes through or who walks
//   into it, once, for `damage`; then the elemental waits `cooldown`.
// - "lob" (a goblin shaman): within `range` of the player where it can see them, it raises its staff for `aim`
//   seconds and lobs a spell (`item`) up and over at where the player is (or was `lead` seconds before), which comes
//   down `base` seconds plus a second for every `speed` tiles away it is (so one close by can still be got out of
//   the way of), `peak` tiles up at the top of its arc, and bursts where it lands, hurting everyone within `radius`
//   tiles for `damage`; then it waits `cooldown` seconds.
// - "sting" (a worker bee): it flies (over anything) after whoever angered its hive and stings them for `damage`
//   once it is on them, every `cooldown` seconds; its `leash` is how far from its hive it chases.
// - "queen" (a queen bee): no attack; she flies off to find a new hive when hers is gone (see bees.ts).
// - "spells": it casts (the frost lich: see the room's frost-lich.ts). Every `castEvery` seconds it begins a spell,
//   casting for `castTime` (the first `firstCast` seconds into the fight); a close one if more players are within
//   `closeRange` tiles than not, else a far one. Each spell's numbers (distances in tiles, times in seconds, angles in
//   degrees):
//   - `blizzard` (close): a whirl `radius` tiles round it for `duration`, hurting everyone in it `damage` every
//     `every` seconds, through any armour.
//   - `wisps` (close): `perPlayer` waves of frozen wisps over `over` seconds, each wave one for every player at once, on a ring
//     halfway out to the wall, never within `clear` tiles of a player nor `apart` of another wisp (see `frost-wisp`
//     for how fast they go and how hard they hit).
//   - `icicles` (far): one falls where each player stands and `extra` more within `spread` tiles of them, shown
//     `warning` seconds before they land, each hurting everyone within `radius` for `damage`.
//   - `shards` (far): `count` shards of ice fanned `arc` wide at each player, flying at `speed` tiles a second for
//     `duration`, each for `damage`.
//   - `summon`: `base` skeleton archers for one player, and `perExtraPlayer` more for each player after the first, round the edge of the hall, `chance` of the time once
//     those it called last are dead and it has cast `afterCasts` times since.
// - "golem" (the pyramid's boss: see the room's golem.ts). Once the fight is on it walks after the player it is set
//   on, and attacks (the first `firstAttack` seconds in, then `cooldown` seconds after each attack is done): if they
//   are within `closeRange` tiles, gravel or a stomp, else a launch or the laser: which of the two is picked by their `chance` (in percent; each is
//   picked that share of the time, against the two added up). Each winds up first (its
//   own pose), and nothing stops it once it has started. Distances in tiles, times in seconds, angles in degrees:
//   - `gravel` (close): it scoops up gravel for `windup`, then flings `count` bits of it (`item`, `width` across) in a
//     fan `arc` wide, at `speed` for up to `range`, for `damage` (a player is hurt once however many reach them). The
//     fan is aimed at where the player was `behind` before it throws, so one on the move is not where it goes. Then it
//     scoops again for each other player within `range`, `between` after the throw before, and flings it at them.
//   - `stomp` (close): it raises a foot for `windup`, then stamps it down, hurting everyone within `radius` of it for
//     `damage` and knocking them back `knockback`. The ground splits open from there, out to `quake.radius`, and
//     `quake.after` later the earthquake hurts everyone still within that for `quake.damage`, knocking them back
//     `quake.knockback`.
//   - `launch` (far): it draws a boulder back for `windup`, then throws `count` boulders (`item`, `width` across),
//     `between` apart, each at `speed` for up to `range`, for `damage`: each aimed straight at the player as it is
//     thrown, then off by up to `miss` degrees either way, at random. Nothing on the ground shows where. Then `others`
//     more at each other player in the fight, `pause` after the last at the one before.
//   - `laser` (far): its core glows for `windup`, a thin line of light showing where the beam will start, `lead` to one
//     side of the player, following them. Then the beam fires from its core, `length` long and `width` across, and turns
//     towards them and on past, `turn` round, the golem standing still, hurting each player it passes over for `damage`,
//     once a pass: clockwise (as the screen shows it) `clockwise` percent of the time, picked at random as it begins, and
//     the other way the rest. It turns as fast as a player running round `outrun` from the golem goes round (see
//     `laserSpin`): within that a player can keep ahead of it, further out not, unless they first come closer. It takes
//     `ease` to get up to that speed as it fires, and as long to slow to a stop at the end.
//   - `rockfall`: the first `first` into the fight, then `every` after it, and each time `faster` sooner than the last
//     time, but never sooner than `fastest`; it raises both fists for `windup` and pounds the ground, and rocks
//     (`item`) fall from the ceiling in `waves` waves (`min` to `max`, at random), `between` apart: in each, one where each player stands and
//     `rocks` more anywhere in its hall, each shown on the ground `warning` before it lands and hurting everyone
//     within `radius` of it for `damage`. It fights on as they fall.

// The fields of each kind of attack, besides `kind`.
const ATTACK_FIELDS: Readonly<Record<MonsterAttack['kind'], readonly string[]>> = {
  blade: ['swing', 'charge', 'recover', 'cooldown'],
  bow: ['range', 'aim', 'lead', 'cooldown', 'speed', 'damage', 'item'],
  touch: ['damage', 'lifetime'],
  melee: ['reach', 'windup', 'lunge', 'damage', 'cooldown', 'knockback', 'slam', 'throw'],
  lob: ['range', 'aim', 'lead', 'cooldown', 'base', 'speed', 'peak', 'radius', 'damage', 'item'],
  twister: ['range', 'aim', 'lead', 'cooldown', 'speed', 'damage', 'width', 'past', 'linger', 'item'],
  sting: ['windup', 'damage', 'cooldown'],
  queen: [],
  spells: ['castEvery', 'castTime', 'firstCast', 'closeRange', 'blizzard', 'wisps', 'icicles', 'shards', 'summon'],
  golem: ['closeRange', 'firstAttack', 'cooldown', 'gravel', 'stomp', 'launch', 'laser', 'rockfall'],
}

export function attackOf(a: Fields, fail: Fail): MonsterAttack {
  const kind = a.kind as MonsterAttack['kind']
  if (!Object.hasOwn(ATTACK_FIELDS, kind)) fail(`"attack.kind" must be one of ${Object.keys(ATTACK_FIELDS).join(', ')}`)
  onlyFields(a, ['kind', ...ATTACK_FIELDS[kind]], fail, '"attack": ')
  switch (kind) {
    case 'blade': {
      const swing = fieldsOf(a.swing, '"attack.swing"', fail)
      const charge = fieldsOf(a.charge, '"attack.charge"', fail)
      onlyFields(swing, ['reach', 'arc', 'windup', 'damage', 'knockback'], fail, '"attack.swing": ')
      onlyFields(
        charge,
        ['from', 'near', 'windup', 'lead', 'distance', 'speed', 'width', 'damage', 'knockback', 'cooldown', 'chance'],
        fail,
        '"attack.charge": ',
      )
      return {
        kind,
        swing: {
          reach: tilesField(swing, 'reach', fail),
          arc: degreesField(swing, 'arc', fail),
          windup: ticksField(swing, 'windup', fail),
          damage: numberField(swing, 'damage', fail, 1),
          knockback: tilesField(swing, 'knockback', fail),
        },
        charge: {
          from: tilesField(charge, 'from', fail),
          near: tilesField(charge, 'near', fail),
          windup: ticksField(charge, 'windup', fail),
          lead: ticksField(charge, 'lead', fail),
          distance: tilesField(charge, 'distance', fail),
          speed: speedField(charge, 'speed', fail),
          width: tilesField(charge, 'width', fail),
          damage: numberField(charge, 'damage', fail, 1),
          knockback: tilesField(charge, 'knockback', fail),
          cooldown: secondsField(charge, 'cooldown', fail),
          chance: Math.min(1, numberField(charge, 'chance', fail, 0, 1)),
        },
        recover: ticksField(a, 'recover', fail),
        cooldown: secondsField(a, 'cooldown', fail),
      }
    }
    case 'bow':
      return {
        kind,
        range: tilesField(a, 'range', fail),
        aim: ticksField(a, 'aim', fail),
        lead: ticksField(a, 'lead', fail),
        cooldown: secondsField(a, 'cooldown', fail),
        speed: speedField(a, 'speed', fail),
        damage: numberField(a, 'damage', fail, 1),
        item: itemFromKey(a.item ?? 'arrow', fail),
      }
    case 'touch':
      return { kind, damage: numberField(a, 'damage', fail, 1), lifetime: secondsField(a, 'lifetime', fail) }
    case 'melee':
      return {
        kind,
        reach: tilesField(a, 'reach', fail),
        windup: ticksField(a, 'windup', fail, 0),
        lunge: tilesField(a, 'lunge', fail, 0),
        damage: numberField(a, 'damage', fail, 1),
        cooldown: secondsField(a, 'cooldown', fail),
        knockback: tilesField(a, 'knockback', fail, 0),
        ...(a.slam !== undefined ? { slam: slamOf(fieldsOf(a.slam, '"attack.slam"', fail), fail) } : {}),
        ...(a.throw !== undefined ? { throw: throwOf(a.throw, fail) } : {}),
      }
    case 'twister':
      return {
        kind,
        range: tilesField(a, 'range', fail),
        aim: ticksField(a, 'aim', fail),
        lead: ticksField(a, 'lead', fail, 0),
        cooldown: secondsField(a, 'cooldown', fail),
        speed: speedField(a, 'speed', fail),
        damage: numberField(a, 'damage', fail, 1),
        width: tilesField(a, 'width', fail),
        past: tilesField(a, 'past', fail, 0),
        linger: ticksField(a, 'linger', fail, 0),
        item: itemFromKey(a.item, fail),
      }
    case 'lob':
      return {
        kind,
        range: tilesField(a, 'range', fail),
        aim: ticksField(a, 'aim', fail),
        lead: ticksField(a, 'lead', fail, 0),
        cooldown: secondsField(a, 'cooldown', fail),
        base: ticksField(a, 'base', fail),
        speed: speedField(a, 'speed', fail),
        peak: tilesField(a, 'peak', fail),
        radius: tilesField(a, 'radius', fail),
        damage: numberField(a, 'damage', fail, 1),
        item: itemFromKey(a.item, fail),
      }
    case 'sting':
      return { kind, windup: ticksField(a, 'windup', fail, 0), damage: numberField(a, 'damage', fail, 1), cooldown: secondsField(a, 'cooldown', fail) }
    case 'queen':
      return { kind }
    case 'spells':
      return { kind, ...spellsOf(a, fail) }
    case 'golem':
      return { kind, ...golemOf(a, fail) }
  }
}

// One of a boss's attacks (an object of its own in `attack`), with only these fields.
const partOf =
  (a: Fields, fail: Fail) =>
  (name: string, fields: readonly string[]): Fields => {
    const raw = fieldsOf(a[name], `"attack.${name}"`, fail)
    onlyFields(raw, fields, fail, `"attack.${name}": `)
    return raw
  }

function golemOf(a: Fields, fail: Fail): GolemAttacks {
  const part = partOf(a, fail)
  const gravel = part('gravel', ['chance', 'windup', 'between', 'behind', 'count', 'arc', 'speed', 'range', 'width', 'damage', 'item'])
  const stomp = part('stomp', ['chance', 'windup', 'radius', 'damage', 'knockback', 'quake'])
  const quake = fieldsOf(stomp.quake, '"attack.stomp.quake"', fail)
  onlyFields(quake, ['after', 'radius', 'damage', 'knockback'], fail, '"attack.stomp.quake": ')
  const launch = part('launch', ['chance', 'windup', 'count', 'others', 'between', 'pause', 'miss', 'speed', 'range', 'width', 'damage', 'item'])
  const laser = part('laser', ['chance', 'windup', 'lead', 'clockwise', 'outrun', 'turn', 'ease', 'length', 'width', 'damage'])
  const rockfall = part('rockfall', ['first', 'every', 'faster', 'fastest', 'windup', 'waves', 'between', 'rocks', 'warning', 'radius', 'damage', 'item'])
  return {
    closeRange: tilesField(a, 'closeRange', fail),
    firstAttack: ticksField(a, 'firstAttack', fail),
    cooldown: ticksField(a, 'cooldown', fail),
    gravel: {
      chance: numberField(gravel, 'chance', fail),
      windup: ticksField(gravel, 'windup', fail),
      between: ticksField(gravel, 'between', fail),
      behind: ticksField(gravel, 'behind', fail, 0),
      count: wholeField(gravel, 'count', fail, 1),
      arc: degreesField(gravel, 'arc', fail),
      speed: speedField(gravel, 'speed', fail),
      range: tilesField(gravel, 'range', fail),
      width: tilesField(gravel, 'width', fail),
      damage: numberField(gravel, 'damage', fail, 1),
      item: itemFromKey(gravel.item, fail),
    },
    stomp: {
      chance: numberField(stomp, 'chance', fail),
      windup: ticksField(stomp, 'windup', fail),
      radius: tilesField(stomp, 'radius', fail),
      damage: numberField(stomp, 'damage', fail, 1),
      knockback: tilesField(stomp, 'knockback', fail, 0),
      quake: {
        after: ticksField(quake, 'after', fail),
        radius: tilesField(quake, 'radius', fail),
        damage: numberField(quake, 'damage', fail, 1),
        knockback: tilesField(quake, 'knockback', fail, 0),
      },
    },
    launch: {
      chance: numberField(launch, 'chance', fail),
      windup: ticksField(launch, 'windup', fail),
      count: wholeField(launch, 'count', fail, 1, 1),
      others: wholeField(launch, 'others', fail, 0),
      between: ticksField(launch, 'between', fail, 0),
      pause: ticksField(launch, 'pause', fail, 0),
      miss: degreesField(launch, 'miss', fail, 0),
      speed: speedField(launch, 'speed', fail),
      range: tilesField(launch, 'range', fail),
      width: tilesField(launch, 'width', fail),
      damage: numberField(launch, 'damage', fail, 1),
      item: itemFromKey(launch.item, fail),
    },
    laser: {
      chance: numberField(laser, 'chance', fail),
      windup: ticksField(laser, 'windup', fail),
      lead: degreesField(laser, 'lead', fail),
      clockwise: numberField(laser, 'clockwise', fail),
      outrun: (() => {
        const outrun = tilesField(laser, 'outrun', fail)
        return outrun > 0 ? outrun : fail('"attack.laser.outrun" must be above 0')
      })(),
      turn: degreesField(laser, 'turn', fail),
      ease: ticksField(laser, 'ease', fail, 0),
      length: tilesField(laser, 'length', fail),
      width: tilesField(laser, 'width', fail),
      damage: numberField(laser, 'damage', fail, 1),
    },
    rockfall: {
      first: ticksField(rockfall, 'first', fail),
      every: secondsField(rockfall, 'every', fail),
      faster: ticksField(rockfall, 'faster', fail, 0),
      fastest: secondsField(rockfall, 'fastest', fail, 1),
      windup: ticksField(rockfall, 'windup', fail),
      waves: (() => {
        const waves = rangeFields(fieldsOf(rockfall.waves, '"attack.rockfall.waves"', fail), fail, undefined, '"attack.rockfall.waves": ')
        return waves.min >= 1 ? waves : fail('"attack.rockfall.waves": "min" must be 1 or more')
      })(),
      between: ticksField(rockfall, 'between', fail),
      rocks: wholeField(rockfall, 'rocks', fail),
      warning: Math.max(1, ticksField(rockfall, 'warning', fail)),
      radius: tilesField(rockfall, 'radius', fail),
      damage: numberField(rockfall, 'damage', fail, 1),
      item: itemFromKey(rockfall.item, fail),
    },
  }
}

function spellsOf(a: Fields, fail: Fail): LichSpells {
  const part = partOf(a, fail)
  const blizzard = part('blizzard', ['radius', 'duration', 'every', 'damage'])
  const wisps = part('wisps', ['perPlayer', 'over', 'clear', 'apart'])
  const icicles = part('icicles', ['warning', 'radius', 'damage', 'extra', 'spread'])
  const shards = part('shards', ['count', 'arc', 'speed', 'duration', 'damage'])
  const summon = part('summon', ['chance', 'afterCasts', 'base', 'perExtraPlayer'])
  return {
    castEvery: secondsField(a, 'castEvery', fail),
    castTime: secondsField(a, 'castTime', fail),
    firstCast: secondsField(a, 'firstCast', fail),
    closeRange: tilesField(a, 'closeRange', fail),
    blizzard: {
      radius: tilesField(blizzard, 'radius', fail),
      duration: secondsField(blizzard, 'duration', fail),
      every: secondsField(blizzard, 'every', fail),
      damage: numberField(blizzard, 'damage', fail),
    },
    wisps: {
      perPlayer: wholeField(wisps, 'perPlayer', fail),
      over: secondsField(wisps, 'over', fail),
      clear: tilesField(wisps, 'clear', fail),
      apart: tilesField(wisps, 'apart', fail),
    },
    icicles: {
      warning: secondsField(icicles, 'warning', fail),
      radius: tilesField(icicles, 'radius', fail),
      damage: numberField(icicles, 'damage', fail),
      extra: wholeField(icicles, 'extra', fail),
      spread: tilesField(icicles, 'spread', fail),
    },
    shards: {
      count: wholeField(shards, 'count', fail, 1),
      arc: degreesField(shards, 'arc', fail),
      speed: speedField(shards, 'speed', fail),
      duration: secondsField(shards, 'duration', fail),
      damage: numberField(shards, 'damage', fail),
    },
    summon: {
      chance: numberField(summon, 'chance', fail),
      afterCasts: wholeField(summon, 'afterCasts', fail),
      base: wholeField(summon, 'base', fail),
      perExtraPlayer: wholeField(summon, 'perExtraPlayer', fail),
    },
  }
}

// A spear thrown now and then (see `throw` under "melee" above).
function throwOf(value: unknown, fail: Fail): SpearThrow {
  const thrown = fieldsOf(value, '"attack.throw"', fail)
  onlyFields(thrown, ['range', 'windup', 'lead', 'speed', 'damage', 'cooldown', 'chance', 'item'], fail, '"attack.throw": ')
  return {
    range: tilesField(thrown, 'range', fail),
    windup: ticksField(thrown, 'windup', fail),
    lead: ticksField(thrown, 'lead', fail),
    speed: speedField(thrown, 'speed', fail),
    damage: numberField(thrown, 'damage', fail, 1),
    cooldown: secondsField(thrown, 'cooldown', fail),
    chance: Math.min(1, numberField(thrown, 'chance', fail, 0, 1)),
    item: itemFromKey(thrown.item, fail),
  }
}

function slamOf(slam: Fields, fail: Fail): MeleeSlam {
  onlyFields(slam, ['windup', 'ahead', 'radius', 'damage', 'knockback', 'cooldown'], fail, '"attack.slam": ')
  return {
    windup: ticksField(slam, 'windup', fail),
    ahead: tilesField(slam, 'ahead', fail, 0),
    radius: tilesField(slam, 'radius', fail),
    damage: numberField(slam, 'damage', fail, 1),
    knockback: tilesField(slam, 'knockback', fail, 0),
    cooldown: secondsField(slam, 'cooldown', fail),
  }
}
