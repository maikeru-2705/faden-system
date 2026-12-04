/**
 * Daten für die Figurenerschaffung (02 §2, E-72): Herkünfte, Hintergründe, Fertigkeiten.
 * Erstentwurf (O-05) – Namen und Listen darf die SL jederzeit ändern.
 */
import { RANK_THRESHOLDS, type WeaponType } from '@faden/rules'

/** Fertigkeiten für Proben (01 §6). Eine geübte Fertigkeit gibt +FERTIGKEIT_BONUS auf passende Proben. */
export const FERTIGKEITEN = [
  { id: 'athletik', name: 'Athletik', hinweis: 'Klettern, Springen, Schwimmen, Kraftakte' },
  { id: 'heimlichkeit', name: 'Heimlichkeit', hinweis: 'Schleichen, Verstecken' },
  { id: 'fingerfertigkeit', name: 'Fingerfertigkeit', hinweis: 'Schlösser, Taschen, feine Handarbeit' },
  { id: 'wahrnehmung', name: 'Wahrnehmung', hinweis: 'Bemerken, Suchen, Lauschen' },
  { id: 'nachforschen', name: 'Nachforschen', hinweis: 'Archive, Spuren, Schlussfolgern' },
  { id: 'lore_wunsch', name: 'Lore (Wunsch)', hinweis: 'Elyndra, Herzlicht, Träume, Wunschmagie' },
  { id: 'lore_wille', name: 'Lore (Wille)', hinweis: 'Durnmark, Ewige Flamme, Eide, Willensmagie' },
  { id: 'heilkunde', name: 'Heilkunde', hinweis: 'Wunden versorgen, Krankheiten, Gifte' },
  { id: 'ueberzeugen', name: 'Überzeugen', hinweis: 'Verhandeln, Bitten, Mut machen' },
  { id: 'taeuschen', name: 'Täuschen', hinweis: 'Lügen, Verkleiden, Ablenken' },
  { id: 'einschuechtern', name: 'Einschüchtern', hinweis: 'Drohen, Befehlen' },
  { id: 'auftreten', name: 'Auftreten', hinweis: 'Singen, Spielen, Erzählen' },
] as const
export type FertigkeitId = (typeof FERTIGKEITEN)[number]['id']
export const FERTIGKEIT_BONUS = 10

/** Herkunft (Kampagnenregel: mindestens eine Figur pro Seite). */
export const HERKUENFTE = [
  { id: 'wunsch', name: 'Wunschgeboren (Elyndra)', anlage: 'wunsch', fertigkeit: 'lore_wunsch' },
  { id: 'wille', name: 'Willensgeboren (Durnmark)', anlage: 'wille', fertigkeit: 'lore_wille' },
] as const
export type HerkunftId = (typeof HERKUENFTE)[number]['id']

export const HINTERGRUENDE = [
  { id: 'gardist', name: 'Gardist', fertigkeiten: ['athletik', 'einschuechtern'], beschreibung: 'Hat Wache gestanden, Befehle gegeben und befolgt.' },
  { id: 'gelehrter', name: 'Gelehrter', fertigkeiten: ['nachforschen', 'heilkunde'], beschreibung: 'Archive, Bücher, Experimente – und zu wenig Schlaf.' },
  { id: 'strassenkind', name: 'Straßenkind', fertigkeiten: ['heimlichkeit', 'fingerfertigkeit'], beschreibung: 'In den Gassen Saumbrücks groß geworden.' },
  { id: 'flammenhueter', name: 'Flammenhüter', fertigkeiten: ['ueberzeugen', 'wahrnehmung'], beschreibung: 'Hat am Feuer gedient und Menschen Trost gegeben.' },
  { id: 'heiler', name: 'Heiler', fertigkeiten: ['heilkunde', 'wahrnehmung'], beschreibung: 'Kennt Kräuter, Verbände und das Warten an Krankenbetten.' },
  { id: 'spielmann', name: 'Spielmann', fertigkeiten: ['auftreten', 'taeuschen'], beschreibung: 'Zieht mit Liedern und Geschichten durchs Land.' },
  { id: 'wildhueter', name: 'Wildhüter', fertigkeiten: ['wahrnehmung', 'athletik'], beschreibung: 'Wälder, Spuren, Wetter – und die Stille dazwischen.' },
  { id: 'haendler', name: 'Händler', fertigkeiten: ['ueberzeugen', 'nachforschen'], beschreibung: 'Weiß, was Dinge wert sind, und was Menschen wollen.' },
] as const
export type HintergrundId = (typeof HINTERGRUENDE)[number]['id']

/** Grundklassen der Erschaffung. */
export const GRUNDKLASSEN = ['rekrut', 'novize'] as const

/** Startwaffe je Waffenart (Rang E); Magie lernt man als Zauber (E-121), dafür gibt es einen Heiltrank. */
export const STARTWAFFE: Partial<Record<WeaponType, string>> = {
  schwert: 'eisenschwert',
  lanze: 'eisenlanze',
  axt: 'eisenaxt',
  bogen: 'eisenbogen',
  faust: 'eisenfaust',
  wunschmagie: 'heiltrank',
  willensmagie: 'heiltrank',
  stab: 'heiltrank',
}

/** Rang-EP-Schwellen (02 §6): E 0, D 20, C 50, B 100, A 170, S 260. */
/** Rang-EP-Schwellen (02 §6); dieselben wie RANK_THRESHOLDS im Regelkern. */
export const RANG_EP = RANK_THRESHOLDS

/** Klassen-EP bis zur Meisterung je Klassenstufe (02 §7). */
export const MEISTERUNG_BEDARF = { grund: 10, anfaenger: 20, spezialist: 40, fortgeschritten: 60, meister: 80, lore: 999 } as const
