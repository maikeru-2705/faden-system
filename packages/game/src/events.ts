/**
 * Events and reducer. Events are facts including all dice results;
 * the reducer is pure and deterministic so that server and browser have the same state.
 */
import type { DownedState, MovementRankType, Stats, Strike, WeaponType } from '@faden/rules'
import type { Chapter } from './chapters.ts'
import type { ChronicleDraft, ChronicleEntry, ChroniclePatch } from './chronicle.ts'
import type { Creation, CharacterState } from './characters/rules.ts'
import type { Announcement, ConversationScript, ShopLine, Crop, UnitState, CheckRequest, Side } from './state.ts'
import { type Outcome } from './state.ts'
import { type StatusEntry } from './statuses.ts'
import type { Cloud } from './combat/areas.ts'
import type { PluginChange } from './plugins.ts'

export interface CombatSequence {
  id: string
  hp: number
  /** Dropped to 0 HP: player side → on the ground, enemy → fallen. */
  downed: DownedState | null
  fallen: boolean
  /** Counters after a hit (E-95). */
  counters?: Record<string, number>
  /** @deprecated stored events from before counters: torpor after the hit. */
  torpor?: number
  /** New statuses from a hit (E-95). */
  statuses?: StatusEntry[]
  /** Knocked back to this tile. */
  x?: number
  y?: number
}

export interface OpposedSide {
  who: string
  value: string
  chance: number
  roll: number
  success: boolean
}

export type GameEvent =
  | {
      type: 'encounter/started'
      encounter: string
      map: string
      units: UnitState[]
      noRetreat: boolean
      deployment?: string[]
      /** Ambush (E-132): the fight begins with the enemy phase (round 0, then round 1 with the player phase). */
      starts?: 'enemy'
      /** Begun on the exploration map (E-132): these areas are revealed in the process. */
      reveal?: string[]
    }
  /** Combat dialogue before a hero's first fight with an enemy (E-133). */
  | { type: 'dialogue/shown'; enemies: string; hero: string; key: string; rows: Array<{ speaker: 'enemy' | 'hero'; text: string }> }
  /** Exploration (E-132): begin, move freely, reveal areas, lock movement, place markers, end. */
  | { type: 'exploration/started'; map: string; units: UnitState[] }
  | { type: 'unit/dragged'; id: string; x: number; y: number }
  | { type: 'area/revealed'; area: string; revealed: boolean }
  | { type: 'exploration/locked'; locked: boolean }
  | { type: 'marker/placed'; unit: UnitState }
  | { type: 'marker/removed'; id: string }
  | { type: 'exploration/ended' }
  /** Setup (E-104): a unit onto a start tile, possibly swapping with another; fight start. */
  | { type: 'unit/deployed'; id: string; x: number; y: number; swap?: { id: string; x: number; y: number } }
  | { type: 'combat/started' }
  /** Target announcement closed (E-125): afterwards the encounter's music starts. */
  | { type: 'target/announcement_cleared' }
  /** Image crop for the crit overlay (E-107); null = remove. */
  | { type: 'image/crop'; key: string; crop: Crop | null }
  /** Requested check (E-103) and its cancellation. */
  | { type: 'check/requested'; request: CheckRequest; groupSize?: number }
  | { type: 'check/cancelled'; id: string }
  /** Outcome determined or undone (E-138): ausgang null = keep fighting. */
  | { type: 'encounter/outcome'; outcome: Outcome | null }
  /** ausgang: how it ended (E-138); missing = aborted by the GM. */
  | {
      type: 'encounter/ended'
      outcome?: Outcome['kind']
      /** Enemies that are out by a counter and leave with the fight (missing in old events: worked out from torpor). */
      out?: string[]
    }
  /** Camp (E-33, E-100): all player characters fully restored, wounds and counters gone. hp: full HP of the units on the exploration map (E-132). */
  | { type: 'camp/made'; hp?: Record<string, number> }
  | { type: 'camp/broken' }
  | { type: 'chapters/changed'; chapters: Chapter[] }
  | { type: 'chronicle/added'; entry: ChronicleEntry }
  | { type: 'chronicle/edited'; id: string; patch: ChroniclePatch }
  | { type: 'chronicle/removed'; id: string }
  | { type: 'chronicle/drafted'; draft: ChronicleDraft }
  | { type: 'chronicle/draft_gone'; id: string }
  /** Gold of a character goes up or down. */
  | { type: 'gold/changed'; character: string; delta: number; reason: string }
  | { type: 'loot/added'; items: string[] }
  | { type: 'loot/taken'; index: number }
  | { type: 'shop/opened'; name: string; stock: ShopLine[] }
  | { type: 'shop/stock'; stock: ShopLine[] }
  | { type: 'shop/closed' }
  /** A pair of characters grows closer (or, with a negative GM award, further apart); `rank` when a new rank is reached. */
  | { type: 'bond/grown'; pair: [string, string]; points: number; reason: string; rank?: 'C' | 'B' | 'A' }
  /** A support talk is being played. */
  | { type: 'bond/talk'; scene: string }
  /** A conversation on stage: opened, someone speaks, the settings change, closed. */
  | {
      type: 'conversation/started'
      id: string
      title: string
      backdrop: string | null
      participants: string[]
      playersMaySpeak: boolean
      script?: ConversationScript
    }
  | { type: 'conversation/script'; script: ConversationScript | null }
  | { type: 'conversation/line'; who: string | null; text: string; by: string | null }
  | { type: 'conversation/settings'; playersMaySpeak: boolean }
  | { type: 'conversation/ended' }
  /** Show and end scene/handout (E-102). */
  | { type: 'scene/shown'; scene: string; on: string[] | null }
  | { type: 'scene/ended' }
  | { type: 'assignment/set'; character: string; player: string | null; playerName?: string }
  /** endgueltig: the move triggered something (cloud …) and cannot be undone. */
  | { type: 'unit/moved'; id: string; x: number; y: number; cost: number; final?: boolean }
  /** Move undone (E-109): back to the old tile, the unit may move again. */
  | { type: 'unit/withdrawn'; id: string; x: number; y: number }
  /** Supporting commands (E-110): shove, rearrange, swap places, pull back. */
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
      /** Durability consumed by the combat art. */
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
      /** Uses of the healing spell (E-121). */
      consumption?: number
      /** Triggered healing abilities (E-123), e.g. "Gnadenlicht (12 gegen 38 %)". */
      triggered?: string[]
    }
  | {
      type: 'roused'
      from: string
      target: string
      counters?: Record<string, number>
      /** @deprecated before counters */
      torporAfter?: number
    }
  | { type: 'waited'; id: string }
  | {
      type: 'phase/changed'
      phase: Side
      round: number
      /** Countdown results at the start of the new phase (01 §5.1). */
      downed: Array<{
        id: string
        downedState: DownedState | null
        counters?: Record<string, number>
        /** @deprecated before counters */
        torpor?: number
        active: boolean
        status: UnitState['status']
      }>
    }
  | {
      type: 'gm/unit'
      id: string
      patch: Partial<Pick<UnitState, 'x' | 'y' | 'hp' | 'counters' | 'active' | 'hasActed' | 'hasMoved' | 'downed' | 'status' | 'weapon' | 'statuses'>> & {
        /** @deprecated before counters */
        torpor?: number
      }
    }
  /** Remaining movement after the action (Canto, E-99). */
  | { type: 'unit/rest'; id: string; rest: number }
  /** Statuses and counters of a unit change (abilities, phase effects). */
  | {
      type: 'unit/status'
      id: string
      statuses: StatusEntry[]
      counters?: Record<string, number>
      /** @deprecated before counters */
      torpor?: number
      reason?: string
    }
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
      group?: string
      helpers?: number
    }
  /** Everyone of a group check has rolled: it succeeds if at least half did. */
  | { type: 'check/group'; group: string; successes: number; size: number; success: boolean; note?: string }
  /** A helper joins or leaves a requested check. */
  | { type: 'check/helper'; request: string; helper: string; add: boolean }
  /** Opposed check: both sides roll, `winner` is 'a' (the one who asked) or 'b' (the defender). */
  | { type: 'check/opposed'; from: string; a: OpposedSide; b: OpposedSide; winner: 'a' | 'b'; note?: string }
  /** Free dice roll for the table. */
  | { type: 'dice/rolled'; from: string; sides: number; results: number[]; total: number }
  /** Chat: nurSl = GM only; an = whisper to players (E-103); vonId = sender (null = GM). */
  | { type: 'chat'; from: string; text: string; gmOnly?: boolean; on?: string[]; toNames?: string[]; fromId?: string | null }
  /** Barrier (E-124): hit or a broken circle (`grund`, e.g. a spoken sentence); `geoeffnet`: the seal falls. */
  | { type: 'barrier/hit'; id: string; damage: number; circles: number; points: number; broken: number; sealed: boolean; reason?: string }
  | { type: 'barrier/opened'; id: string }
  /** Announced gambits (E-124). */
  | { type: 'gambit/announced'; announcement: Announcement }
  | { type: 'gambit/announcement_cleared'; id: string }
  /** Auras with a chance at the start of the own phase (E-123): per unit roll and result. */
  | { type: 'aura/rolled'; rolls: Array<{ id: string; ability: string; roll: number; chance: number; active: boolean }> }
  | {
      type: 'phase/effects'
      changes: Array<{
        id: string
        hp: number
        counters?: Record<string, number>
        /** @deprecated before counters */
        torpor?: number
        reason: string
        downed?: DownedState
        fallen?: boolean
      }>
    }
  /**
   * What a plugin's rule script did: concrete changes, so replay never runs the script. `hook` is the moment
   * (or `action:<id>`), `from` the unit that used a plugin action, `error` why the script gave nothing.
   */
  | {
      type: 'plugin/effects'
      plugin: string
      hook: string
      from?: string
      changes: PluginChange[]
      messages: string[]
      error?: string
    }
  /** Active ability with effect (E-98): all changes and possibly the roll. */
  | {
      type: 'action/effect'
      from: string
      ability: string
      target?: string
      changes: Array<{
        id: string
        hp?: number
        counters?: Record<string, number>
        /** @deprecated before counters */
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
      /** Gambit (E-96): tiles hit and per target roll, hit, damage, status. */
      tiles?: string[]
      hits?: Array<{ id: string; roll: number; chance: number; hit: boolean; damage: number; status?: string }>
      /** New lingering cloud (stored ones from before may lack counter, hit and name). */
      cloud?: Omit<Cloud, 'counter' | 'hit' | 'name'> & Partial<Pick<Cloud, 'counter' | 'hit' | 'name'>>
    }
  /** Summoned unit ("Ruf der Leere", E-98). */
  | { type: 'unit/appeared'; unit: UnitState; source: string }
  | { type: 'reinforcement/arrived'; units: Array<{ id: string; x: number; y: number }> }
  // ── Actions (2c-3a) ──
  | {
      type: 'item/used'
      from: string
      target: string
      item: string
      rest: number
      hpAfter: number
      counters?: Record<string, number>
      /** @deprecated before counters */
      torporAfter?: number
      standsUp: boolean
    }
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
  // ── Player characters (milestone 2b) ──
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
  /** cost: EXP the level took (the campaign's curve); missing in old events, which cost 100. */
  | { type: 'character/leveled_up'; character: string; level: number; gains: Stats; attempts: number; cost?: number }
  | { type: 'character/class'; character: string; classId: string; stats: Stats }
  | { type: 'character/story_unlocked'; character: string; classId: string }
  | { type: 'character/inventory'; character: string; inventory: string[]; konvoi: string[] }
  /** Newly learned (E-112); puts the new thing into free slots if the character has already made a choice. */
  | { type: 'character/learned'; character: string; abilities: string[]; arts: string[]; reason: string; artSlots?: number }
  /** Slots reassigned (E-111). */
  | { type: 'character/equipped'; character: string; abilities: string[]; arts: string[] }
  /** The GM grants or withdraws an ability or combat art (E-111). */
  | { type: 'character/granted'; character: string; kind: 'ability' | 'art'; id: string; revoke: boolean }

/** Event with sequence number and timestamp, as stored and sent. */
export interface StoredEvent {
  seq: number
  time: string
  from: string
  event: GameEvent
}

/** Supporting commands (E-110). */
export type Support = 'shove' | 'reposition' | 'swap_places' | 'pull_back'
