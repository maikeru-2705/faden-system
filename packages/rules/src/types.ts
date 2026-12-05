/**
 * Grundtypen des Regelkerns. Spezifikation: docs/specs/01-kernregeln.md
 * Bezeichner im Code sind englisch, Spielbegriffe (Werte, Arten) deutsch wie im Regelwerk.
 */

import type { SkillEffect } from './skills.ts'

export const STAT_KEYS = ['hp', 'str', 'mag', 'spd', 'dex', 'def', 'res', 'lck', 'cha'] as const
export type StatKey = (typeof STAT_KEYS)[number]
export type Stats = Record<StatKey, number>

export const MENTAL_KEYS = ['wissen', 'weisheit', 'wille', 'wunsch'] as const
export type MentalKey = (typeof MENTAL_KEYS)[number]
export type MentalStats = Record<MentalKey, number>

export const MOVEMENT_TYPES = ['infanterie', 'gepanzert', 'beritten', 'flieger', 'tier'] as const
export type MovementType = (typeof MOVEMENT_TYPES)[number]
export const MOVEMENT_RANK_TYPES = ['infanterie', 'gepanzert', 'beritten', 'flieger'] as const
export type MovementRankType = (typeof MOVEMENT_RANK_TYPES)[number]

export const WEAPON_TYPES = [
  'schwert',
  'lanze',
  'axt',
  'bogen',
  'faust',
  'wunschmagie',
  'willensmagie',
  'stab',
] as const
export type WeaponType = (typeof WEAPON_TYPES)[number]

export const RANKS = ['E', 'D', 'C', 'B', 'A', 'S'] as const
export type Rank = (typeof RANKS)[number]

/** Kumulierte Rang-EP (02 §6). */
export const RANK_THRESHOLDS: Record<Rank, number> = { E: 0, D: 20, C: 50, B: 100, A: 170, S: 260 }

export type DamageKind = 'physisch' | 'magisch'

export interface Weapon {
  id: string
  name: string
  type: WeaponType
  /** Macht; bei Stäben die Stab-Basis der Heilung. */
  mt: number
  hit: number
  crit: number
  wt: number
  /** Reichweite [min, max] in Feldern. */
  range: readonly [number, number]
  damage: DamageKind
  effectiveAgainst: readonly string[]
  superEffectiveAgainst: readonly string[]
  /**
   * Welcher Wert den Angriff trägt. Standard: Str (physisch) bzw. Mag (magisch).
   * 'str_dex' = ⌊(Str + Dex) / 2⌋, z. B. Nimas Seelenklinge (E-60).
   */
  attackStat?: 'str' | 'mag' | 'dex' | 'str_dex'
  /** Überschreibt die Eigenschaft der Waffenart (03 §2). */
  minDamage?: number
  followUpBonus?: number
}

export interface TerrainBonus {
  avoid: number
  def: number
  res: number
}

/** Direkte Boni auf Kampfwerte (Fähigkeiten, Unterstützung, „Das Drehbuch kennt dich“ …). */
export interface CombatBonus {
  atk: number
  prot: number
  hit: number
  avoid: number
  crit: number
  critAvoid: number
  as: number
}

export interface CombatUnit {
  name: string
  /** Angezeigte Werte = persönlich + Klassenmodifikator. `hp` ist der aktuelle Stand. */
  stats: Stats
  maxHp?: number
  bldBonus?: number
  /** Gewicht aktiver Ausrüstung (Schild …) zusätzlich zur Waffe. */
  equipmentWeight?: number
  weapon: Weapon | null
  movement: MovementType
  tags: readonly string[]
  terrain?: TerrainBonus
  bonus?: Partial<CombatBonus>
  /** Fähigkeiten (Klasse, Meisterung, persönlich, Lore). `werte`-Effekte sind schon in `stats` enthalten. */
  effects?: readonly SkillEffect[]
  /** In diesem Zug gegangene Felder (für Bedingungen wie „bewegtMin“). */
  moved?: number
  /** Hat zweimal hintereinander dieselbe Waffe/Kunst genutzt (04 §3). */
  predictable?: boolean
  /** Zustandsschutz aus Auren anderer Einheiten (E-95, Laterne). */
  statusSchutz?: { minus: number; immun: readonly string[] }
}
