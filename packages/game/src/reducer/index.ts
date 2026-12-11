/**
 * The reducer: pure and deterministic, so server and browser compute the same state from the same events.
 */
import type { GameEvent } from '../events.ts'
import { type GameState, exploredFree, type UnitState, emptyState } from '../state.ts'
import { isSessionEvent, applySessionEvent } from './session.ts'
import { isExplorationEvent, applyExplorationEvent } from './exploration.ts'
import { isCharacterEvent, applyCharacterEvent } from './characters.ts'
import { isCombatEvent, applyCombatEvent } from './combat.ts'

export function apply(gameState: GameState, ev: GameEvent): GameState {
  const out = moreTurns(gameState, applyRaw(gameState, ev))
  return exploredFree(out) ? withoutTurns(out) : out
}

/** Exploration (E-132): no turns – whoever has done something (opened a door, moved) may continue right away. */
function withoutTurns(s: GameState): GameState {
  let changed = false
  const units: Record<string, UnitState> = {}
  for (const [id, e] of Object.entries(s.units)) {
    if (e.hasMoved || e.hasActed || e.moved || e.before) {
      changed = true
      units[id] = { ...e, hasMoved: false, hasActed: false, moved: 0, before: null }
    } else units[id] = e
  }
  return changed ? { ...s, units: units } : s
}

/**
 * Bosses with several actions per phase (E-99): whoever has just acted and still has a turn left
 * may act once more (movement counts for all turns together).
 */
function moreTurns(before: GameState, laterOn: GameState): GameState {
  let out = laterOn
  for (const e of Object.values(laterOn.units)) {
    const old = before.units[e.id]
    if (!old || old.hasActed || !e.hasActed || !e.turnsLeft || !e.active) continue
    out = { ...out, units: { ...out.units, [e.id]: { ...e, hasActed: false, turnsLeft: e.turnsLeft - 1 } } }
  }
  return out
}

function applyRaw(gameState: GameState, ev: GameEvent): GameState {
  const s = { ...gameState, seq: gameState.seq + 1 }
  if (isSessionEvent(ev)) return applySessionEvent(s, ev)
  if (isExplorationEvent(ev)) return applyExplorationEvent(s, ev)
  if (isCharacterEvent(ev)) return applyCharacterEvent(s, ev)
  if (isCombatEvent(ev)) return applyCombatEvent(s, ev)
  // Exhaustive: an event type no part handles is a compile error.
  // At runtime, an unknown type (e.g. from an older or newer log) changes nothing but the count.
  const unknown: never = ev
  void unknown
  return s
}

/** Rebuild the state from a sequence of events (e.g. after "Rückgängig", undo). */
export function build(events: readonly GameEvent[], start: GameState = emptyState()): GameState {
  return events.reduce(apply, start)
}

/**
 * Like `build`, but an event that throws is skipped and reported instead of stopping the replay,
 * so one bad entry in a stored log cannot keep the server from starting.
 */
export function replayTolerant(events: readonly GameEvent[], onError: (index: number, error: unknown) => void, start: GameState = emptyState()): GameState {
  let gameState = start
  events.forEach((ev, index) => {
    try {
      gameState = apply(gameState, ev)
    } catch (error) {
      onError(index, error)
    }
  })
  return gameState
}
