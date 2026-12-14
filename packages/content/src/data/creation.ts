/**
 * Data for character creation (02 §2, E-72): origins, backgrounds, skills.
 * First draft (O-05) – the GM may change names and lists at any time.
 */
import { RANK_THRESHOLDS, type WeaponType } from '@faden/rules'

/** Skills for checks (01 §6). A trained skill gives +FERTIGKEIT_BONUS on matching checks. */
export const SKILLS = [
  { id: 'athletik', name: 'Athletik', hint: 'Klettern, Springen, Schwimmen, Kraftakte' },
  { id: 'heimlichkeit', name: 'Heimlichkeit', hint: 'Schleichen, Verstecken' },
  { id: 'fingerfertigkeit', name: 'Fingerfertigkeit', hint: 'Schlösser, Taschen, feine Handarbeit' },
  { id: 'wahrnehmung', name: 'Wahrnehmung', hint: 'Bemerken, Suchen, Lauschen' },
  { id: 'nachforschen', name: 'Nachforschen', hint: 'Archive, Spuren, Schlussfolgern' },
  { id: 'lore_wunsch', name: 'Lore (Wunsch)', hint: 'Elyndra, Herzlicht, Träume, Wunschmagie' },
  { id: 'lore_wille', name: 'Lore (Wille)', hint: 'Durnmark, Ewige Flamme, Eide, Willensmagie' },
  { id: 'heilkunde', name: 'Heilkunde', hint: 'Wunden versorgen, Krankheiten, Gifte' },
  { id: 'ueberzeugen', name: 'Überzeugen', hint: 'Verhandeln, Bitten, Mut machen' },
  { id: 'taeuschen', name: 'Täuschen', hint: 'Lügen, Verkleiden, Ablenken' },
  { id: 'einschuechtern', name: 'Einschüchtern', hint: 'Drohen, Befehlen' },
  { id: 'auftreten', name: 'Auftreten', hint: 'Singen, Spielen, Erzählen' },
] as const
export type SkillId = (typeof SKILLS)[number]['id']
export const SKILL_BONUS = 10

/** Origin (campaign rule: at least one character per side). */
export const ORIGINS = [
  { id: 'wunsch', name: 'Wunschgeboren (Elyndra)', aptitude: 'wish', skill: 'lore_wunsch' },
  { id: 'wille', name: 'Willensgeboren (Durnmark)', aptitude: 'will', skill: 'lore_wille' },
] as const
export type OriginId = (typeof ORIGINS)[number]['id']

export const BACKGROUNDS = [
  { id: 'gardist', name: 'Gardist', skills: ['athletik', 'einschuechtern'], description: 'Hat Wache gestanden, Befehle gegeben und befolgt.' },
  { id: 'gelehrter', name: 'Gelehrter', skills: ['nachforschen', 'heilkunde'], description: 'Archive, Bücher, Experimente – und zu wenig Schlaf.' },
  { id: 'strassenkind', name: 'Straßenkind', skills: ['heimlichkeit', 'fingerfertigkeit'], description: 'In den Gassen Saumbrücks groß geworden.' },
  { id: 'flammenhueter', name: 'Flammenhüter', skills: ['ueberzeugen', 'wahrnehmung'], description: 'Hat am Feuer gedient und Menschen Trost gegeben.' },
  { id: 'heiler', name: 'Heiler', skills: ['heilkunde', 'wahrnehmung'], description: 'Kennt Kräuter, Verbände und das Warten an Krankenbetten.' },
  { id: 'spielmann', name: 'Spielmann', skills: ['auftreten', 'taeuschen'], description: 'Zieht mit Liedern und Geschichten durchs Land.' },
  { id: 'wildhueter', name: 'Wildhüter', skills: ['wahrnehmung', 'athletik'], description: 'Wälder, Spuren, Wetter – und die Stille dazwischen.' },
  { id: 'haendler', name: 'Händler', skills: ['ueberzeugen', 'nachforschen'], description: 'Weiß, was Dinge wert sind, und was Menschen wollen.' },
] as const
export type BackgroundId = (typeof BACKGROUNDS)[number]['id']

/** Base classes of creation. */
export const BASE_CLASSES = ['rekrut', 'novize'] as const

/** Starting weapon per weapon type (rank E); magic is learned as spells (E-121), so there is a healing potion instead. */
export const START_WEAPON: Partial<Record<WeaponType, string>> = {
  sword: 'eisenschwert',
  lance: 'eisenlanze',
  axe: 'eisenaxt',
  bow: 'eisenbogen',
  fist: 'eisenfaust',
  white_magic: 'heiltrank',
  black_magic: 'heiltrank',
  staff: 'heiltrank',
}

/** Rang-EP-Schwellen (02 §6): E 0, D 20, C 50, B 100, A 170, S 260. */
/** Rank EP thresholds (02 §6); the same as RANK_THRESHOLDS in the rules core. */
export const RANK_EXP = RANK_THRESHOLDS

/** Class EP up to mastery per class tier (02 §7). */
export const MASTERY_NEED = { base: 10, beginner: 20, specialist: 40, advanced: 60, master: 80, lore: 999 } as const
