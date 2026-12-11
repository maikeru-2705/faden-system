/**
 * German labels for code values (see docs/glossar.md). The UI and every message show these, never the key itself.
 */
import type { MentalKey, MovementRankType, WeaponType } from '@faden/rules'

export const WEAPON_TYPE_LABEL: Record<WeaponType, string> = {
  sword: 'Schwert',
  lance: 'Lanze',
  axe: 'Axt',
  bow: 'Bogen',
  fist: 'Faust',
  wish_magic: 'Wunschmagie',
  will_magic: 'Willensmagie',
  staff: 'Stab',
}

/** Movement ranks (training), as named on the character sheet. */
export const MOVEMENT_RANK_LABEL: Record<MovementRankType, string> = {
  infantry: 'Infanterie',
  armored: 'Schwere Rüstung',
  cavalry: 'Reiten',
  flier: 'Fliegen',
}

export const MENTAL_LABEL: Record<MentalKey, string> = {
  knowledge: 'Wissen',
  wisdom: 'Weisheit',
  will: 'Wille',
  wish: 'Wunsch',
}

/** Label of a weapon or movement rank type; unknown keys are shown as they are. */
export const rankTypeLabel = (kind: string): string =>
  (WEAPON_TYPE_LABEL as Record<string, string>)[kind] ?? (MOVEMENT_RANK_LABEL as Record<string, string>)[kind] ?? kind
