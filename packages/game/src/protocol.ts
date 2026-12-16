/**
 * The messages on the game WebSocket (/api/c/<id>/ws). The server sends `ServerMessage`s, the browser `ClientMessage`s;
 * both sides use these types, so a new message or field cannot be written on one side and forgotten on the other.
 * `request` ties an answer (ok, error, events) to the command that asked for it.
 */
import type { CritAnimationsResponse } from '@faden/shared'
import type { StoredEvent } from './events.ts'
import type { Command } from './commands/types.ts'
import type { GameState } from './state.ts'
import type { MusicAction, MusicState, MusicTrack } from './music.ts'

/** Who is looking: GM or player of this campaign (id = the player's ID inside the campaign, null for the GM). */
export interface Me {
  role: 'gm' | 'player'
  id: string | null
  name: string
  accountId?: string
}

export interface SeatPresence {
  id: string
  name: string
  revoked: boolean
  /** Only the GM is told which account holds the seat (null = link not taken yet). */
  account?: string | null
}

export interface MusicPayload {
  status: MusicState
  title: MusicTrack[]
  /** Server time, for the clock offset until the first ping is measured. */
  now: number
}

/** Maps and encounters, scenes, plugins, names… as this viewer may see them; the browser reads it with its own content types. */
export type ContentPayload = Record<string, unknown>

export type ServerMessage =
  | {
      type: 'welcome'
      me: Me
      state: GameState
      events: StoredEvent[]
      content: ContentPayload
      music: MusicPayload | null
      images: Record<string, number>
      critAnimations: CritAnimationsResponse
    }
  | { type: 'state'; state: GameState; events: StoredEvent[] }
  | { type: 'events'; list: StoredEvent[]; request?: string }
  | { type: 'content'; content: ContentPayload }
  | { type: 'images'; images: Record<string, number> }
  | ({ type: 'critAnimations' } & CritAnimationsResponse)
  | { type: 'music'; music: MusicPayload | null }
  | { type: 'sounds' }
  | { type: 'pong'; t?: number; now: number }
  | { type: 'ok'; request?: string }
  | { type: 'error'; text: string; request?: string }
  | { type: 'presence'; online: Array<{ id: string; name: string }>; player: SeatPresence[] }

export type ClientMessage =
  | { type: 'ping'; t: number }
  | { type: 'command'; command: Command; request?: string }
  | { type: 'music'; action: MusicAction; request?: string }
  | { type: 'undo'; request?: string }
