// How each liquid looks on the page: its colour (in a barrel, see models/machines.ts), the class it is shown with in
// panels (`is-<tone>` on a gauge, or on a drop of it while it has no picture: see style.css), and its picture (a file
// under res/). By name, as items.json's `bucket`s name them; one not listed looks like water.
export type LiquidTone = 'water' | 'salt' | 'tannin' | 'milk' | 'blood' | 'honey' | 'steam' | 'soup' | 'rejuvenation'
export type LiquidLook = { color: number; tone: LiquidTone; picture?: string }
const LOOKS: Readonly<Record<string, LiquidLook>> = {
  water: { color: 0x3a74b0, tone: 'water', picture: 'icons/liquids/water.png' },
  'salt water': { color: 0x3f8aa0, tone: 'salt', picture: 'icons/liquids/saltwater.png' },
  tannin: { color: 0x7a4a22, tone: 'tannin', picture: 'icons/liquids/tannin.png' },
  milk: { color: 0xf0ece0, tone: 'milk' },
  blood: { color: 0x7a0f1a, tone: 'blood', picture: 'icons/liquids/blood.png' },
  honey: { color: 0xe0961a, tone: 'honey', picture: 'icons/liquids/honey.png' },
  'frostgrass soup': { color: 0x8fb8a0, tone: 'soup' },
  'rejuvenation soup': { color: 0xc8302c, tone: 'rejuvenation' },
  steam: { color: 0xdfe6ec, tone: 'steam' },
}

export function liquidLook(name: string | undefined): LiquidLook {
  return LOOKS[name ?? ''] ?? LOOKS.water
}
