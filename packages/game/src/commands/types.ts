/**
 * Every command a client can send; the server checks each with commands/schema.ts.
 */
import { type Difficulty } from '@faden/rules'
import { type GameEvent } from '../events.ts'
import { type Crop } from '../state.ts'
import { type CharacterCommand } from '../characters/commands.ts'
import { type ActionCommand } from '../combat/actions.ts'
import { type ExplorationCommand } from '../exploration.ts'

export type Command =
  /** beginnt: 'gegner' = Hinterhalt (E-132), die Gegnerphase kommt zuerst. */
  | { type: 'start_encounter'; encounter: string; startZone?: string; participants?: string[]; deployment?: boolean; starts?: 'player' | 'enemy' }
  | { type: 'deploy'; id: string; x: number; y: number }
  | { type: 'begin_combat' }
  /** Zielansage schließen (E-125): SL oder ein Spieler; startet die Musik der Begegnung. */
  | { type: 'close_target_announcement' }
  /** Barriere (E-124): Siegel lösen (die Wende) bzw. einen Kreis brechen (ein gesprochener Satz). */
  | { type: 'open_barrier'; id: string }
  | { type: 'break_circle'; id: string; reason?: string }
  /** Gambit ankündigen, angekündigtes ausführen oder verwerfen (E-124). */
  | { type: 'announce'; id: string; ability: string; option: string }
  | { type: 'execute_announced'; announcement: string }
  | { type: 'discard_announcement'; announcement: string }
  | { type: 'image_crop'; key: string; crop: Crop | null }
  | { type: 'request_check'; character: string; value: string; difficulty: Difficulty; skill?: string; bonus?: number; note?: string }
  | { type: 'cancel_check'; id: string }
  /** Abschließen bzw. abbrechen: steht ein Ausgang fest, schließt das die Begegnung damit ab; sonst Abbruch ohne Sieg/Niederlage (E-138). */
  | { type: 'end_encounter' }
  /** SL: Sieg oder Niederlage ausrufen; null = zurücknehmen und weiterkämpfen (E-138). */
  | { type: 'encounter_outcome'; kind: 'victory' | 'defeat' | null; reason?: string }
  | { type: 'make_camp' }
  | { type: 'show_scene'; scene: string; on?: string[] }
  | { type: 'end_scene' }
  | { type: 'assign'; character: string; player: string | null; playerName?: string }
  | { type: 'move'; id: string; x: number; y: number }
  /** Zug zurücknehmen, solange noch nicht gehandelt wurde (E-109). */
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
      who: string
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
