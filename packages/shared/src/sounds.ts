/**
 * Sound effect names, shared by the server (custom sound files) and the web app (playback, settings).
 * A custom file is named after its sound (`hit.ogg`, variants `hit-2.ogg`); German labels are for the UI.
 */

export const STRIKE_SOUNDS = [
  'strike_sword',
  'strike_lance',
  'strike_axe',
  'strike_bow',
  'strike_fist',
  'strike_wish_magic',
  'strike_will_magic',
  'strike_staff',
] as const

export const SOUND_NAMES = [
  'combat_start',
  'objective',
  'strike',
  ...STRIKE_SOUNDS,
  'hit',
  'crit',
  'crit_callout',
  'crit_charge',
  'miss',
  'fall',
  'phase_player',
  'phase_enemy',
  'menu',
  'select',
  'back',
  'step',
  'heal',
  'door',
  'reinforcement',
  'hint',
  'level_up',
  'victory',
  'defeat',
] as const

export type SoundName = (typeof SOUND_NAMES)[number]

export const SOUND_LABELS: Record<SoundName, string> = {
  combat_start: 'Kampfbeginn',
  objective: 'Zielansage',
  strike: 'Waffenschwung (allgemein)',
  strike_sword: 'Schlag: Schwert',
  strike_lance: 'Schlag: Lanze',
  strike_axe: 'Schlag: Axt',
  strike_bow: 'Schlag: Bogen',
  strike_fist: 'Schlag: Faust',
  strike_wish_magic: 'Schlag: Wunschmagie',
  strike_will_magic: 'Schlag: Willensmagie',
  strike_staff: 'Schlag: Stab',
  hit: 'Treffer',
  crit: 'Krit',
  crit_callout: 'Krit-Ansage',
  crit_charge: 'Krit aufladen',
  miss: 'Verfehlt',
  fall: 'Fällt',
  phase_player: 'Phase: Spieler',
  phase_enemy: 'Phase: Gegner',
  menu: 'Menü',
  select: 'Wählen',
  back: 'Zurück',
  step: 'Schritt',
  heal: 'Heilen',
  door: 'Tür',
  reinforcement: 'Verstärkung',
  hint: 'Hinweis',
  level_up: 'Aufstieg',
  victory: 'Sieg',
  defeat: 'Niederlage',
}

/** Sound names before the English rename; custom files and saved volumes may still use them. */
export const LEGACY_SOUND_NAMES: Readonly<Record<string, SoundName>> = {
  kampf_start: 'combat_start',
  zielansage: 'objective',
  schlag: 'strike',
  schlag_schwert: 'strike_sword',
  schlag_lanze: 'strike_lance',
  schlag_axt: 'strike_axe',
  schlag_bogen: 'strike_bow',
  schlag_faust: 'strike_fist',
  schlag_wunschmagie: 'strike_wish_magic',
  schlag_willensmagie: 'strike_will_magic',
  schlag_stab: 'strike_staff',
  treffer: 'hit',
  krit: 'crit',
  krit_ansage: 'crit_callout',
  krit_aufladen: 'crit_charge',
  verfehlt: 'miss',
  faellt: 'fall',
  phase_spieler: 'phase_player',
  phase_gegner: 'phase_enemy',
  menue: 'menu',
  waehlen: 'select',
  zurueck: 'back',
  schritt: 'step',
  heilen: 'heal',
  tuer: 'door',
  verstaerkung: 'reinforcement',
  hinweis: 'hint',
  aufstieg: 'level_up',
  sieg: 'victory',
  niederlage: 'defeat',
}

const KNOWN = new Set<string>(SOUND_NAMES)

/** The sound a name stands for, also for names from before the rename; undefined if unknown. */
export function soundName(name: string): SoundName | undefined {
  if (KNOWN.has(name)) return name as SoundName
  return LEGACY_SOUND_NAMES[name]
}
