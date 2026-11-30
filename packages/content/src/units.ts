/**
 * Aus Daten werden Kampfeinheiten für den Regelkern.
 */
import { floor } from '@faden/shared'
import { STAT_KEYS, type CombatUnit, type Stats, type Weapon } from '@faden/rules'
import type { Content } from './registry.ts'
import { OBERGRENZE, type Gegner, type Klasse, type Waffe } from './schemas.ts'

export const toWeapon = (w: Waffe): Weapon => ({
  id: w.id,
  name: w.name,
  type: w.art,
  mt: w.mt,
  hit: w.hit,
  crit: w.krit,
  wt: w.wt,
  range: w.rw,
  damage: w.schadensart,
  effectiveAgainst: w.effektivGegen,
  superEffectiveAgainst: w.superEffektivGegen,
  ...(w.mindestschaden !== undefined ? { minDamage: w.mindestschaden } : {}),
  ...(w.nachsetzBonus !== undefined ? { followUpBonus: w.nachsetzBonus } : {}),
})

const get = <T>(map: ReadonlyMap<string, T>, id: string, kind: string): T => {
  const v = map.get(id)
  if (!v) throw new Error(`${kind} ${id} nicht gefunden`)
  return v
}

/** Klassenobergrenze eines Werts (Richtwert der Klassenstufe, HP ×2, plus Abweichung der Klasse). */
export function classCap(k: Klasse, stat: (typeof STAT_KEYS)[number]): number {
  const base = OBERGRENZE[k.stufe] * (stat === 'hp' ? 2 : 1)
  return k.obergrenzen[stat] ?? base
}

/** Angezeigte Werte = persönlich + Klassenmodifikator, begrenzt auf die Klassenobergrenze (02 §1, §5). */
export function displayedStats(personal: Stats, k: Klasse): Stats {
  const out = { ...personal }
  for (const s of STAT_KEYS) out[s] = Math.min(personal[s] + (k.modifikatoren[s] ?? 0), classCap(k, s))
  return out
}

/** Bewegungs-Tags einer Klasse (für Effektivität). */
export const movementTags = (k: Klasse): string[] => [k.bewegungsart, ...k.tags]

export interface UnitOptions {
  terrain?: CombatUnit['terrain']
  waffe?: string
}

export function unitFromClass(
  c: Content,
  name: string,
  klasseId: string,
  personal: Stats,
  waffeId: string | null,
  opts: { extraTags?: string[]; terrain?: CombatUnit['terrain'] } = {},
): CombatUnit {
  const k = get(c.klassen, klasseId, 'Klasse')
  const stats = displayedStats(personal, k)
  return {
    name,
    stats,
    maxHp: stats.hp,
    bldBonus: k.bldBonus,
    weapon: waffeId ? toWeapon(get(c.waffen, waffeId, 'Waffe')) : null,
    movement: k.bewegungsart,
    tags: [...movementTags(k), ...(opts.extraTags ?? [])],
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  }
}

/** Gegnervorlage auf Stufe L: Basis + ⌊(L − 1) × Wachstum / 100⌋, Klasse und Waffe aus der Linie. */
export function enemyUnit(c: Content, gegnerId: string, level: number, opts: UnitOptions = {}): CombatUnit {
  const g: Gegner = get(c.gegner, gegnerId, 'Gegner')
  const step = [...g.linie].reverse().find((s) => s.abStufe <= level) ?? g.linie[0]!
  const personal = { ...g.basis }
  for (const s of STAT_KEYS) personal[s] = g.basis[s] + floor(((level - 1) * g.wachstum[s]) / 100)
  return unitFromClass(c, `${g.name} Lv ${level}`, step.klasse, personal, opts.waffe ?? step.waffe, {
    extraTags: g.tags,
    ...(opts.terrain ? { terrain: opts.terrain } : {}),
  })
}
