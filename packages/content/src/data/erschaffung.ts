/**
 * Daten für die Figurenerschaffung (02 §2, E-72): Herkünfte, Hintergründe, Fertigkeiten.
 * Erstentwurf (O-05) – Namen und Listen darf die SL jederzeit ändern.
 */
import { RANK_THRESHOLDS, type WeaponType } from '@faden/rules'

/** Fertigkeiten für Proben (01 §6). Eine geübte Fertigkeit gibt +FERTIGKEIT_BONUS auf passende Proben. */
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

/** Herkunft (Kampagnenregel: mindestens eine Figur pro Seite). */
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

/** Grundklassen der Erschaffung. */
export const BASE_CLASSES = ['rekrut', 'novize'] as const

/** Startwaffe je Waffenart (Rang E); Magie lernt man als Zauber (E-121), dafür gibt es einen Heiltrank. */
export const START_WEAPON: Partial<Record<WeaponType, string>> = {
  sword: 'eisenschwert',
  lance: 'eisenlanze',
  axe: 'eisenaxt',
  bow: 'eisenbogen',
  fist: 'eisenfaust',
  wish_magic: 'heiltrank',
  will_magic: 'heiltrank',
  staff: 'heiltrank',
}

/** Rang-EP-Schwellen (02 §6): E 0, D 20, C 50, B 100, A 170, S 260. */
/** Rang-EP-Schwellen (02 §6); dieselben wie RANK_THRESHOLDS im Regelkern. */
export const RANK_EXP = RANK_THRESHOLDS

/** Klassen-EP bis zur Meisterung je Klassenstufe (02 §7). */
export const MASTERY_NEED = { base: 10, beginner: 20, specialist: 40, advanced: 60, master: 80, lore: 999 } as const
