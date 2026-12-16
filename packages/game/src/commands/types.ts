/**
 * Every command a client can send; the server checks each with commands/schema.ts.
 */
import { type Difficulty } from '@faden/rules'
import type { Chapter } from '../chapters.ts'
import type { ChronicleKind, ChroniclePatch, QuestState } from '../chronicle.ts'
import { type GameEvent } from '../events.ts'
import { type Crop } from '../state.ts'
import { type CharacterCommand } from '../characters/commands.ts'
import { type ActionCommand } from '../combat/actions.ts'
import { type ExplorationCommand } from '../exploration.ts'

export type Command =
  /** An action a plugin's rule script offers (runs on the server only). */
  | { type: 'plugin_action'; id: string; plugin: string; action: string; target?: string; x?: number; y?: number }
  /** begins: 'gegner' = ambush (E-132), the enemy phase comes first. */
  | { type: 'start_encounter'; encounter: string; startZone?: string; participants?: string[]; deployment?: boolean; starts?: 'player' | 'enemy' }
  | { type: 'deploy'; id: string; x: number; y: number }
  | { type: 'begin_combat' }
  /** Close the target announcement (E-125): GM or a player; starts the encounter's music. */
  | { type: 'close_target_announcement' }
  /** Barrier (E-124): release a seal (the turning point) or break a circle (a spoken sentence). */
  | { type: 'open_barrier'; id: string }
  | { type: 'break_circle'; id: string; reason?: string }
  /** Announce a gambit, execute an announced one, or discard it (E-124). */
  | { type: 'announce'; id: string; ability: string; option: string }
  | { type: 'execute_announced'; announcement: string }
  | { type: 'discard_announcement'; announcement: string }
  | { type: 'image_crop'; key: string; crop: Crop | null }
  | { type: 'request_check'; character: string; value: string; difficulty: Difficulty; skill?: string; bonus?: number; note?: string }
  | { type: 'cancel_check'; id: string }
  | { type: 'request_group_check'; characters: string[]; value: string; difficulty: Difficulty; skill?: string; bonus?: number; note?: string }
  | { type: 'help_check'; request: string; helper: string; remove?: boolean }
  | { type: 'opposed_check'; character: string; value: string; against: string; againstValue: string; note?: string }
  | { type: 'roll_dice'; sides: number; count: number }
  /** Close or abort: if an outcome is decided, this closes the encounter with it; otherwise abort without victory/defeat (E-138). */
  | { type: 'end_encounter' }
  /** GM: declare victory or defeat; null = undo and keep fighting (E-138). */
  | { type: 'encounter_outcome'; kind: 'victory' | 'defeat' | null; reason?: string }
  | { type: 'make_camp' }
  | { type: 'break_camp' }
  | { type: 'open_conversation'; title: string; backdrop?: string; participants: string[]; script?: boolean }
  | { type: 'chapters_set'; chapters: Chapter[] }
  | { type: 'chapter_finish'; id: string }
  | { type: 'chronicle_add'; kind: ChronicleKind; title: string; text: string; when: string; hidden?: boolean; quest?: QuestState }
  | { type: 'chronicle_edit'; id: string; patch: ChroniclePatch }
  | { type: 'chronicle_remove'; id: string }
  | { type: 'chronicle_publish'; draft: string; title?: string; text?: string; when?: string; hidden?: boolean }
  | { type: 'chronicle_discard'; draft: string }
  | { type: 'grant_gold'; character: string | null; amount: number }
  | { type: 'add_loot'; items: string[] }
  | { type: 'claim_loot'; index: number; character: string }
  | { type: 'open_shop'; name: string; stock: Array<{ item: string; count?: number | null }> }
  | { type: 'close_shop' }
  | { type: 'buy'; character: string; item: string }
  | { type: 'sell'; character: string; index: number }
  | { type: 'award_bond'; pair: [string, string]; points: number }
  | { type: 'script_next' }
  | { type: 'script_choose'; option: number }
  | { type: 'script_leave' }
  | { type: 'say'; character: string | null; text: string }
  | { type: 'conversation_settings'; playersMaySpeak: boolean }
  | { type: 'close_conversation' }
  | { type: 'show_scene'; scene: string; on?: string[] }
  | { type: 'end_scene' }
  | { type: 'assign'; character: string; player: string | null; playerName?: string }
  | { type: 'move'; id: string; x: number; y: number }
  /** Undo a move as long as no action has been taken yet (E-109). */
  | { type: 'undo_turn'; id: string }
  | { type: 'switch_weapon'; id: string; weapon: string }
  | { type: 'attack'; id: string; target: string; weapon?: string; art?: string }
  | { type: 'heal'; id: string; target: string; staff: string }
  | { type: 'rouse'; id: string; target: string }
  | { type: 'wait'; id: string }
  | { type: 'end_phase' }
  | { type: 'gm_unit'; id: string; patch: Extract<GameEvent, { type: 'gm/unit' }>['patch'] }
  | {
      type: 'check'
      /** Display name of the figure (the server uses the character's name for players) */
      who: string
      /** The figure rolling a free check; required for players */
      character?: string
      value: string
      number: number
      difficulty: Difficulty
      skill?: number
      helper?: number
      bonus?: number
      note?: string
      request?: string
    }
  | { type: 'chat'; text: string; gmOnly?: boolean; on?: string[]; toNames?: string[] }
  | { type: 'enemy_turn'; id?: string }
  | CharacterCommand
  | ActionCommand
  | ExplorationCommand
