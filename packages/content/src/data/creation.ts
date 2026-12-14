/**
 * Data for character creation (02 §2, E-72): origins, backgrounds, skills.
 * Skills, origins and backgrounds are content: `content.skills` etc., with the campaign's rule packs.
 */
import type { z } from 'zod'
import { RANK_THRESHOLDS, type WeaponType } from '@faden/rules'
import type { BackgroundSchema, OriginSchema, SkillSchema } from '../schemas.ts'

/** Skills for checks (01 §6). A trained skill gives +SKILL_BONUS on matching checks. Rule packs add their own. */
export const coreSkills: Array<z.input<typeof SkillSchema>> = [
  { id: 'athletik', name: 'Athletik', hint: 'Klettern, Springen, Schwimmen, Kraftakte' },
  { id: 'heimlichkeit', name: 'Heimlichkeit', hint: 'Schleichen, Verstecken' },
  { id: 'fingerfertigkeit', name: 'Fingerfertigkeit', hint: 'Schlösser, Taschen, feine Handarbeit' },
  { id: 'wahrnehmung', name: 'Wahrnehmung', hint: 'Bemerken, Suchen, Lauschen' },
  { id: 'nachforschen', name: 'Nachforschen', hint: 'Archive, Spuren, Schlussfolgern' },
  { id: 'sagenkunde', name: 'Sagenkunde', hint: 'Geschichte, Legenden, Magie' },
  { id: 'heilkunde', name: 'Heilkunde', hint: 'Wunden versorgen, Krankheiten, Gifte' },
  { id: 'ueberzeugen', name: 'Überzeugen', hint: 'Verhandeln, Bitten, Mut machen' },
  { id: 'taeuschen', name: 'Täuschen', hint: 'Lügen, Verkleiden, Ablenken' },
  { id: 'einschuechtern', name: 'Einschüchtern', hint: 'Drohen, Befehlen' },
  { id: 'auftreten', name: 'Auftreten', hint: 'Singen, Spielen, Erzählen' },
]
export const SKILL_BONUS = 10

/** Origin: +1 on one aptitude and a skill. A rule pack can bring its own instead (Faden: Elyndra and Durnmark). */
export const coreOrigins: Array<z.input<typeof OriginSchema>> = [
  { id: 'stadt', name: 'Aus der Stadt', aptitude: 'knowledge', skill: 'nachforschen' },
  { id: 'wildnis', name: 'Aus der Wildnis', aptitude: 'wisdom', skill: 'wahrnehmung' },
  { id: 'grenzland', name: 'Aus dem Grenzland', aptitude: 'will', skill: 'athletik' },
  { id: 'fahrend', name: 'Fahrendes Volk', aptitude: 'wish', skill: 'auftreten' },
]

export const coreBackgrounds: Array<z.input<typeof BackgroundSchema>> = [
  { id: 'gardist', name: 'Gardist', skills: ['athletik', 'einschuechtern'], description: 'Hat Wache gestanden, Befehle gegeben und befolgt.' },
  { id: 'gelehrter', name: 'Gelehrter', skills: ['nachforschen', 'heilkunde'], description: 'Archive, Bücher, Experimente – und zu wenig Schlaf.' },
  { id: 'strassenkind', name: 'Straßenkind', skills: ['heimlichkeit', 'fingerfertigkeit'], description: 'In den Gassen einer großen Stadt groß geworden.' },
  { id: 'heiler', name: 'Heiler', skills: ['heilkunde', 'wahrnehmung'], description: 'Kennt Kräuter, Verbände und das Warten an Krankenbetten.' },
  { id: 'spielmann', name: 'Spielmann', skills: ['auftreten', 'taeuschen'], description: 'Zieht mit Liedern und Geschichten durchs Land.' },
  { id: 'wildhueter', name: 'Wildhüter', skills: ['wahrnehmung', 'athletik'], description: 'Wälder, Spuren, Wetter – und die Stille dazwischen.' },
  { id: 'haendler', name: 'Händler', skills: ['ueberzeugen', 'nachforschen'], description: 'Weiß, was Dinge wert sind, und was Menschen wollen.' },
]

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
