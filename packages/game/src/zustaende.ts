/**
 * Zeitlich begrenzte Zustände von Einheiten (E-98/E-99): festgesetzt, handlungsunfähig, beschwert, markiert,
 * gestärkt, Tiergestalt. Erstarrung bleibt ein eigener Zähler (04 §1).
 */
import type { Side, GameState } from './state.ts'

export type StatusKind = 'festgesetzt' | 'handlungsunfaehig' | 'beschwert' | 'markiert' | 'gestaerkt'

export interface StatusEntry {
  art: StatusKind
  /** Endet am Ende dieser Phase. Fehlt: bis er aufgehoben wird. */
  bis?: { runde: number; phase: Side }
  /** Wer ihn verursacht hat (Name, für Protokoll und Hinweiskarte). */
  quelle?: string
}

export const STATUS_NAME: Record<StatusKind, string> = {
  festgesetzt: 'Festgesetzt',
  handlungsunfaehig: 'Handlungsunfähig',
  beschwert: 'Beschwert',
  markiert: 'Markiert',
  gestaerkt: 'Gestärkt',
}

export const STATUS_TEXT: Record<StatusKind, string> = {
  festgesetzt: 'Mov 0',
  handlungsunfaehig: 'kann nicht ziehen, handeln oder kontern',
  beschwert: 'halbe Mov, kein Gegenangriff',
  markiert: 'bewegt sie sich in ihrer Phase höchstens 1 Feld, nimmt sie am Ende 30 % ihrer max HP Schaden',
  gestaerkt: 'Dex +3, Spd +3',
}

export const hasStatus = (e: { zustaende?: StatusEntry[] }, kind: StatusKind): boolean => !!e.zustaende?.some((z) => z.art === kind)

/** Ende der nächsten eigenen Phase einer Seite (Reihenfolge je Runde: Spieler, dann Gegner). */
export function nextPhaseEnd(gameState: Pick<GameState, 'runde' | 'phase'>, side: Side): { runde: number; phase: Side } {
  if (gameState.phase === side) return { runde: gameState.runde + 1, phase: side }
  return { runde: side === 'gegner' ? gameState.runde : gameState.runde + 1, phase: side }
}

/** Ende der laufenden Phase. */
export const thisPhaseEnd = (gameState: Pick<GameState, 'runde' | 'phase'>) => ({ runde: gameState.runde, phase: gameState.phase })

/** Ordnungszahl einer Phase (Spieler vor Gegner je Runde). */
const order = (b: { runde: number; phase: Side }) => b.runde * 2 + (b.phase === 'gegner' ? 1 : 0)

/** Setzt einen Zustand (ersetzt einen gleichartigen; die spätere Dauer gewinnt, „ohne Ende“ schlägt alles). */
export function withStatus(list: StatusEntry[] | undefined, isNew: StatusEntry): StatusEntry[] {
  const old = (list ?? []).find((z) => z.art === isNew.art)
  let until = isNew.bis
  if (old) until = !old.bis || !isNew.bis ? undefined : order(old.bis) >= order(isNew.bis) ? old.bis : isNew.bis
  const entry: StatusEntry = { art: isNew.art, ...(isNew.quelle ? { quelle: isNew.quelle } : {}), ...(until ? { bis: until } : {}) }
  return [...(list ?? []).filter((z) => z.art !== isNew.art), entry]
}

/** Zustände nach dem Ende der Phase (runde, phase): abgelaufene fallen weg. */
export function afterPhaseEnd(list: StatusEntry[] | undefined, round: number, phase: Side): StatusEntry[] | undefined {
  if (!list?.length) return list
  return list.filter((z) => !z.bis || order(z.bis) > order({ runde: round, phase }))
}
