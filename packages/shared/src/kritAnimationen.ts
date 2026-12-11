export const CRIT_WEAPON_TYPES = ['schwert', 'lanze', 'axt', 'bogen', 'faust', 'wunschmagie', 'willensmagie', 'stab'] as const
export type CritWeaponType = (typeof CRIT_WEAPON_TYPES)[number]

export const CRIT_STYLES = ['schlag', 'stoss', 'schnell', 'projektil', 'strahl', 'explosion', 'pfeil', 'faustschlag'] as const
export type CritStyle = (typeof CRIT_STYLES)[number]

/**
 * Lage eines hochgeladenen Waffenbilds in der Hand: Drehung in Grad, Verschiebung in Prozent der Bildgröße
 * (x nach vorn, y nach unten), Größe in Prozent. So passt jedes Bild zum Schwung, egal wie es gezeichnet ist.
 */
export interface CritImagePlacement {
  drehung: number
  x: number
  y: number
  groesse: number
}
export const CRIT_IMAGE_PLACEMENT_DEFAULT: CritImagePlacement = { drehung: 0, x: 0, y: 0, groesse: 100 }
export const CRIT_IMAGE_PLACEMENT_LIMITS: Record<keyof CritImagePlacement, [number, number]> = {
  drehung: [-180, 180],
  x: [-80, 80],
  y: [-80, 80],
  groesse: [30, 250],
}

export interface CritPreset {
  stil: CritStyle
  bildId?: string
  bildLage?: CritImagePlacement
}

export interface CritAnimations {
  typen: Partial<Record<CritWeaponType, CritPreset>>
  waffen: Record<string, CritPreset>
}

export interface CritAnimationImage {
  id: string
  v: number
  mime: string
}

export interface CritAnimationsResponse extends CritAnimations {
  bilder: CritAnimationImage[]
}

export const CRIT_DEFAULTS: CritAnimations['typen'] = {
  schwert: { stil: 'schlag' },
  lanze: { stil: 'stoss' },
  axt: { stil: 'schlag' },
  bogen: { stil: 'pfeil' },
  faust: { stil: 'faustschlag' },
  wunschmagie: { stil: 'projektil' },
  willensmagie: { stil: 'explosion' },
  stab: { stil: 'strahl' },
}

export const MAX_CRIT_IMAGE_BYTES = 8 * 1024 * 1024

const IMAGE_ID = /^[a-z0-9_-]{1,60}$/
const WEAPON_ID = /^[a-z0-9_-]{1,60}$/
const WEAPON_SET = new Set<string>(CRIT_WEAPON_TYPES)
const STYLE_SET = new Set<string>(CRIT_STYLES)
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function validatePlacement(value: unknown): CritImagePlacement | null {
  if (!isObject(value)) return null
  const placement = { ...CRIT_IMAGE_PLACEMENT_DEFAULT }
  for (const k of Object.keys(CRIT_IMAGE_PLACEMENT_LIMITS) as Array<keyof CritImagePlacement>) {
    const v = value[k]
    if (v === undefined) continue
    if (typeof v !== 'number' || !Number.isFinite(v)) return null
    const [min, max] = CRIT_IMAGE_PLACEMENT_LIMITS[k]
    placement[k] = Math.max(min, Math.min(max, Math.round(v)))
  }
  return placement
}

function validatePreset(value: unknown): CritPreset | null {
  if (!isObject(value) || typeof value.stil !== 'string' || !STYLE_SET.has(value.stil)) return null
  if (value.bildId !== undefined && (typeof value.bildId !== 'string' || !IMAGE_ID.test(value.bildId))) return null
  const placement = value.bildLage === undefined ? undefined : validatePlacement(value.bildLage)
  if (placement === null) return null
  return {
    stil: value.stil as CritStyle,
    ...(typeof value.bildId === 'string' ? { bildId: value.bildId } : {}),
    ...(placement ? { bildLage: placement } : {}),
  }
}

export function validateCritAnimations(value: unknown): { animationen: CritAnimations } | { fehler: string } {
  if (!isObject(value) || !isObject(value.typen) || !isObject(value.waffen)) return { fehler: 'Die Presets müssen Waffenarten und Waffen enthalten.' }
  const types: CritAnimations['typen'] = {}
  const weapons: CritAnimations['waffen'] = {}

  for (const [kind, preset] of Object.entries(value.typen)) {
    if (!WEAPON_SET.has(kind)) return { fehler: 'Unbekannte Waffenart in den Presets.' }
    const checked = validatePreset(preset)
    if (!checked) return { fehler: `Ungültiges Preset für ${kind}.` }
    types[kind as CritWeaponType] = checked
  }
  for (const [id, preset] of Object.entries(value.waffen)) {
    if (!WEAPON_ID.test(id)) return { fehler: 'Ungültige Waffen-ID in den Presets.' }
    const checked = validatePreset(preset)
    if (!checked) return { fehler: `Ungültiges Preset für Waffe ${id}.` }
    weapons[id] = checked
  }
  return { animationen: { typen: types, waffen: weapons } }
}
