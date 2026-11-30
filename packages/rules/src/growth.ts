/**
 * Wachstum und Stufenaufstieg – docs/specs/02-klassen-und-progression.md §5.
 */
import { floor, rollD100, type Rng } from '@faden/shared'
import { STAT_KEYS, type Stats } from './types.ts'

export const MIN_STATS_PER_LEVEL = 2
export const MAX_REROLLS = 3

export interface LevelUpInput {
  /** Effektives Wachstum in % (persönlich + Klasse + Boni). */
  growth: Stats
  /** Persönliche Werte vor dem Aufstieg. */
  personal: Stats
  /** Höchster erlaubter persönlicher Wert je Wert (= Klassenobergrenze − Klassenmodifikator). */
  maxPersonal: Stats
}

const zero = (): Stats => ({ hp: 0, str: 0, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0 })

function rollOnce(input: LevelUpInput, rng: Rng): Stats {
  const gains = zero()
  for (const k of STAT_KEYS) {
    const g = Math.max(0, input.growth[k])
    let gain = floor(g / 100)
    const rest = g % 100
    if (rest > 0 && rollD100(rng) <= rest) gain += 1
    const room = Math.max(0, input.maxPersonal[k] - input.personal[k])
    gains[k] = Math.min(gain, room)
  }
  return gains
}

const raised = (g: Stats) => STAT_KEYS.filter((k) => g[k] > 0).length
const total = (g: Stats) => STAT_KEYS.reduce((sum, k) => sum + g[k], 0)

/**
 * Ein Stufenaufstieg. Steigen weniger als 2 Werte, wird bis zu 3-mal neu gewürfelt;
 * es gilt das beste Ergebnis (meiste gestiegene Werte, dann höchste Summe).
 */
export function levelUp(input: LevelUpInput, rng: Rng): { gains: Stats; attempts: number } {
  let best = rollOnce(input, rng)
  let attempts = 1
  while (raised(best) < MIN_STATS_PER_LEVEL && attempts <= MAX_REROLLS) {
    const next = rollOnce(input, rng)
    attempts++
    if (raised(next) > raised(best) || (raised(next) === raised(best) && total(next) > total(best))) best = next
  }
  return { gains: best, attempts }
}

/** Erwartungswert der Werte nach `levels` Aufstiegen (ohne Mindestgewinn-Effekt), für Balance-Rechnungen. */
export function expectedStats(base: Stats, growth: Stats, levels: number, maxPersonal?: Stats): Stats {
  const out = zero()
  for (const k of STAT_KEYS) {
    const v = base[k] + floor((Math.max(0, growth[k]) * levels) / 100)
    out[k] = maxPersonal ? Math.min(v, maxPersonal[k]) : v
  }
  return out
}
