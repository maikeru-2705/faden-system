/** What a command returns: the events it produced (with all dice rolls) or why it was refused. */
import type { GameEvent } from './events.ts'

/** Who issues a command: the GM or a player. */
export type Actor = { role: 'gm'; name: string } | { role: 'player'; id: string; name: string }

export type Result = { ok: true; events: GameEvent[] } | { ok: false; error: string }

export const ok = (...events: GameEvent[]): Result => ({ ok: true, events: events })
/** A refused command; the text is shown to the person who issued it. */
export const fail = (reason: string): Result => ({ ok: false, error: reason })
