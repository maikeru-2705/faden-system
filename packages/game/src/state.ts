/**
 * Spielzustand einer laufenden Begegnung – Phase 4, Meilenstein 1.
 * Reine Daten (JSON-serialisierbar); verändert wird er nur über Ereignisse (events.ts).
 */
import type { DownedState } from '@faden/rules'
import type { CharacterState, SlotChoice } from './characters/rules.ts'
import { hasStatus, type StatusEntry } from './statuses.ts'
import type { Cloud } from './combat/areas.ts'

export type Side = 'player' | 'enemy'

export type Source = { kind: 'character'; id: string } | { kind: 'enemy'; template: string; level: number }

export interface UnitState {
  id: string
  name: string
  /** Kurzzeichen für die Marke auf der Karte (wie in Kampfkarten.md). */
  abbreviation: string
  source: Source
  side: Side
  /** Auf der Karte? (false: Verstärkung noch nicht da, gefallen oder zurückgezogen) */
  active: boolean
  x: number
  y: number
  hp: number
  maxHp: number
  /** Ausgerüstete Waffe (ID). */
  weapon: string
  /** Haltbarkeit je Waffe (nur für Kampftechniken, E-13). */
  durability: Record<string, number>
  torpor: number
  downed: DownedState | null
  /** Durch Heilen am Boden schon einmal aufgestanden (1× pro Kampf, 01 §5.1). */
  stoodUpUsed: boolean
  hasMoved: boolean
  hasActed: boolean
  /** In diesem Zug verbrauchte Bewegung. */
  moved: number
  /** Schlüssel der letzten Aktionen („waffe:…“, „kunst:…“, „keine“) – für „vorhersehbar“ (04 §3). */
  actions: string[]
  /** Spieler, der die Einheit steuert (null = SL). */
  playerId: string | null
  /** Was mit der Einheit zuletzt passiert ist, für die Anzeige (gefallen, zurückgezogen …). */
  status: 'ready' | 'fallen' | 'retreated' | 'awaiting_deployment'
  /** Verhalten aus der Begegnung (Gegner, E-79). Fehlt es: angreifen. */
  behavior?: 'attack' | 'hold' | 'guard_area' | 'ignore'
  /** Startfeld (für „bereich_bewachen“). */
  start?: [number, number]
  /** Verstärkung: ab welcher Runde, ggf. mit Bedingung (E-80). */
  use?: { round: number; condition?: string }
  /** Inventar während der Begegnung (Waffen und Gegenstände; Tauschen ändert es). Fehlt es: aus den Daten. */
  inventory?: string[]
  /** Verbleibende Ladungen der Gegenstände im Inventar. */
  charges?: Record<string, number>
  /** Trägt diese Einheit gerade (Retten, 01 §3.2)? */
  carries?: string | null
  /** Wird diese Einheit getragen? (Sie ist dann nicht auf der Karte.) */
  carriedBy?: string | null
  /** Zeitlich begrenzte Zustände (E-98/E-99). */
  statuses?: StatusEntry[]
  /** Restbewegung nach der Aktion (Canto, E-99). */
  rest?: number
  /** Feld vor dem Ziehen, solange der Zug noch zurückgenommen werden darf (E-109). */
  before?: [number, number] | null
  /** Handlungen je Phase (Bosse, E-99) und davon noch übrig nach der ersten. */
  turnsPerPhase?: number
  turnsLeft?: number
  /** Genutzte aktive Fähigkeiten dieser Begegnung (E-97): Anzahl und Runde des letzten Einsatzes. */
  uses?: Record<string, { count: number; round: number }>
  /** Besiegte Gegner in dieser Begegnung („Beschleunigen“, E-123). */
  victories?: number
  /** Auren mit Chance („Regieanweisung“, E-123): beim letzten Wurf zu Beginn der eigenen Phase ausgelöst. */
  auraActive?: boolean
  /** Barriere (E-124): übrige Kreise, Punkte des äußeren, Punkte je Kreis, versiegelt. */
  barrier?: { circles: number; points: number; max: number; sealed: boolean }
  /** Steht überall zugleich (E-124). */
  everywhere?: boolean
  /** Nummer in der Gegnerliste der Begegnung (für ihre Kampfgespräche, E-133). Die Texte selbst stehen nicht im Stand. */
  enemyNo?: number
}

export interface GameState {
  /** Zähler der angewendeten Ereignisse. */
  seq: number
  encounter: string | null
  map: string | null
  round: number
  phase: Side
  units: Record<string, UnitState>
  /** Erbe (Figur-ID) → Spieler-ID. Gilt auch zwischen Begegnungen. */
  assignment: Record<string, string | null>
  rules: {
    /** One-Shot: kein Rückzug, stattdessen Erstarrung 4 (04 §11). */
    noRetreat: boolean
  }
  /** Spielerfiguren (Entwürfe und freigegebene, E-69/E-70). */
  characters: Record<string, CharacterState>
  /** Erben (E-115): belegte Slots, Verliehenes und Entzogenes. Fehlt: wie in den Daten. */
  heirSlots?: Record<string, SlotChoice>
  /** Gemeinsamer Vorrat der Gruppe. */
  konvoi: string[]
  /** EP je Spielerfigur in der laufenden Begegnung (für nicht eingesetzte Figuren, 02 §7). */
  encounterExp: Record<string, number>
  /** Geöffnete Türen, Truhen, umgelegte Hebel dieser Begegnung ("x,y"). */
  opened: string[]
  /** Kristallwolken dieser Begegnung (E-98). Fehlt: keine. */
  clouds?: Cloud[]
  /** Gerade gezeigte Szene (E-102): an = Spieler-IDs, null = alle. */
  scene?: { id: string; on: string[] | null } | null
  /** Offene Proben, die die SL angefordert hat (E-103). */
  checkRequests?: CheckRequest[]
  /** Aufstellung vor dem Kampf (E-104): Felder der Startzone; fehlt = der Kampf läuft. */
  deployment?: string[] | null
  /** Zielansage zu Kampfbeginn (E-125): Sieg und Niederlage für alle, bis jemand sie schließt. */
  targetAnnouncement?: boolean
  /**
   * Ausgang der Begegnung (E-138): Sieg oder Niederlage steht fest. Die Karte ist gesperrt, alle sehen die
   * Einblendung, bis die SL die Begegnung abschließt. auto = von selbst erkannt (Siegbedingung bzw. kein Held mehr).
   */
  outcome?: Outcome | null
  /** Die SL hat einen erkannten Ausgang zurückgenommen (E-138): in dieser Begegnung nicht mehr von selbst. */
  outcomeOff?: boolean
  /** Angekündigte Gambits (E-124): für alle sichtbar, bis die SL sie ausführt oder verwirft. */
  announcements?: Announcement[]
  /** Bildausschnitte für die Krit-Einblendung (E-107), je Bildschlüssel; `gespraech_<basis>` = Gesicht im Kampfgespräch (E-137). */
  crops?: Record<string, Crop>
  /**
   * Erkundung (E-132): Die Gruppe steht auf einer Erkundungskarte. Bleibt während eines Kampfs auf derselben
   * Karte bestehen; nach dem Kampf geht es dort weiter. Fehlt: keine Erkundung.
   */
  exploration?: Exploration | null
  /** Kampfgespräche dieser Begegnung, die schon liefen („Gegner-ID|Figur-ID“, E-133). */
  dialoguesHeld?: string[]
}

/** Erkundung (E-132): Karte, aufgedeckte Bereiche (Zonen der Art „bereich“), Bewegung gesperrt? */
export interface Exploration {
  map: string
  revealed: string[]
  locked: boolean
}

/** Spontaner Kampf auf einer Erkundungskarte ohne vorbereitete Begegnung (E-132). */
export const SPONTANEOUS = 'spontan'

/** Ausgang einer Begegnung (E-138). grund: die erfüllte Bedingung o. Ä., für die Einblendung. */
export interface Outcome {
  kind: 'victory' | 'defeat'
  reason?: string
  auto?: boolean
}

/** Erkundung ohne laufenden Kampf (E-132): Figuren bewegen sich frei, ohne Züge. */
export const exploredFree = (s: GameState): boolean => !!s.exploration && !s.encounter

/** Ein angekündigtes Gambit (E-124): Wer, welche Fähigkeit, welche Option (Richtung oder Feld) und die Felder. */
export interface Announcement {
  id: string
  from: string
  ability: string
  option: string
  tiles: string[]
  round: number
}

/** Ausschnitt eines Bildes (E-107): Lage und Größe als Anteil von Breite und Höhe (0–1), Form. */
export interface Crop {
  x: number
  y: number
  w: number
  h: number
  form: 'circle' | 'square'
}

/** Eine angeforderte Probe (E-103): Der Spieler der Figur würfelt sie selbst. */
export interface CheckRequest {
  id: string
  character: string
  /** Spieler, der würfeln soll (null = SL). */
  player: string | null
  value: string
  difficulty: 'easy' | 'normal' | 'hard' | 'very_hard' | 'heroic'
  skill?: string
  bonus?: number
  note?: string
}

export const emptyState = (): GameState => ({
  seq: 0,
  encounter: null,
  map: null,
  round: 0,
  phase: 'player',
  units: {},
  assignment: {},
  rules: { noRetreat: false },
  characters: {},
  konvoi: [],
  encounterExp: {},
  opened: [],
  clouds: [],
})

/** Eine Einheit ist auf der Karte und kann handeln (nicht am Boden, nicht handlungsunfähig). */
export const canAct = (e: UnitState): boolean => e.active && e.downed === null && e.torpor < 4 && !hasStatus(e, 'incapacitated')

/** Vorhersehbar: die letzten beiden Aktionen nutzten dieselbe Waffe bzw. Kunst (04 §3). */
export function isPredictable(e: UnitState): boolean {
  const n = e.actions.length
  if (n < 2) return false
  const a = e.actions[n - 1]!
  return a !== 'keine' && a === e.actions[n - 2]
}

/** Felder, die von Einheiten belegt sind (auch am Boden: der Körper blockiert das Feld). */
export function occupancy(gameState: GameState, except?: string) {
  const player = new Set<string>()
  const enemy = new Set<string>()
  for (const e of Object.values(gameState.units)) {
    if (!e.active || e.id === except) continue
    ;(e.side === 'player' ? player : enemy).add(`${e.x},${e.y}`)
  }
  return { player: player, enemies: enemy }
}
