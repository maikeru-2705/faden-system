import { canAct, type GameState, type UnitState } from '@faden/game'
import { contentFor } from '../../lib/content.ts'
import { turnHint } from './turnHint.ts'

/** A bar above the map for players: whose turn it is and what to do next. */
export function TurnHint({ state: gameState, mine, selected }: { state: GameState; mine: UnitState[]; selected: UnitState | null }) {
  const c = contentFor(gameState)
  const hint = turnHint({
    encounterRunning: !!gameState.encounter && !gameState.deployment,
    decided: !!gameState.outcome,
    phase: gameState.phase,
    mine,
    canStillAct: (u) => canAct(c, u),
    selected,
  })
  if (!hint) return null
  return (
    <div className={`turn-hint${hint.yourTurn ? ' your-turn' : ''}`} role="status">
      {hint.text}
    </div>
  )
}
