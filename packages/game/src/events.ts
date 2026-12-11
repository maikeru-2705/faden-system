/**
 * Ereignisse und Reducer. Ereignisse sind Fakten mit allen Würfelergebnissen;
 * der Reducer ist rein und deterministisch, damit Server und Browser denselben Stand haben.
 */
import type { DownedState, MovementRankType, Stats, Strike, WeaponType } from '@faden/rules'
import type { Creation, CharacterState } from './characters/rules.ts'
import type { Announcement, Crop, UnitState, CheckRequest, Side } from './state.ts'
import { type Outcome } from './state.ts'
import { type StatusEntry } from './statuses.ts'
import type { Cloud } from './combat/areas.ts'

export interface CombatSequence {
  id: string
  hp: number
  /** Auf 0 HP gefallen: Spielerseite → am Boden, Gegner → gefallen. */
  downed: DownedState | null
  fallen: boolean
  /** Neue Erstarrung durch Treffer (E-95). */
  torpor?: number
  /** Neue Zustände durch Treffer (E-95). */
  statuses?: StatusEntry[]
  /** Zurückgestoßen auf dieses Feld. */
  x?: number
  y?: number
}

export type GameEvent =
  | {
      type: 'encounter/started'
      encounter: string
      map: string
      units: UnitState[]
      noRetreat: boolean
      deployment?: string[]
      /** Hinterhalt (E-132): Der Kampf beginnt mit der Gegnerphase (Runde 0, danach Runde 1 mit der Spielerphase). */
      starts?: 'enemy'
      /** Auf der Erkundungskarte begonnen (E-132): Diese Bereiche werden dabei aufgedeckt. */
      reveal?: string[]
    }
  /** Kampfgespräch vor dem ersten Kampf eines Helden mit einem Gegner (E-133). */
  | { type: 'dialogue/shown'; enemies: string; hero: string; key: string; rows: Array<{ speaker: 'enemy' | 'hero'; text: string }> }
  /** Erkundung (E-132): beginnen, frei ziehen, Bereiche aufdecken, Bewegung sperren, Marken setzen, beenden. */
  | { type: 'exploration/started'; map: string; units: UnitState[] }
  | { type: 'unit/dragged'; id: string; x: number; y: number }
  | { type: 'area/revealed'; area: string; revealed: boolean }
  | { type: 'exploration/locked'; locked: boolean }
  | { type: 'marker/placed'; unit: UnitState }
  | { type: 'marker/removed'; id: string }
  | { type: 'exploration/ended' }
  /** Aufstellung (E-104): eine Einheit auf ein Startfeld, ggf. Tausch mit einer anderen; Kampfbeginn. */
  | { type: 'unit/deployed'; id: string; x: number; y: number; swap?: { id: string; x: number; y: number } }
  | { type: 'combat/started' }
  /** Zielansage geschlossen (E-125): danach startet die Musik der Begegnung. */
  | { type: 'target/announcement_cleared' }
  /** Bildausschnitt für die Krit-Einblendung (E-107); null = entfernen. */
  | { type: 'image/crop'; key: string; crop: Crop | null }
  /** Angeforderte Probe (E-103) und ihr Abbruch. */
  | { type: 'check/requested'; request: CheckRequest }
  | { type: 'check/cancelled'; id: string }
  /** Ausgang festgestellt bzw. zurückgenommen (E-138): ausgang null = weiterkämpfen. */
  | { type: 'encounter/outcome'; outcome: Outcome | null }
  /** ausgang: so ging sie aus (E-138); fehlt = von der SL abgebrochen. */
  | { type: 'encounter/ended'; outcome?: Outcome['kind'] }
  /** Lager (E-33, E-100): alle Spielerfiguren wieder voll, Wunden und Erstarrung weg. hp: volle HP der Einheiten auf der Erkundungskarte (E-132). */
  | { type: 'camp/made'; hp?: Record<string, number> }
  /** Szene/Handout zeigen und beenden (E-102). */
  | { type: 'scene/shown'; scene: string; on: string[] | null }
  | { type: 'scene/ended' }
  | { type: 'assignment/set'; character: string; player: string | null; playerName?: string }
  /** endgueltig: der Zug hat etwas ausgelöst (Wolke …) und lässt sich nicht zurücknehmen. */
  | { type: 'unit/moved'; id: string; x: number; y: number; cost: number; final?: boolean }
  /** Zug zurückgenommen (E-109): zurück aufs alte Feld, die Einheit darf wieder ziehen. */
  | { type: 'unit/withdrawn'; id: string; x: number; y: number }
  /** Unterstützende Befehle (E-110): Stoßen, Umstellen, Platztausch, Zurückziehen. */
  | { type: 'unit/relocated'; from: string; target: string; kind: Support; tiles: Array<{ id: string; x: number; y: number }> }
  | { type: 'unit/weapon'; id: string; weapon: string }
  | {
      type: 'combat'
      attacker: string
      defender: string
      dist: number
      art: string | null
      weapon: string
      strikes: Strike[]
      follow: CombatSequence[]
      /** Haltbarkeitsverbrauch durch die Kampfkunst. */
      durability: number
    }
  | {
      type: 'healing'
      from: string
      target: string
      staff: string
      amount: number
      hpAfter: number
      standsUp: boolean
      selfHpAfter?: number
      /** Nutzungen des Heilzaubers (E-121). */
      consumption?: number
      /** Ausgelöste Heil-Fähigkeiten (E-123), z. B. „Gnadenlicht (12 gegen 38 %)“. */
      triggered?: string[]
    }
  | { type: 'roused'; from: string; target: string; torporAfter: number }
  | { type: 'waited'; id: string }
  | {
      type: 'phase/changed'
      phase: Side
      round: number
      /** Countdown-Ergebnisse zu Beginn der neuen Phase (01 §5.1). */
      downed: Array<{ id: string; downedState: DownedState | null; torpor: number; active: boolean; status: UnitState['status'] }>
    }
  | {
      type: 'gm/unit'
      id: string
      patch: Partial<Pick<UnitState, 'x' | 'y' | 'hp' | 'torpor' | 'active' | 'hasActed' | 'hasMoved' | 'downed' | 'status' | 'weapon' | 'statuses'>>
    }
  /** Restbewegung nach der Aktion (Canto, E-99). */
  | { type: 'unit/rest'; id: string; rest: number }
  /** Zustände und Erstarrung einer Einheit ändern sich (Fähigkeiten, Phasen-Wirkungen). */
  | { type: 'unit/status'; id: string; statuses: StatusEntry[]; torpor?: number; reason?: string }
  | {
      type: 'check'
      from: string
      who: string
      value: string
      chance: number
      roll: number
      success: boolean
      large: boolean
      patzer: boolean
      note?: string
      request?: string
    }
  /** Chat: nurSl = nur an die SL; an = Flüstern an Spieler (E-103); vonId = Absender (null = SL). */
  | { type: 'chat'; from: string; text: string; gmOnly?: boolean; on?: string[]; toNames?: string[]; fromId?: string | null }
  /** Barriere (E-124): Treffer oder ein gebrochener Kreis (`grund`, z. B. ein gesprochener Satz); `geoeffnet`: das Siegel fällt. */
  | { type: 'barrier/hit'; id: string; damage: number; circles: number; points: number; broken: number; sealed: boolean; reason?: string }
  | { type: 'barrier/opened'; id: string }
  /** Angekündigte Gambits (E-124). */
  | { type: 'gambit/announced'; announcement: Announcement }
  | { type: 'gambit/announcement_cleared'; id: string }
  /** Auren mit Chance zu Beginn der eigenen Phase (E-123): je Einheit Wurf und Ergebnis. */
  | { type: 'aura/rolled'; rolls: Array<{ id: string; ability: string; roll: number; chance: number; active: boolean }> }
  | { type: 'phase/effects'; changes: Array<{ id: string; hp: number; torpor: number; reason: string; downed?: DownedState; fallen?: boolean }> }
  /** Aktive Fähigkeit mit Wirkung (E-98): alle Änderungen und ggf. der Wurf. */
  | {
      type: 'action/effect'
      from: string
      ability: string
      target?: string
      changes: Array<{
        id: string
        hp?: number
        torpor?: number
        statuses?: StatusEntry[]
        hasMoved?: boolean
        hasActed?: boolean
        moved?: number
        rest?: number
        downed?: DownedState
        active?: boolean
        status?: UnitState['status']
      }>
      roll?: { roll: number; chance: number; success: boolean }
      text: string
      /** Gambit (E-96): getroffene Felder und je Ziel Wurf, Treffer, Schaden, Zustand. */
      tiles?: string[]
      hits?: Array<{ id: string; roll: number; chance: number; hit: boolean; damage: number; status?: string }>
      /** Neue Kristallwolke. */
      cloud?: Cloud
    }
  /** Herbeigerufene Einheit (Ruf der Leere, E-98). */
  | { type: 'unit/appeared'; unit: UnitState; source: string }
  | { type: 'reinforcement/arrived'; units: Array<{ id: string; x: number; y: number }> }
  // ── Aktionen (2c-3a) ──
  | { type: 'item/used'; from: string; target: string; item: string; rest: number; hpAfter: number; torporAfter: number; standsUp: boolean }
  | {
      type: 'unit/swapped'
      a: string
      b: string
      inventoryA: string[]
      inventoryB: string[]
      chargesA: Record<string, number>
      chargesB: Record<string, number>
      weaponA: string
      weaponB: string
    }
  | { type: 'unit/rescued'; from: string; target: string }
  | { type: 'unit/dropped'; from: string; target: string; x: number; y: number; action: boolean }
  | {
      type: 'object/opened'
      from: string
      x: number
      y: number
      kind: string
      item?: string
      into?: 'inventory' | 'konvoi'
      used?: { item: string; rest: number }
    }
  | { type: 'action/used'; from: string; ability: string; target?: string; used: boolean }
  | { type: 'unit/item'; id: string; item: string; charges: number }
  // ── Spielerfiguren (Meilenstein 2b) ──
  | { type: 'character/submitted'; character: string; owner: string | null; ownerName: string; creation: Creation }
  | { type: 'character/returned'; character: string; comment: string }
  | {
      type: 'character/released'
      character: string
      creation: Creation
      start: Pick<CharacterState, 'level' | 'exp' | 'stats' | 'classId' | 'rankExp' | 'classExp' | 'inventory' | 'storyUnlocked'>
    }
  | { type: 'character/deleted'; character: string }
  | {
      type: 'character/progress'
      character: string
      exp: number
      rankExp: Partial<Record<WeaponType | MovementRankType, number>>
      classExp: number
      reason: string
    }
  | { type: 'character/leveled_up'; character: string; level: number; gains: Stats; attempts: number }
  | { type: 'character/class'; character: string; classId: string; stats: Stats }
  | { type: 'character/story_unlocked'; character: string; classId: string }
  | { type: 'character/inventory'; character: string; inventory: string[]; konvoi: string[] }
  /** Neu gelernt (E-112); legt das Neue in freie Slots, wenn die Figur schon eine Wahl getroffen hat. */
  | { type: 'character/learned'; character: string; abilities: string[]; arts: string[]; reason: string; artSlots?: number }
  /** Slots neu belegt (E-111). */
  | { type: 'character/equipped'; character: string; abilities: string[]; arts: string[] }
  /** Die SL verleiht oder entzieht eine Fähigkeit bzw. Kampfkunst (E-111). */
  | { type: 'character/granted'; character: string; kind: 'ability' | 'art'; id: string; revoke: boolean }

/** Ereignis mit Laufnummer und Zeitpunkt, wie es gespeichert und verschickt wird. */
export interface StoredEvent {
  seq: number
  time: string
  from: string
  event: GameEvent
}

/** Unterstützende Befehle (E-110). */
export type Support = 'shove' | 'reposition' | 'swap_places' | 'pull_back'
