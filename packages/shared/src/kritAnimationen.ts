export const KRIT_WAFFENARTEN = [
  'schwert',
  'lanze',
  'axt',
  'bogen',
  'faust',
  'wunschmagie',
  'willensmagie',
  'stab',
] as const
export type KritWaffenart = (typeof KRIT_WAFFENARTEN)[number]

export const KRIT_STILE = ['schlag', 'stoss', 'schnell', 'projektil', 'strahl', 'explosion', 'pfeil', 'faustschlag'] as const
export type KritStil = (typeof KRIT_STILE)[number]

export interface KritPreset {
  stil: KritStil
  bildId?: string
}

export interface KritAnimationen {
  typen: Partial<Record<KritWaffenart, KritPreset>>
  waffen: Record<string, KritPreset>
}

export interface KritAnimationsBild {
  id: string
  v: number
  mime: string
}

export interface KritAnimationenAntwort extends KritAnimationen {
  bilder: KritAnimationsBild[]
}

export const KRIT_STANDARD: KritAnimationen['typen'] = {
  schwert: { stil: 'schlag' },
  lanze: { stil: 'stoss' },
  axt: { stil: 'schlag' },
  bogen: { stil: 'pfeil' },
  faust: { stil: 'faustschlag' },
  wunschmagie: { stil: 'projektil' },
  willensmagie: { stil: 'explosion' },
  stab: { stil: 'strahl' },
}

export const MAX_KRIT_BILD_BYTES = 8 * 1024 * 1024

const BILD_ID = /^[a-z0-9_-]{1,60}$/
const WAFFEN_ID = /^[a-z0-9_-]{1,60}$/
const WAFFEN_SET = new Set<string>(KRIT_WAFFENARTEN)
const STIL_SET = new Set<string>(KRIT_STILE)
const istObjekt = (wert: unknown): wert is Record<string, unknown> =>
  typeof wert === 'object' && wert !== null && !Array.isArray(wert)

function pruefePreset(wert: unknown): KritPreset | null {
  if (!istObjekt(wert) || typeof wert.stil !== 'string' || !STIL_SET.has(wert.stil)) return null
  if (wert.bildId !== undefined && (typeof wert.bildId !== 'string' || !BILD_ID.test(wert.bildId))) return null
  return { stil: wert.stil as KritStil, ...(typeof wert.bildId === 'string' ? { bildId: wert.bildId } : {}) }
}

export function pruefeKritAnimationen(wert: unknown): { animationen: KritAnimationen } | { fehler: string } {
  if (!istObjekt(wert) || !istObjekt(wert.typen) || !istObjekt(wert.waffen)) return { fehler: 'Die Presets müssen Waffenarten und Waffen enthalten.' }
  const typen: KritAnimationen['typen'] = {}
  const waffen: KritAnimationen['waffen'] = {}

  for (const [art, preset] of Object.entries(wert.typen)) {
    if (!WAFFEN_SET.has(art)) return { fehler: 'Unbekannte Waffenart in den Presets.' }
    const geprueft = pruefePreset(preset)
    if (!geprueft) return { fehler: `Ungültiges Preset für ${art}.` }
    typen[art as KritWaffenart] = geprueft
  }
  for (const [id, preset] of Object.entries(wert.waffen)) {
    if (!WAFFEN_ID.test(id)) return { fehler: 'Ungültige Waffen-ID in den Presets.' }
    const geprueft = pruefePreset(preset)
    if (!geprueft) return { fehler: `Ungültiges Preset für Waffe ${id}.` }
    waffen[id] = geprueft
  }
  return { animationen: { typen, waffen } }
}
