/**
 * A campaign's own names (step 3 of the platform roadmap): weapon kinds, mental values, what premade characters
 * are called, class names; plus the EXP curve, a setting that is stored and shared the same way. The core has neutral defaults, a rule pack brings its own (Faden: Wunschmagie,
 * Erbe …), and the GM can rename everything per campaign. Content carries the result (`content.terms`).
 */
import { DEFAULT_EXP_CURVE, MENTAL_KEYS, WEAPON_TYPES, type ExpCurve, type MentalKey, type WeaponType } from '@faden/rules'
import { ENEMY_FAMILY_LABEL, MENTAL_LABEL, WEAPON_TYPE_LABEL } from './labels.de.ts'

/** Singular and plural of a word. */
export interface Word {
  one: string
  many: string
}

export interface Terms {
  weaponTypes: Record<WeaponType, string>
  mental: Record<MentalKey, string>
  /** Premade characters the GM hands to players (Faden: "Erbe"). */
  heir: Word
  /** Characters that fight along without a player. */
  companion: Word
  /** Class id → name in this campaign; classes not listed keep their own name. */
  classes: Record<string, string>
  /** Enemy families (id → name): enemy templates name one of them. Packs and the GM add their own. */
  families: Record<string, string>
  /** How much EXP a level needs (02 §7); a campaign setting that travels with the names. */
  expCurve: ExpCurve
}

/** What a pack or the GM changes; everything is optional. */
export interface TermsChange {
  weaponTypes?: Partial<Record<WeaponType, string>>
  mental?: Partial<Record<MentalKey, string>>
  heir?: Partial<Word>
  companion?: Partial<Word>
  classes?: Record<string, string>
  families?: Record<string, string>
  expCurve?: Partial<ExpCurve>
}

export const DEFAULT_TERMS: Terms = {
  weaponTypes: { ...WEAPON_TYPE_LABEL },
  mental: { ...MENTAL_LABEL },
  heir: { one: 'Charakter', many: 'Charaktere' },
  companion: { one: 'Begleiter', many: 'Begleiter' },
  classes: {},
  families: { ...ENEMY_FAMILY_LABEL },
  expCurve: { ...DEFAULT_EXP_CURVE },
}

const MAX = 40
/** Family ids are stored in enemy templates: lowercase, digits and underscores. */
export const FAMILY_ID = /^[a-z][a-z0-9_]{0,39}$/
const clean = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX) : undefined)
const word = (base: Word, w: unknown): Word => {
  const x = (w ?? {}) as Partial<Word>
  return { one: clean(x.one) ?? base.one, many: clean(x.many) ?? base.many }
}

/** Applies changes in order (pack terms, then the campaign's own); unknown keys and empty texts are ignored. */
export function resolveTerms(...changes: Array<TermsChange | undefined>): Terms {
  const out: Terms = structuredClone(DEFAULT_TERMS)
  for (const c of changes) {
    if (!c || typeof c !== 'object') continue
    for (const k of WEAPON_TYPES) out.weaponTypes[k] = clean(c.weaponTypes?.[k]) ?? out.weaponTypes[k]
    for (const k of MENTAL_KEYS) out.mental[k] = clean(c.mental?.[k]) ?? out.mental[k]
    out.heir = word(out.heir, c.heir)
    out.companion = word(out.companion, c.companion)
    for (const [id, name] of Object.entries(c.classes ?? {})) {
      const n = clean(name)
      if (n) out.classes[id] = n
    }
    const num = (v: unknown, min: number, max: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined
    out.expCurve = { base: num(c.expCurve?.base, 10, 1000) ?? out.expCurve.base, step: num(c.expCurve?.step, 0, 200) ?? out.expCurve.step }
    for (const [id, name] of Object.entries(c.families ?? {})) {
      const n = clean(name)
      if (n && FAMILY_ID.test(id)) out.families[id] = n
    }
  }
  return out
}

/** Only what differs from `base`: what the GM changed compared to the core and the packs (stored per campaign). */
export function termsDiff(base: Terms, wanted: Terms): TermsChange {
  const out: TermsChange = {}
  const weaponTypes = Object.fromEntries(WEAPON_TYPES.filter((k) => wanted.weaponTypes[k] !== base.weaponTypes[k]).map((k) => [k, wanted.weaponTypes[k]]))
  if (Object.keys(weaponTypes).length) out.weaponTypes = weaponTypes
  const mental = Object.fromEntries(MENTAL_KEYS.filter((k) => wanted.mental[k] !== base.mental[k]).map((k) => [k, wanted.mental[k]]))
  if (Object.keys(mental).length) out.mental = mental
  if (wanted.heir.one !== base.heir.one || wanted.heir.many !== base.heir.many) out.heir = wanted.heir
  if (wanted.companion.one !== base.companion.one || wanted.companion.many !== base.companion.many) out.companion = wanted.companion
  const classes = Object.fromEntries(Object.entries(wanted.classes).filter(([id, n]) => base.classes[id] !== n))
  if (Object.keys(classes).length) out.classes = classes
  const families = Object.fromEntries(Object.entries(wanted.families).filter(([id, n]) => base.families[id] !== n))
  if (Object.keys(families).length) out.families = families
  if (wanted.expCurve.base !== base.expCurve.base || wanted.expCurve.step !== base.expCurve.step) out.expCurve = wanted.expCurve
  return out
}

const LABEL_DEFAULTS = { weaponTypes: { ...WEAPON_TYPE_LABEL }, mental: { ...MENTAL_LABEL }, families: { ...ENEMY_FAMILY_LABEL } }

/**
 * Puts the campaign's names into the shared label tables (WEAPON_TYPE_LABEL, MENTAL_LABEL, ENEMY_FAMILY_LABEL). Only for the browser,
 * which shows one campaign at a time; the server never calls it.
 */
export function applyTermsToLabels(t: Terms | undefined) {
  Object.assign(WEAPON_TYPE_LABEL, LABEL_DEFAULTS.weaponTypes, t?.weaponTypes ?? {})
  Object.assign(MENTAL_LABEL, LABEL_DEFAULTS.mental, t?.mental ?? {})
  for (const k of Object.keys(ENEMY_FAMILY_LABEL)) delete ENEMY_FAMILY_LABEL[k]
  Object.assign(ENEMY_FAMILY_LABEL, t?.families ?? LABEL_DEFAULTS.families)
}
