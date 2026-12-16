/**
 * Game state of a running encounter – phase 4, milestone 1.
 * Plain data (JSON-serializable); only changed through events (events.ts).
 */
import type { DownedState } from '@faden/rules'
import type { Chapter } from './chapters.ts'
import type { ChronicleDraft, ChronicleEntry } from './chronicle.ts'
import type { Content } from '@faden/content'
import { outByCounter } from './counters.ts'
import type { CharacterState, SlotChoice } from './characters/rules.ts'
import { hasStatus, type StatusEntry } from './statuses.ts'
import type { Cloud } from './combat/areas.ts'

export type Side = 'player' | 'enemy'

export type Source = { kind: 'character'; id: string } | { kind: 'enemy'; template: string; level: number }

export interface UnitState {
  id: string
  name: string
  /** Abbreviation for the marker on the map (as in Kampfkarten.md). */
  abbreviation: string
  source: Source
  side: Side
  /** On the map? (false: reinforcement not yet here, fallen or retreated) */
  active: boolean
  x: number
  y: number
  hp: number
  maxHp: number
  /** Equipped weapon (ID). */
  weapon: string
  /** Durability per weapon (only for combat arts, E-13). */
  durability: Record<string, number>
  /** Counter values (counter ID → level, e.g. Faden's torpor); missing = 0. */
  counters?: Record<string, number>
  downed: DownedState | null
  /** Has already stood up once after being healed on the ground (once per fight, 01 §5.1). */
  stoodUpUsed: boolean
  hasMoved: boolean
  hasActed: boolean
  /** Movement used this turn. */
  moved: number
  /** Keys of the last actions ("waffe:…", "kunst:…", "keine") – for "predictable" (04 §3). */
  actions: string[]
  /** Player who controls the unit (null = GM). */
  playerId: string | null
  /** What last happened to the unit, for display (fallen, retreated …). */
  status: 'ready' | 'fallen' | 'retreated' | 'awaiting_deployment'
  /** Behavior from the encounter (enemies, E-79). Missing: attack. */
  behavior?: 'attack' | 'hold' | 'guard_area' | 'ignore'
  /** Start tile (for "bereich_bewachen"). */
  start?: [number, number]
  /** Reinforcement: from which round, possibly with a condition (E-80). */
  use?: { round: number; condition?: string }
  /** Inventory during the encounter (weapons and items; swapping changes it). Missing: from the data. */
  inventory?: string[]
  /** Remaining charges of the items in the inventory. */
  charges?: Record<string, number>
  /** Is this unit currently carrying someone (rescue, 01 §3.2)? */
  carries?: string | null
  /** Is this unit being carried? (It is then not on the map.) */
  carriedBy?: string | null
  /** Time-limited statuses (E-98/E-99). */
  statuses?: StatusEntry[]
  /** Remaining movement after the action (Canto, E-99). */
  rest?: number
  /** Tile before moving, as long as the move may still be undone (E-109). */
  before?: [number, number] | null
  /** Actions per phase (bosses, E-99) and how many of them are left after the first. */
  turnsPerPhase?: number
  turnsLeft?: number
  /** Active abilities used in this encounter (E-97): count and round of the last use. */
  uses?: Record<string, { count: number; round: number }>
  /** Enemies defeated in this encounter ("Beschleunigen", E-123). */
  victories?: number
  /** Auras with a chance ("Regieanweisung", E-123): triggered at the last roll at the start of the own phase. */
  auraActive?: boolean
  /** Barrier (E-124): circles left, points of the outer one, points per circle, sealed. */
  barrier?: { circles: number; points: number; max: number; sealed: boolean }
  /** Stands everywhere at once (E-124). */
  everywhere?: boolean
  /** Number in the encounter's enemy list (for their combat dialogues, E-133). The texts themselves are not in the state. */
  enemyNo?: number
}

export interface GameState {
  /** Counter of applied events. */
  seq: number
  encounter: string | null
  map: string | null
  round: number
  phase: Side
  units: Record<string, UnitState>
  /** Heir (character ID) → player ID. Also applies between encounters. */
  assignment: Record<string, string | null>
  rules: {
    /** One-shot: no retreat; whoever runs out of time on the ground is out (04 §11). */
    noRetreat: boolean
  }
  /** Player characters (drafts and released ones, E-69/E-70). */
  characters: Record<string, CharacterState>
  /** Heirs (E-115): occupied slots, granted and withdrawn. Missing: as in the data. */
  heirSlots?: Record<string, SlotChoice>
  /** The group's shared stock. */
  konvoi: string[]
  /** XP per player character in the running encounter (for characters not deployed, 02 §7). */
  encounterExp: Record<string, number>
  /** Opened doors, chests, flipped levers of this encounter ("x,y"). */
  opened: string[]
  /** Crystal clouds of this encounter (E-98). Missing: none. */
  clouds?: Cloud[]
  /** Scene currently shown (E-102): an = player IDs, null = everyone. */
  scene?: { id: string; on: string[] | null } | null
  /** The conversation on stage, if any: who is in it, whether players may write, and what was said (the last 200 lines). */
  conversation?: Conversation | null
  /** The GM's chapters and run sheet (never sent to players). */
  chapters?: Chapter[]
  /** The chronicle (entries in the order they were written). */
  chronicle?: ChronicleEntry[]
  /** Suggested entries waiting for the GM (never sent to players). */
  chronicleDrafts?: ChronicleDraft[]
  /** The party is in camp: the camp screen is open for everyone. */
  camp?: boolean
  /** Loot waiting to be claimed (item and weapon IDs). */
  loot?: string[]
  /** The open shop, if any. */
  shop?: Shop | null
  /** Bond points per pair of characters (key `a|b`, sorted). */
  bonds?: Record<string, number>
  /** Support talks (scene IDs) that have been played. */
  bondTalks?: string[]
  /** Open checks requested by the GM (E-103). */
  checkRequests?: CheckRequest[]
  /** Group checks in progress, by group ID. */
  checkGroups?: Record<string, CheckGroup>
  /** Setup before the fight (E-104): tiles of the start zone; missing = the fight is running. */
  deployment?: string[] | null
  /** Target announcement at fight start (E-125): victory and defeat for everyone until someone closes it. */
  targetAnnouncement?: boolean
  /**
   * Outcome of the encounter (E-138): victory or defeat is decided. The map is locked, everyone sees the
   * overlay until the GM closes the encounter. auto = detected automatically (victory condition or no hero left).
   */
  outcome?: Outcome | null
  /** The GM has undone a detected outcome (E-138): no longer detected automatically in this encounter. */
  outcomeOff?: boolean
  /** Announced gambits (E-124): visible to everyone until the GM executes or discards them. */
  announcements?: Announcement[]
  /** Image crops for the crit overlay (E-107), per image key; `gespraech_<basis>` = face in the combat dialogue (E-137). */
  crops?: Record<string, Crop>
  /**
   * Exploration (E-132): the group is on an exploration map. Persists during a fight on the same
   * map; after the fight it continues there. Missing: no exploration.
   */
  exploration?: Exploration | null
  /** Combat dialogues of this encounter that have already run ("enemy ID|character ID", E-133). */
  dialoguesHeld?: string[]
}

/** Exploration (E-132): map, revealed areas (zones of kind "bereich"), movement locked? */
export interface Exploration {
  map: string
  revealed: string[]
  locked: boolean
}

/** Spontaneous fight on an exploration map without a prepared encounter (E-132). */
export const SPONTANEOUS = 'spontan'

/** Outcome of an encounter (E-138). grund: the fulfilled condition or similar, for the overlay. */
export interface Outcome {
  kind: 'victory' | 'defeat'
  reason?: string
  auto?: boolean
}

/** Exploration without a running fight (E-132): characters move freely, without turns. */
export const exploredFree = (s: GameState): boolean => !!s.exploration && !s.encounter

/** An announced gambit (E-124): who, which ability, which option (direction or tile) and the tiles. */
export interface Announcement {
  id: string
  from: string
  ability: string
  option: string
  tiles: string[]
  round: number
}

/** Crop of an image (E-107): position and size as a fraction of width and height (0–1), shape. */
export interface Crop {
  x: number
  y: number
  w: number
  h: number
  form: 'circle' | 'square'
}

export interface ConversationLine {
  /** Character who speaks; null = the narrator (the GM). */
  who: string | null
  text: string
  seq: number
}

/** Where a scripted conversation stands: the next step, and what it waits for (a player's answer or a roll). */
export interface ConversationScript {
  scene: string
  /** Next step to run (null = the script is finished); while something is pending, the step that is waiting. */
  cursor: string | null
  pending: { type: 'choice'; step: string; who: string; options: string[] } | { type: 'check'; request: string } | null
}

export interface Conversation {
  id: string
  title: string
  /** Scene whose image is the backdrop. */
  backdrop: string | null
  /** Characters on stage (NPCs and player characters), in the order they stand. */
  participants: string[]
  playersMaySpeak: boolean
  lines: ConversationLine[]
  script?: ConversationScript | null
}

export const CONVERSATION_MAX_PARTICIPANTS = 6
export const CONVERSATION_MAX_LINES = 200

/** A requested check (E-103): the character's player rolls it themselves. */
export interface ShopLine {
  item: string
  /** Left in stock; null = unlimited. */
  count: number | null
}

export interface Shop {
  name: string
  stock: ShopLine[]
}

/** A requested check (E-103): the character's player rolls it themselves. */
export interface CheckRequest {
  id: string
  character: string
  /** Player who is to roll (null = GM). */
  player: string | null
  value: string
  difficulty: 'easy' | 'normal' | 'hard' | 'very_hard' | 'heroic'
  skill?: string
  bonus?: number
  note?: string
  /** Other characters who help (+10 each, at most +20). */
  helpers?: string[]
  /** Part of a group check. */
  group?: string
}

/** A group check: how many were asked and how they did so far. */
export interface CheckGroup {
  size: number
  results: boolean[]
}

export const CHECK_MAX_HELPERS = 2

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

/** A unit is on the map and can act (not on the ground, not incapacitated, not out by a counter). */
export const canAct = (c: Pick<Content, 'counters'>, e: UnitState): boolean =>
  e.active && e.downed === null && !outByCounter(c, e) && !hasStatus(e, 'incapacitated')

/** Predictable: the last two actions used the same weapon or art (04 §3). */
export function isPredictable(e: UnitState): boolean {
  const n = e.actions.length
  if (n < 2) return false
  const a = e.actions[n - 1]!
  return a !== 'keine' && a === e.actions[n - 2]
}

/** Tiles occupied by units (also on the ground: the body blocks the tile). */
export function occupancy(gameState: GameState, except?: string) {
  const player = new Set<string>()
  const enemy = new Set<string>()
  for (const e of Object.values(gameState.units)) {
    if (!e.active || e.id === except) continue
    ;(e.side === 'player' ? player : enemy).add(`${e.x},${e.y}`)
  }
  return { player, enemies: enemy }
}
