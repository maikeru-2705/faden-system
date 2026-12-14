/**
 * Time-limited statuses of units (E-98/E-99): immobilized, incapacitated, burdened, marked,
 * empowered, beast form. Counters (e.g. Faden's torpor) come from the content (counters.ts).
 */
import type { Side, GameState } from './state.ts'

export type StatusKind = 'rooted' | 'incapacitated' | 'burdened' | 'marked' | 'empowered'

export interface StatusEntry {
  kind: StatusKind
  /** Ends at the end of this phase. Missing: until removed. */
  until?: { round: number; phase: Side }
  /** Who caused it (name, for the log and the hint card). */
  source?: string
}

export const STATUS_NAME: Record<StatusKind, string> = {
  rooted: 'Festgesetzt',
  incapacitated: 'Handlungsunfähig',
  burdened: 'Beschwert',
  marked: 'Markiert',
  empowered: 'Gestärkt',
}

export const STATUS_TEXT: Record<StatusKind, string> = {
  rooted: 'Mov 0',
  incapacitated: 'kann nicht ziehen, handeln oder kontern',
  burdened: 'halbe Mov, kein Gegenangriff',
  marked: 'bewegt sie sich in ihrer Phase höchstens 1 Feld, nimmt sie am Ende 30 % ihrer max HP Schaden',
  empowered: 'Dex +3, Spd +3',
}

export const hasStatus = (e: { statuses?: StatusEntry[] }, kind: StatusKind): boolean => !!e.statuses?.some((z) => z.kind === kind)

/** End of a side's next own phase (order per round: players, then enemies). */
export function nextPhaseEnd(gameState: Pick<GameState, 'round' | 'phase'>, side: Side): { round: number; phase: Side } {
  if (gameState.phase === side) return { round: gameState.round + 1, phase: side }
  return { round: side === 'enemy' ? gameState.round : gameState.round + 1, phase: side }
}

/** End of the current phase. */
export const thisPhaseEnd = (gameState: Pick<GameState, 'round' | 'phase'>) => ({ round: gameState.round, phase: gameState.phase })

/** Ordinal of a phase (players before enemies each round). */
const order = (b: { round: number; phase: Side }) => b.round * 2 + (b.phase === 'enemy' ? 1 : 0)

/** Sets a status (replaces one of the same kind; the later duration wins, "no end" beats everything). */
export function withStatus(list: StatusEntry[] | undefined, isNew: StatusEntry): StatusEntry[] {
  const old = (list ?? []).find((z) => z.kind === isNew.kind)
  let until = isNew.until
  if (old) until = !old.until || !isNew.until ? undefined : order(old.until) >= order(isNew.until) ? old.until : isNew.until
  const entry: StatusEntry = { kind: isNew.kind, ...(isNew.source ? { source: isNew.source } : {}), ...(until ? { until } : {}) }
  return [...(list ?? []).filter((z) => z.kind !== isNew.kind), entry]
}

/** Statuses after the end of the phase (runde, phase): expired ones drop out. */
export function afterPhaseEnd(list: StatusEntry[] | undefined, round: number, phase: Side): StatusEntry[] | undefined {
  if (!list?.length) return list
  return list.filter((z) => !z.until || order(z.until) > order({ round, phase }))
}
