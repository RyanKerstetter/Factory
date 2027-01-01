import { hiss, hump, line, low, mix, shape, strike, thump, voice } from '../dsp.ts'
import { sound } from '../recipe.ts'

// Blows landing. (The attacks themselves are made as they are played: see the page's audio/live-sounds.ts.)
export const combat = {
  // On something alive: a soft, dull thump.
  'hit/animal': sound(-29, 4, (r) => mix([thump(r.vary(150), 82, 0.09), 0, 0.8], [shape(low(hiss(r, 0.06), r.vary(650)), strike(0.0015, 0.05)), 0, 1.1])),
  // On you: the blow, and a breath knocked out.
  hurt: sound(-28, 4, (r) => {
    const pitch = r.vary(150, 0.08)
    const grunt = voice(r, {
      seconds: 0.15,
      pitch: line([0, pitch * 1.15], [0.15, pitch * 0.8]),
      level: hump(0.15, 0.2, 1.5),
      mouths: [
        [
          [560, 150, 1],
          [1050, 200, 0.4],
          [2400, 350, 0.06],
        ],
      ],
      breath: 0.45,
      rough: 0.2,
      soft: 1,
    })
    return mix([thump(105, 58, 0.14), 0, 0.9], [shape(low(hiss(r, 0.07), 520), strike(0.002, 0.06)), 0, 1], [grunt, 0.02, 0.25])
  }),
}
