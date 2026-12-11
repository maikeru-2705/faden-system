export const CRIT_WEAPON_TYPES = ['sword', 'lance', 'axe', 'bow', 'fist', 'wish_magic', 'will_magic', 'staff'] as const
export type CritWeaponType = (typeof CRIT_WEAPON_TYPES)[number]

export const CRIT_STYLES = ['slash', 'thrust', 'quick', 'projectile', 'beam', 'explosion', 'arrow', 'punch'] as const
export type CritStyle = (typeof CRIT_STYLES)[number]

/**
 * Lage eines hochgeladenen Waffenbilds in der Hand: Drehung in Grad, Verschiebung in Prozent der Bildgröße
 * (x nach vorn, y nach unten), Größe in Prozent. So passt jedes Bild zum Schwung, egal wie es gezeichnet ist.
 */
export interface CritImagePlacement {
  rotation: number
  x: number
  y: number
  size: number
}
export const CRIT_IMAGE_PLACEMENT_DEFAULT: CritImagePlacement = { rotation: 0, x: 0, y: 0, size: 100 }
export const CRIT_IMAGE_PLACEMENT_LIMITS: Record<keyof CritImagePlacement, [number, number]> = {
  rotation: [-180, 180],
  x: [-80, 80],
  y: [-80, 80],
  size: [30, 250],
}

export interface CritPreset {
  style: CritStyle
  imageId?: string
  imagePlacement?: CritImagePlacement
}

export interface CritAnimations {
  types: Partial<Record<CritWeaponType, CritPreset>>
  weapons: Record<string, CritPreset>
}

export interface CritAnimationImage {
  id: string
  v: number
  mime: string
}

export interface CritAnimationsResponse extends CritAnimations {
  images: CritAnimationImage[]
}

export const CRIT_DEFAULTS: CritAnimations['types'] = {
  sword: { style: 'slash' },
  lance: { style: 'thrust' },
  axe: { style: 'slash' },
  bow: { style: 'arrow' },
  fist: { style: 'punch' },
  wish_magic: { style: 'projectile' },
  will_magic: { style: 'explosion' },
  staff: { style: 'beam' },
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
  if (!isObject(value) || typeof value.style !== 'string' || !STYLE_SET.has(value.style)) return null
  if (value.imageId !== undefined && (typeof value.imageId !== 'string' || !IMAGE_ID.test(value.imageId))) return null
  const placement = value.imagePlacement === undefined ? undefined : validatePlacement(value.imagePlacement)
  if (placement === null) return null
  return {
    style: value.style as CritStyle,
    ...(typeof value.imageId === 'string' ? { imageId: value.imageId } : {}),
    ...(placement ? { imagePlacement: placement } : {}),
  }
}

export function validateCritAnimations(value: unknown): { animations: CritAnimations } | { error: string } {
  if (!isObject(value) || !isObject(value.types) || !isObject(value.weapons)) return { error: 'Die Presets müssen Waffenarten und Waffen enthalten.' }
  const types: CritAnimations['types'] = {}
  const weapons: CritAnimations['weapons'] = {}

  for (const [kind, preset] of Object.entries(value.types)) {
    if (!WEAPON_SET.has(kind)) return { error: 'Unbekannte Waffenart in den Presets.' }
    const checked = validatePreset(preset)
    if (!checked) return { error: `Ungültiges Preset für ${kind}.` }
    types[kind as CritWeaponType] = checked
  }
  for (const [id, preset] of Object.entries(value.weapons)) {
    if (!WEAPON_ID.test(id)) return { error: 'Ungültige Waffen-ID in den Presets.' }
    const checked = validatePreset(preset)
    if (!checked) return { error: `Ungültiges Preset für Waffe ${id}.` }
    weapons[id] = checked
  }
  return { animations: { types: types, weapons: weapons } }
}
