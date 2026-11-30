/**
 * Proben außerhalb des Kampfs – docs/specs/01-kernregeln.md §6.
 */
import { clamp, floor, rollD100, type Rng } from '@faden/shared'

export const DIFFICULTY = {
  leicht: 30,
  normal: 0,
  schwer: -20,
  sehr_schwer: -40,
  heroisch: -60,
} as const
export type Difficulty = keyof typeof DIFFICULTY

export interface ProbeInput {
  /** Basiswert oder mentaler Wert. */
  value: number
  difficulty: Difficulty
  /** 0, 10 (geübt) oder 20 (Experte). */
  skill?: number
  /** +10 je Helfer, höchstens +20. */
  helpers?: number
  /** Situationsboni, z. B. Ungeschriebene +20 gegen Erstarrung. */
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
