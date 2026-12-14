/**
 * The running game: the event log (the recent part) and the state built from it.
 *
 * A command is executed against the current state, all its events are applied in memory first, and only if
 * every one applies cleanly are they stored, in one transaction with a shared command id. Undo removes the
 * whole last command and replays the log. Replaying is cheap (about 5 ms per 1000 events), so there are no
 * snapshots that could go stale when the reducer changes.
 */
import { randomInt, randomUUID } from 'node:crypto'
import type { FastifyBaseLogger } from 'fastify'
import type { Content } from '@faden/content'
import { apply, emptyState, executeCommand, replayTolerant, type Actor, type Command, type GameState, type RuleHooks, type StoredEvent } from '@faden/game'
import { seededRng } from '@faden/shared'
import type { Database } from '../db/index.ts'
import { LOG_LENGTH } from '../projection.ts'

/** Above this many events in memory the log is cut back to the part clients get. */
const MAX_EVENTS_IN_MEMORY = 5000

export type RunResult = { ok: false; error: string } | { ok: true; added: StoredEvent[]; before: GameState }

export class GameSession {
  events: StoredEvent[] = []
  state: GameState = emptyState()

  constructor(
    private db: Database,
    private log: FastifyBaseLogger,
  ) {
    this.replay()
  }

  /** Rebuilds the state from the stored log. A broken entry is logged and skipped, so the game still starts. */
  replay(): void {
    this.events = this.db.allEvents(({ seq, error }) => this.log.error({ seq, err: error }, 'stored event is not valid JSON; skipped'))
    this.state = replayTolerant(
      this.events.map((e) => e.event),
      (i, error) => this.log.error({ seq: this.events[i]?.seq, err: error }, 'stored event could not be applied; skipped'),
    )
  }

  /** Executes a command; on success its events are stored and applied. `author` is written to the log. */
  run(content: Content, actor: Actor, command: Command, author: string, hooks?: RuleHooks): RunResult {
    let result
    try {
      result = executeCommand(content, this.state, actor, command, seededRng(randomInt(2 ** 32)), hooks)
    } catch (err) {
      this.log.warn(err)
      return { ok: false, error: 'Dieser Befehl ist ungültig.' }
    }
    if (!result) return { ok: false, error: 'Unbekannter Befehl.' }
    if (!result.ok) return { ok: false, error: result.error }
    // Apply in memory first: only a command whose events all apply cleanly is stored, in one transaction
    let next = this.state
    try {
      for (const ev of result.events) next = apply(next, ev)
    } catch (err) {
      this.log.error({ err, command }, 'command produced events that cannot be applied; nothing stored')
      return { ok: false, error: 'Dieser Befehl ließ sich nicht anwenden; es wurde nichts gespeichert.' }
    }
    const added = this.db.appendEvents(author, result.events, randomUUID())
    const before = this.state
    this.state = next
    this.events.push(...added)
    if (this.events.length > MAX_EVENTS_IN_MEMORY) this.events = this.events.slice(-LOG_LENGTH)
    return { ok: true, added, before }
  }

  /** Takes back the whole last command. False if there is nothing to take back. */
  undo(): boolean {
    if (this.db.undoLastCommand() === 0) return false
    this.replay()
    return true
  }
}
