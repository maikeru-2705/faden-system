/**
 * Checks outside combat – docs/specs/01-kernregeln.md §6.
 */
import { clamp, floor, rollD100, type Rng } from '@faden/shared'

export const DIFFICULTY = {
  easy: 30,
  normal: 0,
  hard: -20,
  very_hard: -40,
  heroic: -60,
} as const
export type Difficulty = keyof typeof DIFFICULTY

export interface ProbeInput {
  /** Base value or mental value. */
  value: number
  difficulty: Difficulty
  /** 0, 10 (practiced) or 20 (expert). */
  skill?: number
  /** +10 per helper, at most +20. */
  helpers?: number
  /** Situational bonuses, e.g. the Unwritten's +20 against torpor. */
  bonus?: number
}

export const PROBE_MIN = 5
export const PROBE_MAX = 95
export const FUMBLE_FROM = 96

export function probeChance(p: ProbeInput): number {
  const help = Math.min(20, (p.helpers ?? 0) * 10)
  const raw = 30 + 2 * p.value + (p.skill ?? 0) + help + (p.bonus ?? 0) + DIFFICULTY[p.difficulty]
  return clamp(raw, PROBE_MIN, PROBE_MAX)
}

export interface ProbeResult {
  chance: number
  roll: number
  success: boolean
  great: boolean
  fumble: boolean
}

export function rollProbe(chance: number, rng: Rng): ProbeResult {
  const roll = rollD100(rng)
  const fumble = roll >= FUMBLE_FROM
  const success = !fumble && roll <= chance
  return { chance, roll, success, great: success && roll <= floor(chance / 10), fumble }
}
