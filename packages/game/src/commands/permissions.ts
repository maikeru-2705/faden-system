/**
 * Who may command which unit.
 */
import { canAct, type UnitState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'

export function mayControl(gameState: GameState, actor: Actor, e: UnitState): string | null {
  if (actor.role === 'gm') return null
  if (e.side !== 'player' || e.playerId !== actor.id) return `${e.name} wird nicht von dir gesteuert.`
  if (gameState.phase !== 'player') return 'Es ist Gegnerphase.'
  return null
}

export function checkCanAct(gameState: GameState, actor: Actor, id: string): UnitState | string {
  const e = gameState.units[id]
  if (!e) return 'Diese Einheit gibt es nicht.'
  if (gameState.deployment) return 'Erst aufstellen – die SL beginnt den Kampf.'
  const d = mayControl(gameState, actor, e)
  if (d) return d
  if (!canAct(e)) return `${e.name} kann nicht handeln.`
  if (e.hasActed) return `${e.name} hat in dieser Phase schon gehandelt.`
  return e
}
