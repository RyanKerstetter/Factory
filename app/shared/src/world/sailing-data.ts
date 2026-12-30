import sailingData from '../../../../data/world/sailing.json' with { type: 'json' }
import { degreesField, failIn, fieldsOf, numberField, onlyFields, secondsField, type Fail } from '../core/data-check.ts'

// The wind and how a sailboat sails in it, from data/world/sailing.json (speeds in tiles a second, angles in degrees;
// see wind.ts and sailing.ts):
// - `wind`: it blows from `least` to `most`; about every `turnSeconds` it has come round to another way, and about every
//   `changeSeconds` to another strength.
// - `sail`: `power`, how hard it pulls; `noGo`, how near to straight into the wind it only flaps; `raiseSeconds`, how
//   long it takes to go all the way up; `haul`, how fast its boom is hauled in by hand, and `swing`, how fast the wind
//   swings it (degrees a second).
// - `hull`: `topSpeed`, past which it takes ever more wind to go any faster; `drag`, how fast the water slows it (the
//   share of its speed lost a second); `keel`, how hard it holds against being blown sideways; `leansAt`, how hard the
//   sail has to press it sideways to lean it right over (tiles a second, a second); `roundsUp`, how fast it turns itself
//   into the wind when leaning right over (degrees a second).
// - `rudder`: `tightestTurn`, the circle it turns in with the rudder hard over (its radius, tiles), and `fastestTurn`,
//   the most it turns (degrees a second); `swingSeconds`, how long the rudder takes to go hard over.
// - `oar`: how much a stroke speeds it up, and the most that rowing gets it to.
export type SailingData = {
  wind: { least: number; most: number; turnTicks: number; changeTicks: number }
  // Angles in radians, and what turns in radians a second.
  sail: { power: number; noGo: number; raiseTicks: number; haul: number; swing: number }
  hull: { topSpeed: number; drag: number; keel: number; leansAt: number; roundsUp: number }
  rudder: { tightestTurn: number; fastestTurn: number; swingTicks: number }
  oar: { push: number; topSpeed: number }
}

export const SAILING: Readonly<SailingData> = parseSailing(sailingData)

function parseSailing(data: unknown): SailingData {
  const FILE = 'data/world/sailing.json'
  const parts = fieldsOf(data, 'it', failIn(FILE))
  onlyFields(parts, ['wind', 'sail', 'hull', 'rudder', 'oar'], failIn(FILE))
  const part = <T>(name: string, fields: readonly string[], read: (raw: ReturnType<typeof fieldsOf>, fail: Fail) => T): T => {
    const fail = failIn(`${FILE}, ${name}`)
    const raw = fieldsOf(parts[name], 'it', fail)
    onlyFields(raw, fields, fail)
    return read(raw, fail)
  }
  return {
    wind: part('wind', ['least', 'most', 'turnSeconds', 'changeSeconds'], (raw, fail) => {
      const least = numberField(raw, 'least', fail)
      return {
        least,
        most: numberField(raw, 'most', fail, least),
        turnTicks: secondsField(raw, 'turnSeconds', fail),
        changeTicks: secondsField(raw, 'changeSeconds', fail),
      }
    }),
    sail: part('sail', ['power', 'noGo', 'raiseSeconds', 'haul', 'swing'], (raw, fail) => ({
      power: numberField(raw, 'power', fail),
      noGo: degreesField(raw, 'noGo', fail),
      raiseTicks: secondsField(raw, 'raiseSeconds', fail),
      haul: degreesField(raw, 'haul', fail),
      swing: degreesField(raw, 'swing', fail),
    })),
    hull: part('hull', ['topSpeed', 'drag', 'keel', 'leansAt', 'roundsUp'], (raw, fail) => ({
      topSpeed: numberField(raw, 'topSpeed', fail, 0.1),
      drag: numberField(raw, 'drag', fail),
      keel: numberField(raw, 'keel', fail),
      leansAt: numberField(raw, 'leansAt', fail, 0.1),
      roundsUp: degreesField(raw, 'roundsUp', fail),
    })),
    rudder: part('rudder', ['tightestTurn', 'fastestTurn', 'swingSeconds'], (raw, fail) => ({
      tightestTurn: numberField(raw, 'tightestTurn', fail, 0.1),
      fastestTurn: degreesField(raw, 'fastestTurn', fail),
      swingTicks: secondsField(raw, 'swingSeconds', fail),
    })),
    oar: part('oar', ['push', 'topSpeed'], (raw, fail) => ({
      push: numberField(raw, 'push', fail),
      topSpeed: numberField(raw, 'topSpeed', fail),
    })),
  }
}
