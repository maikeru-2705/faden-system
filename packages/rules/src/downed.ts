/**
 * Zero HP: downed, rescue countdown, death checks, wounds – docs/specs/01-kernregeln.md §5.
 */
import { floor } from '@faden/shared'
import type { ProbeResult } from './checks.ts'

export const RESCUE_COUNTDOWN = 2
export const WOUND_HP_FACTOR = 0.2
export const MAX_WOUNDS = 2
export const DEATH_CHECKS_TO_RESOLVE = 3

export type DownedState =
  { kind: 'countdown'; remaining: number; carried: boolean } | { kind: 'death_checks'; successes: number; failures: number; carried: boolean }

export type DownedOutcome = 'still_down' | 'retreat' | 'stable' | 'stands_up' | 'dies'

export function downed(atDeathPoint: boolean): DownedState {
  return atDeathPoint ? { kind: 'death_checks', successes: 0, failures: 0, carried: false } : { kind: 'countdown', remaining: RESCUE_COUNTDOWN, carried: false }
}

/** At the start of each phase of the own side (normal case). Carried units do not count down. */
export function tickCountdown(s: Extract<DownedState, { kind: 'countdown' }>) {
  if (s.carried) return { state: s, outcome: 'still_down' as const }
  const remaining = s.remaining - 1
  return {
    state: { ...s, remaining },
    outcome: remaining <= 0 ? ('retreat' as const) : ('still_down' as const),
  }
}

/** Evaluate one death check (will check, normal). A fumble counts double, a great success = get up. */
export function applyDeathCheck(
  s: Extract<DownedState, { kind: 'death_checks' }>,
  r: Pick<ProbeResult, 'success' | 'great' | 'fumble'>,
): { state: Extract<DownedState, { kind: 'death_checks' }>; outcome: DownedOutcome } {
  if (r.great) return { state: s, outcome: 'stands_up' }
  const next = r.success ? { ...s, successes: s.successes + 1 } : { ...s, failures: s.failures + (r.fumble ? 2 : 1) }
  return { state: next, outcome: resolveDeathChecks(next) }
}

/** Hit on a downed unit at the death point: 1 failure, crit 2. */
export function hitWhileDown(s: Extract<DownedState, { kind: 'death_checks' }>, crit: boolean) {
  const next = { ...s, failures: s.failures + (crit ? 2 : 1) }
  return { state: next, outcome: resolveDeathChecks(next) }
}

function resolveDeathChecks(s: Extract<DownedState, { kind: 'death_checks' }>): DownedOutcome {
  if (s.failures >= DEATH_CHECKS_TO_RESOLVE) return 'dies'
  if (s.successes >= DEATH_CHECKS_TO_RESOLVE) return 'stable'
  return 'still_down'
}

/** Max HP under wounds: −20 % per wound (rounded down). */
export function maxHpWithWounds(maxHp: number, wounds: number): number {
  return maxHp - floor(maxHp * WOUND_HP_FACTOR * Math.min(wounds, MAX_WOUNDS))
}

export const canDeploy = (wounds: number): boolean => wounds < MAX_WOUNDS
