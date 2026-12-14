/**
 * Basic types of the rules core. Specification: docs/specs/01-kernregeln.md
 * Identifiers in code are English, game terms (stats, types) German as in the rulebook.
 */

import type { SkillEffect } from './skills.ts'

export const STAT_KEYS = ['hp', 'str', 'mag', 'spd', 'dex', 'def', 'res', 'lck', 'cha'] as const
export type StatKey = (typeof STAT_KEYS)[number]
export type Stats = Record<StatKey, number>

export const MENTAL_KEYS = ['knowledge', 'wisdom', 'will', 'wish'] as const
export type MentalKey = (typeof MENTAL_KEYS)[number]
export type MentalStats = Record<MentalKey, number>

export const MOVEMENT_TYPES = ['infantry', 'armored', 'cavalry', 'flier', 'beast'] as const
export type MovementType = (typeof MOVEMENT_TYPES)[number]
export const MOVEMENT_RANK_TYPES = ['infantry', 'armored', 'cavalry', 'flier'] as const
export type MovementRankType = (typeof MOVEMENT_RANK_TYPES)[number]

export const WEAPON_TYPES = ['sword', 'lance', 'axe', 'bow', 'fist', 'white_magic', 'black_magic', 'staff'] as const
export type WeaponType = (typeof WEAPON_TYPES)[number]

/**
 * Weapon and movement ranks (02 §6): the letters E–S with a plus step between them. Rank abilities, techniques and
 * class requirements sit on the letters; a plus step is progress with a small bonus (RANK_PLUS_HIT).
 */
export const RANKS = ['E', 'E+', 'D', 'D+', 'C', 'C+', 'B', 'B+', 'A', 'A+', 'S'] as const
export type Rank = (typeof RANKS)[number]
/** The letters only (what content requires: weapons, rank abilities, techniques, classes). */
export const LETTER_RANKS = ['E', 'D', 'C', 'B', 'A', 'S'] as const satisfies readonly Rank[]
export type LetterRank = (typeof LETTER_RANKS)[number]

/** Cumulative rank EP (02 §6): the letters stay where they were, each step needs more than the one before. */
export const RANK_THRESHOLDS: Record<Rank, number> = { E: 0, 'E+': 10, D: 20, 'D+': 35, C: 50, 'C+': 75, B: 100, 'B+': 135, A: 170, 'A+': 215, S: 260 }

/** Hit bonus per plus step reached with a weapon kind (E+ → 1, D+ → 2 … A+ → 5). */
export const RANK_PLUS_HIT = 1
export const rankHitBonus = (r: Rank | undefined): number =>
  r === undefined ? 0 : RANKS.slice(0, RANKS.indexOf(r) + 1).filter((x) => x.endsWith('+')).length * RANK_PLUS_HIT
/** Is rank `have` at least `need`? */
export const rankAtLeast = (have: Rank | undefined, need: Rank): boolean => have !== undefined && RANKS.indexOf(have) >= RANKS.indexOf(need)

export type DamageKind = 'physical' | 'magical'

export interface Weapon {
  id: string
  name: string
  type: WeaponType
  /** Power; for staves the staff base of the healing. */
  mt: number
  hit: number
  crit: number
  wt: number
  /** Range [min, max] in tiles. */
  range: readonly [number, number]
  damage: DamageKind
  effectiveAgainst: readonly string[]
  superEffectiveAgainst: readonly string[]
  /**
   * Which stat carries the attack. Default: Str (physical) or Mag (magic).
   * 'str_dex' = ⌊(Str + Dex) / 2⌋, e.g. Nima's Seelenklinge (E-60).
   */
  attackStat?: 'str' | 'mag' | 'dex' | 'str_dex'
  /** Overrides the weapon type's property (03 §2). */
  minDamage?: number
  followUpBonus?: number
}

export interface TerrainBonus {
  avoid: number
  def: number
  res: number
}

/** Direct bonuses to combat stats (abilities, support, "Das Drehbuch kennt dich" …). */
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
  /** Displayed stats = personal + class modifier. `hp` is the current value. */
  stats: Stats
  maxHp?: number
  bldBonus?: number
  /** Weight of active equipment (shield …) in addition to the weapon. */
  equipmentWeight?: number
  weapon: Weapon | null
  movement: MovementType
  tags: readonly string[]
  terrain?: TerrainBonus
  bonus?: Partial<CombatBonus>
  /** Hit bonus by weapon kind from plus ranks (02 §6); applies with a weapon of that kind. */
  rankHit?: Partial<Record<WeaponType, number>>
  /** Abilities (class, mastery, personal, lore). `werte` effects are already included in `stats`. */
  effects?: readonly SkillEffect[]
  /** Tiles moved this turn (for conditions like "bewegtMin"). */
  moved?: number
  /** Used the same weapon/art twice in a row (04 §3). */
  predictable?: boolean
  /** Status protection from auras of other units (E-95, Laterne). */
  statusProtection?: { minus: number; immune: readonly string[] }
}
