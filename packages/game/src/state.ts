/**
 * Spielzustand einer laufenden Begegnung – Phase 4, Meilenstein 1.
 * Reine Daten (JSON-serialisierbar); verändert wird er nur über Ereignisse (events.ts).
 */
import type { DownedState } from '@faden/rules'
import type { FigurState, SlotWahl } from './figuren.ts'
import { hatZustand, type ZustandEintrag } from './zustaende.ts'
import type { Wolke } from './flaeche.ts'

export type Seite = 'spieler' | 'gegner'

export type Quelle = { kind: 'figur'; id: string } | { kind: 'gegner'; vorlage: string; stufe: number }

export interface EinheitState {
  id: string
  name: string
  /** Kurzzeichen für die Marke auf der Karte (wie in Kampfkarten.md). */
  kuerzel: string
  quelle: Quelle
  seite: Seite
  /** Auf der Karte? (false: Verstärkung noch nicht da, gefallen oder zurückgezogen) */
  aktiv: boolean
  x: number
  y: number
  hp: number
  maxHp: number
  /** Ausgerüstete Waffe (ID). */
  waffe: string
  /** Haltbarkeit je Waffe (nur für Kampftechniken, E-13). */
  haltbarkeit: Record<string, number>
  erstarrung: number
  amBoden: DownedState | null
  /** Durch Heilen am Boden schon einmal aufgestanden (1× pro Kampf, 01 §5.1). */
  aufgestandenGenutzt: boolean
  hatBewegt: boolean
  hatGehandelt: boolean
  /** In diesem Zug verbrauchte Bewegung. */
  bewegt: number
  /** Schlüssel der letzten Aktionen („waffe:…“, „kunst:…“, „keine“) – für „vorhersehbar“ (04 §3). */
  aktionen: string[]
  /** Spieler, der die Einheit steuert (null = SL). */
  spielerId: string | null
  /** Was mit der Einheit zuletzt passiert ist, für die Anzeige (gefallen, zurückgezogen …). */
  status: 'kampfbereit' | 'gefallen' | 'zurueckgezogen' | 'wartet_auf_einsatz'
  /** Verhalten aus der Begegnung (Gegner, E-79). Fehlt es: angreifen. */
  verhalten?: 'angreifen' | 'halten' | 'bereich_bewachen' | 'ignoriert'
  /** Startfeld (für „bereich_bewachen“). */
  start?: [number, number]
  /** Verstärkung: ab welcher Runde, ggf. mit Bedingung (E-80). */
  einsatz?: { runde: number; bedingung?: string }
  /** Inventar während der Begegnung (Waffen und Gegenstände; Tauschen ändert es). Fehlt es: aus den Daten. */
  inventar?: string[]
  /** Verbleibende Ladungen der Gegenstände im Inventar. */
  ladungen?: Record<string, number>
  /** Trägt diese Einheit gerade (Retten, 01 §3.2)? */
  traegt?: string | null
  /** Wird diese Einheit getragen? (Sie ist dann nicht auf der Karte.) */
  getragenVon?: string | null
  /** Zeitlich begrenzte Zustände (E-98/E-99). */
  zustaende?: ZustandEintrag[]
  /** Restbewegung nach der Aktion (Canto, E-99). */
  rest?: number
  /** Feld vor dem Ziehen, solange der Zug noch zurückgenommen werden darf (E-109). */
  vorher?: [number, number] | null
  /** Handlungen je Phase (Bosse, E-99) und davon noch übrig nach der ersten. */
  zuegeProPhase?: number
  zuegeUebrig?: number
  /** Genutzte aktive Fähigkeiten dieser Begegnung (E-97): Anzahl und Runde des letzten Einsatzes. */
  nutzungen?: Record<string, { anzahl: number; runde: number }>
  /** Besiegte Gegner in dieser Begegnung („Beschleunigen“, E-123). */
  siege?: number
  /** Auren mit Chance („Regieanweisung“, E-123): beim letzten Wurf zu Beginn der eigenen Phase ausgelöst. */
  auraAktiv?: boolean
  /** Barriere (E-124): übrige Kreise, Punkte des äußeren, Punkte je Kreis, versiegelt. */
  barriere?: { kreise: number; punkte: number; max: number; versiegelt: boolean }
  /** Steht überall zugleich (E-124). */
  ueberall?: boolean
  /** Nummer in der Gegnerliste der Begegnung (für ihre Kampfgespräche, E-133). Die Texte selbst stehen nicht im Stand. */
  gegnerNr?: number
}

export interface Spielstand {
  /** Zähler der angewendeten Ereignisse. */
  seq: number
  begegnung: string | null
  karte: string | null
  runde: number
  phase: Seite
  einheiten: Record<string, EinheitState>
  /** Erbe (Figur-ID) → Spieler-ID. Gilt auch zwischen Begegnungen. */
  zuteilung: Record<string, string | null>
  regeln: {
    /** One-Shot: kein Rückzug, stattdessen Erstarrung 4 (04 §11). */
    keinRueckzug: boolean
  }
  /** Spielerfiguren (Entwürfe und freigegebene, E-69/E-70). */
  figuren: Record<string, FigurState>
  /** Erben (E-115): belegte Slots, Verliehenes und Entzogenes. Fehlt: wie in den Daten. */
  erbenSlots?: Record<string, SlotWahl>
  /** Gemeinsamer Vorrat der Gruppe. */
  konvoi: string[]
  /** EP je Spielerfigur in der laufenden Begegnung (für nicht eingesetzte Figuren, 02 §7). */
  begegnungEp: Record<string, number>
  /** Geöffnete Türen, Truhen, umgelegte Hebel dieser Begegnung ("x,y"). */
  geoeffnet: string[]
  /** Kristallwolken dieser Begegnung (E-98). Fehlt: keine. */
  wolken?: Wolke[]
  /** Gerade gezeigte Szene (E-102): an = Spieler-IDs, null = alle. */
  szene?: { id: string; an: string[] | null } | null
  /** Offene Proben, die die SL angefordert hat (E-103). */
  probenAnfragen?: ProbenAnfrage[]
  /** Aufstellung vor dem Kampf (E-104): Felder der Startzone; fehlt = der Kampf läuft. */
  aufstellung?: string[] | null
  /** Zielansage zu Kampfbeginn (E-125): Sieg und Niederlage für alle, bis jemand sie schließt. */
  zielAnsage?: boolean
  /**
   * Ausgang der Begegnung (E-138): Sieg oder Niederlage steht fest. Die Karte ist gesperrt, alle sehen die
   * Einblendung, bis die SL die Begegnung abschließt. auto = von selbst erkannt (Siegbedingung bzw. kein Held mehr).
   */
  ausgang?: Ausgang | null
  /** Die SL hat einen erkannten Ausgang zurückgenommen (E-138): in dieser Begegnung nicht mehr von selbst. */
  ausgangAus?: boolean
  /** Angekündigte Gambits (E-124): für alle sichtbar, bis die SL sie ausführt oder verwirft. */
  ankuendigungen?: Ankuendigung[]
  /** Bildausschnitte für die Krit-Einblendung (E-107), je Bildschlüssel; `gespraech_<basis>` = Gesicht im Kampfgespräch (E-137). */
  ausschnitte?: Record<string, Ausschnitt>
  /**
   * Erkundung (E-132): Die Gruppe steht auf einer Erkundungskarte. Bleibt während eines Kampfs auf derselben
   * Karte bestehen; nach dem Kampf geht es dort weiter. Fehlt: keine Erkundung.
   */
  erkundung?: Erkundung | null
  /** Kampfgespräche dieser Begegnung, die schon liefen („Gegner-ID|Figur-ID“, E-133). */
  gespraecheGefuehrt?: string[]
}

/** Erkundung (E-132): Karte, aufgedeckte Bereiche (Zonen der Art „bereich“), Bewegung gesperrt? */
export interface Erkundung {
  karte: string
  aufgedeckt: string[]
  gesperrt: boolean
}

/** Spontaner Kampf auf einer Erkundungskarte ohne vorbereitete Begegnung (E-132). */
export const SPONTAN = 'spontan'

/** Ausgang einer Begegnung (E-138). grund: die erfüllte Bedingung o. Ä., für die Einblendung. */
export interface Ausgang {
  art: 'sieg' | 'niederlage'
  grund?: string
  auto?: boolean
}

/** Erkundung ohne laufenden Kampf (E-132): Figuren bewegen sich frei, ohne Züge. */
export const erkundetFrei = (s: Spielstand): boolean => !!s.erkundung && !s.begegnung

/** Ein angekündigtes Gambit (E-124): Wer, welche Fähigkeit, welche Option (Richtung oder Feld) und die Felder. */
export interface Ankuendigung {
  id: string
  von: string
  faehigkeit: string
  option: string
  felder: string[]
  runde: number
}

/** Ausschnitt eines Bildes (E-107): Lage und Größe als Anteil von Breite und Höhe (0–1), Form. */
export interface Ausschnitt {
  x: number
  y: number
  w: number
  h: number
  form: 'kreis' | 'quadrat'
}

/** Eine angeforderte Probe (E-103): Der Spieler der Figur würfelt sie selbst. */
export interface ProbenAnfrage {
  id: string
  figur: string
  /** Spieler, der würfeln soll (null = SL). */
  spieler: string | null
  wert: string
  schwierigkeit: 'leicht' | 'normal' | 'schwer' | 'sehr_schwer' | 'heroisch'
  fertigkeit?: string
  bonus?: number
  notiz?: string
}

export const leererStand = (): Spielstand => ({
  seq: 0,
  begegnung: null,
  karte: null,
  runde: 0,
  phase: 'spieler',
  einheiten: {},
  zuteilung: {},
  regeln: { keinRueckzug: false },
  figuren: {},
  konvoi: [],
  begegnungEp: {},
  geoeffnet: [],
  wolken: [],
})

/** Eine Einheit ist auf der Karte und kann handeln (nicht am Boden, nicht handlungsunfähig). */
export const kannHandeln = (e: EinheitState): boolean => e.aktiv && e.amBoden === null && e.erstarrung < 4 && !hatZustand(e, 'handlungsunfaehig')

/** Vorhersehbar: die letzten beiden Aktionen nutzten dieselbe Waffe bzw. Kunst (04 §3). */
export function istVorhersehbar(e: EinheitState): boolean {
  const n = e.aktionen.length
  if (n < 2) return false
  const a = e.aktionen[n - 1]!
  return a !== 'keine' && a === e.aktionen[n - 2]
}

/** Felder, die von Einheiten belegt sind (auch am Boden: der Körper blockiert das Feld). */
export function belegung(stand: Spielstand, ausser?: string) {
  const spieler = new Set<string>()
  const gegner = new Set<string>()
  for (const e of Object.values(stand.einheiten)) {
    if (!e.aktiv || e.id === ausser) continue
    ;(e.seite === 'spieler' ? spieler : gegner).add(`${e.x},${e.y}`)
  }
  return { spieler, gegner }
}
