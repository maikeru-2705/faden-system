/**
 * German labels for code values (see docs/glossar.md). The UI and every message show these, never the key itself.
 */
import type { Difficulty, MentalKey, MovementRankType, WeaponType } from '@faden/rules'
import type { ABILITY_SOURCES, CLASS_TIERS, Enemy, STATUSES } from './schemas.ts'

export const WEAPON_TYPE_LABEL: Record<WeaponType, string> = {
  sword: 'Schwert',
  lance: 'Lanze',
  axe: 'Axt',
  bow: 'Bogen',
  fist: 'Faust',
  white_magic: 'Weiße Magie',
  black_magic: 'Schwarze Magie',
  staff: 'Stab',
}

/** Movement ranks (training), as named on the character sheet. */
export const MOVEMENT_RANK_LABEL: Record<MovementRankType, string> = {
  infantry: 'Infanterie',
  armored: 'Schwere Rüstung',
  cavalry: 'Reiten',
  flier: 'Fliegen',
}

/** Kinds of target an effect can be limited to (the movement type a unit carries as a tag). */
export const TARGET_TAG_LABEL: Record<string, string> = {
  infantry: 'Infanterie',
  armored: 'Gepanzerte',
  cavalry: 'Berittene',
  flier: 'Flieger',
  beast: 'Tiere',
}

export const MENTAL_LABEL: Record<MentalKey, string> = {
  knowledge: 'Wissen',
  wisdom: 'Weisheit',
  will: 'Wille',
  wish: 'Fantasie',
}

/** Difficulty of a check (Probe). */
export const CHECK_DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'leicht',
  normal: 'normal',
  hard: 'schwer',
  very_hard: 'sehr schwer',
  heroic: 'heroisch',
}

/** Statuses an effect can protect against (status_protection). */
export const PROTECTABLE_STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  torpor: 'Erstarrung',
  rooted: 'Festgesetzt',
  incapacitated: 'Handlungsunfähig',
  burdened: 'Beschwert',
  knockback: 'Zurückstoßen',
}

/** Class tiers. */
export const CLASS_TIER_LABEL: Record<(typeof CLASS_TIERS)[number], string> = {
  base: 'Grund',
  beginner: 'Anfänger',
  specialist: 'Spezialist',
  advanced: 'Fortgeschritten',
  master: 'Meister',
  lore: 'Sonderklasse',
}

/** Where an ability comes from. */
export const ABILITY_SOURCE_LABEL: Record<(typeof ABILITY_SOURCES)[number], string> = {
  class: 'Klasse',
  mastery: 'Meisterung',
  weapon_rank: 'Waffenrang',
  personal: 'Persönlich',
  lore: 'Geschichte',
  enemy: 'Gegner',
}

/** Enemy families of the core; rule packs and the GM add their own (Terms.families). */
export const ENEMY_FAMILY_LABEL: Record<string, string> = {
  human: 'Mensch',
  beast: 'Tier',
  undead: 'Untot',
  unique: 'Einzigartig',
}

export const ENEMY_ROLE_LABEL: Record<Enemy['role'], string> = { footsoldier: 'Fußvolk', standard: 'Standard', elite: 'Elite', boss: 'Boss' }

/** Label of a weapon or movement rank type; unknown keys are shown as they are. */
export const rankTypeLabel = (kind: string): string =>
  (WEAPON_TYPE_LABEL as Record<string, string>)[kind] ?? (MOVEMENT_RANK_LABEL as Record<string, string>)[kind] ?? kind
