/**
 * Zeitlich begrenzte Zustände von Einheiten (E-98/E-99): festgesetzt, handlungsunfähig, beschwert, markiert,
 * gestärkt, Tiergestalt. Erstarrung bleibt ein eigener Zähler (04 §1).
 */
import type { Side, GameState } from './state.ts'

export type StatusKind = 'rooted' | 'incapacitated' | 'burdened' | 'marked' | 'empowered'

export interface StatusEntry {
  kind: StatusKind
  /** Endet am Ende dieser Phase. Fehlt: bis er aufgehoben wird. */
  until?: { round: number; phase: Side }
  /** Wer ihn verursacht hat (Name, für Protokoll und Hinweiskarte). */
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

/** Ende der nächsten eigenen Phase einer Seite (Reihenfolge je Runde: Spieler, dann Gegner). */
export function nextPhaseEnd(gameState: Pick<GameState, 'round' | 'phase'>, side: Side): { round: number; phase: Side } {
  if (gameState.phase === side) return { round: gameState.round + 1, phase: side }
  return { round: side === 'enemy' ? gameState.round : gameState.round + 1, phase: side }
}

/** Ende der laufenden Phase. */
export const thisPhaseEnd = (gameState: Pick<GameState, 'round' | 'phase'>) => ({ round: gameState.round, phase: gameState.phase })

/** Ordnungszahl einer Phase (Spieler vor Gegner je Runde). */
const order = (b: { round: number; phase: Side }) => b.round * 2 + (b.phase === 'enemy' ? 1 : 0)

/** Setzt einen Zustand (ersetzt einen gleichartigen; die spätere Dauer gewinnt, „ohne Ende“ schlägt alles). */
export function withStatus(list: StatusEntry[] | undefined, isNew: StatusEntry): StatusEntry[] {
  const old = (list ?? []).find((z) => z.kind === isNew.kind)
  let until = isNew.until
  if (old) until = !old.until || !isNew.until ? undefined : order(old.until) >= order(isNew.until) ? old.until : isNew.until
  const entry: StatusEntry = { kind: isNew.kind, ...(isNew.source ? { source: isNew.source } : {}), ...(until ? { until: until } : {}) }
  return [...(list ?? []).filter((z) => z.kind !== isNew.kind), entry]
}

/** Zustände nach dem Ende der Phase (runde, phase): abgelaufene fallen weg. */
export function afterPhaseEnd(list: StatusEntry[] | undefined, round: number, phase: Side): StatusEntry[] | undefined {
  if (!list?.length) return list
  return list.filter((z) => !z.until || order(z.until) > order({ round: round, phase }))
}
