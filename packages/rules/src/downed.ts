/**
 * Null HP: Am Boden, Rettungs-Countdown, Todesproben, Wunden – docs/specs/01-kernregeln.md §5.
 */
import { floor } from '@faden/shared'
import type { ProbeResult } from './probe.ts'

export const RESCUE_COUNTDOWN = 2
export const WOUND_HP_FACTOR = 0.2
export const MAX_WOUNDS = 2
export const DEATH_CHECKS_TO_RESOLVE = 3

export type DownedState =
  | { kind: 'countdown'; remaining: number; carried: boolean }
  | { kind: 'todesproben'; successes: number; failures: number; carried: boolean }

export type DownedOutcome = 'still_down' | 'retreat' | 'stable' | 'stands_up' | 'dies'

export function downed(atDeathPoint: boolean): DownedState {
  return atDeathPoint
    ? { kind: 'todesproben', successes: 0, failures: 0, carried: false }
    : { kind: 'countdown', remaining: RESCUE_COUNTDOWN, carried: false }
}

/** Zu Beginn jeder Phase der eigenen Seite (Normalfall). Getragene Einheiten zählen nicht herunter. */
export function tickCountdown(s: Extract<DownedState, { kind: 'countdown' }>) {
  if (s.carried) return { state: s, outcome: 'still_down' as const }
  const remaining = s.remaining - 1
  return {
    state: { ...s, remaining },
    outcome: remaining <= 0 ? ('retreat' as const) : ('still_down' as const),
  }
}

/** Eine Todesprobe auswerten (Wille-Probe, Normal). Patzer zählt doppelt, großer Erfolg = aufstehen. */
export function applyDeathCheck(
  s: Extract<DownedState, { kind: 'todesproben' }>,
  r: Pick<ProbeResult, 'success' | 'great' | 'fumble'>,
): { state: Extract<DownedState, { kind: 'todesproben' }>; outcome: DownedOutcome } {
  if (r.great) return { state: s, outcome: 'stands_up' }
  const next = r.success
    ? { ...s, successes: s.successes + 1 }
    : { ...s, failures: s.failures + (r.fumble ? 2 : 1) }
  return { state: next, outcome: resolveDeathChecks(next) }
}

/** Treffer auf eine Einheit am Boden am Todespunkt: 1 Misserfolg, Krit 2. */
export function hitWhileDown(s: Extract<DownedState, { kind: 'todesproben' }>, crit: boolean) {
  const next = { ...s, failures: s.failures + (crit ? 2 : 1) }
  return { state: next, outcome: resolveDeathChecks(next) }
}

function resolveDeathChecks(s: Extract<DownedState, { kind: 'todesproben' }>): DownedOutcome {
  if (s.failures >= DEATH_CHECKS_TO_RESOLVE) return 'dies'
  if (s.successes >= DEATH_CHECKS_TO_RESOLVE) return 'stable'
  return 'still_down'
}

/** Max HP unter Wunden: −20 % je Wunde (abgerundet). */
export function maxHpWithWounds(maxHp: number, wounds: number): number {
  return maxHp - floor(maxHp * WOUND_HP_FACTOR * Math.min(wounds, MAX_WOUNDS))
}

export const canDeploy = (wounds: number): boolean => wounds < MAX_WOUNDS
