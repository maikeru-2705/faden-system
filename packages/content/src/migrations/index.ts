/**
 * Upcasting stored data from the German data model (version 1) to the English one (version 2).
 *
 * Used by the database migration, by the import of old exports and by the crit preset file. The rename
 * tables in `renames.ts` are the same ones the code was renamed with, so stored data and code agree.
 */
import { KEY_RENAMES, VALUE_RENAMES } from './renames.ts'
import { torporToCounters } from './counters.ts'

export { KEY_RENAMES, VALUE_RENAMES }

/** Fields (English names) whose object value is a record keyed by IDs: keys stay, values are upcast. */
const ID_KEYED = new Set([
  'durability',
  'charges',
  'chargesA',
  'chargesB',
  'uses',
  'units',
  'assignment',
  'characters',
  'heirSlots',
  'encounterExp',
  'crops',
  'hp',
  'classExp',
  'legend',
  'weapons',
  'counter',
])

/** Fields whose object value is a record keyed by enum values (weapon types, mental stats …): keys are renamed as values. */
const ENUM_KEYED = new Set(['mentalBonus', 'ranks', 'rankExp', 'types', 'aptitudes', 'stats', 'movementRanks', 'caps', 'growthRates'])

/** Fields whose string values (or string array items) are enum or discriminator values. */
const ENUM_VALUED = new Set([
  'type',
  'kind',
  'side',
  'phase',
  'role',
  'status',
  'level',
  'difficulty',
  'behavior',
  'source',
  'damageType',
  'attackStat',
  'weaponType',
  'enemyWeaponType',
  'movementType',
  'family',
  'form',
  'rule',
  'effect',
  'target',
  'when',
  'mode',
  'style',
  'statName',
  'who',
  'outcome',
  'tier',
  'aptitude',
  'speaker',
  'around',
  'targets',
  'key',
  // tag lists: movement types, families and lore tags
  'tags',
  'effectiveAgainst',
  'superEffectiveAgainst',
  'targetTags',
  'extraTags',
  'enemyTags',
])

/** Renames that depend on where a key sits (field the object belongs to → old key → new key). */
const KEY_RENAMES_IN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  // phase/changed: per downed unit, the countdown state next to the unit status
  downed: { zustand: 'downedState' },
}

/** Values that only get renamed under one field (field → old value → new value). */
export const VALUE_RENAMES_IN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  repeat: { aus: 'off', titel: 'title', liste: 'list' },
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const renameValue = (v: string) => VALUE_RENAMES[v] ?? v

/** Words that are both content IDs and enum values; as property names they were renamed by hand only. */
const AMBIGUOUS = new Set([
  'heilung',
  'treppe',
  'flieger',
  'wille',
  'wunsch',
  'wunschlose',
  'willenlose',
  'stille_haende',
  'geschriebene',
  'traumfresser',
  'dietrich',
  'reiter',
  'lied',
  'eigene',
  'koerperlos',
  'unverrueckbar',
  'kristallwolke',
])

/** A property name: the key table first; names that only ever appeared as values were renamed with the value table. */
const renameKey = (k: string) => KEY_RENAMES[k] ?? (AMBIGUOUS.has(k) ? k : (VALUE_RENAMES[k] ?? k))

function upcast(value: unknown, field: string | null, inArray = false): unknown {
  if (Array.isArray(value)) return value.map((item) => upcast(item, field, true))
  if (typeof value === 'string') {
    if (field === null) return value
    const special = VALUE_RENAMES_IN[field]?.[value]
    if (special) return special
    return ENUM_VALUED.has(field) ? renameValue(value) : value
  }
  if (!isObject(value)) return value
  const out: Record<string, unknown> = {}
  // A record keyed by IDs or enum values; the same field name holding a list of objects (`units: [...]`) is a plain list
  if (field !== null && !inArray && ID_KEYED.has(field)) {
    for (const [k, v] of Object.entries(value)) out[k] = upcast(v, null)
    return out
  }
  const enumKeyed = field !== null && !inArray && ENUM_KEYED.has(field)
  const inField = field !== null ? KEY_RENAMES_IN[field] : undefined
  for (const [k, v] of Object.entries(value)) {
    const key = enumKeyed ? renameValue(k) : (inField?.[k] ?? renameKey(k))
    out[key] = upcast(v, enumKeyed ? null : key)
  }
  return out
}

/** A stored content item (map, encounter, scene, ability, combat art, character, enemy, category). */
export const upcastContent = <T = unknown>(item: unknown): T => upcast(item, null) as T

/** A stored event. */
export const upcastEvent = <T = unknown>(event: unknown): T => torporToCounters(upcast(event, null)) as T

/** Any other stored JSON in the old model (settings values, crit presets). */
export const upcastJson = <T = unknown>(json: unknown): T => torporToCounters(upcast(json, null)) as T

/** A content kind as stored in the database and in exports (`karten` → `maps`). */
export const upcastContentKind = (kind: string): string => KEY_RENAMES[kind] ?? kind
