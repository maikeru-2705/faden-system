/**
 * Who may command which unit.
 */
import type { Content } from '@faden/content'
import { canAct, type UnitState, type GameState } from '../state.ts'
import { type Actor } from '../result.ts'

/** Player who controls a character: the assignment by the GM, else the creator of a player character; null = the GM. */
export function controllerOf(gameState: GameState, characterId: string): string | null {
  return gameState.assignment[characterId] ?? gameState.characters[characterId]?.owner ?? null
}

export function mayControl(gameState: GameState, actor: Actor, e: UnitState): string | null {
  if (actor.role === 'gm') return null
  if (e.side !== 'player' || e.playerId !== actor.id) return `${e.name} wird nicht von dir gesteuert.`
  if (gameState.phase !== 'player') return 'Es ist Gegnerphase.'
  return null
}

export function checkCanAct(c: Pick<Content, 'counters'>, gameState: GameState, actor: Actor, id: string): UnitState | string {
  const e = gameState.units[id]
  if (!e) return 'Diese Einheit gibt es nicht.'
  if (gameState.deployment) return 'Erst aufstellen – die SL beginnt den Kampf.'
  const d = mayControl(gameState, actor, e)
  if (d) return d
  if (!canAct(c, e)) return `${e.name} kann nicht handeln.`
  if (e.hasActed) return `${e.name} hat in dieser Phase schon gehandelt.`
  return e
}
