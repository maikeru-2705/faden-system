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

/**
 * Lage eines hochgeladenen Waffenbilds in der Hand: Drehung in Grad, Verschiebung in Prozent der Bildgröße
 * (x nach vorn, y nach unten), Größe in Prozent. So passt jedes Bild zum Schwung, egal wie es gezeichnet ist.
 */
export interface KritBildLage {
  drehung: number
  x: number
  y: number
  groesse: number
}
export const KRIT_BILD_LAGE_STANDARD: KritBildLage = { drehung: 0, x: 0, y: 0, groesse: 100 }
export const KRIT_BILD_LAGE_GRENZEN: Record<keyof KritBildLage, [number, number]> = {
  drehung: [-180, 180],
  x: [-80, 80],
  y: [-80, 80],
  groesse: [30, 250],
}

export interface KritPreset {
  stil: KritStil
  bildId?: string
  bildLage?: KritBildLage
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

function pruefeLage(wert: unknown): KritBildLage | null {
  if (!istObjekt(wert)) return null
  const lage = { ...KRIT_BILD_LAGE_STANDARD }
  for (const k of Object.keys(KRIT_BILD_LAGE_GRENZEN) as Array<keyof KritBildLage>) {
    const v = wert[k]
    if (v === undefined) continue
    if (typeof v !== 'number' || !Number.isFinite(v)) return null
    const [min, max] = KRIT_BILD_LAGE_GRENZEN[k]
    lage[k] = Math.max(min, Math.min(max, Math.round(v)))
  }
  return lage
}

function pruefePreset(wert: unknown): KritPreset | null {
  if (!istObjekt(wert) || typeof wert.stil !== 'string' || !STIL_SET.has(wert.stil)) return null
  if (wert.bildId !== undefined && (typeof wert.bildId !== 'string' || !BILD_ID.test(wert.bildId))) return null
  const lage = wert.bildLage === undefined ? undefined : pruefeLage(wert.bildLage)
  if (lage === null) return null
  return {
    stil: wert.stil as KritStil,
    ...(typeof wert.bildId === 'string' ? { bildId: wert.bildId } : {}),
    ...(lage ? { bildLage: lage } : {}),
  }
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
