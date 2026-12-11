/**
 * Growth and level-up – docs/specs/02-klassen-und-progression.md §5.
 */
import { floor, rollD100, type Rng } from '@faden/shared'
import { STAT_KEYS, type Stats } from './types.ts'

export const MIN_STATS_PER_LEVEL = 2
export const MAX_REROLLS = 3

export interface LevelUpInput {
  /** Effective growth in % (personal + class + bonuses). */
  growth: Stats
  /** Personal values before the level-up. */
  personal: Stats
  /** Highest allowed personal value per stat (= class cap − class modifier). */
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
 * One level-up. If fewer than 2 stats rise, it rerolls up to 3 times;
 * the best result counts (most stats risen, then highest sum).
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

/** Expected value of the stats after `levels` level-ups (without the minimum-gain effect), for balance calculations. */
export function expectedStats(base: Stats, growth: Stats, levels: number, maxPersonal?: Stats): Stats {
  const out = zero()
  for (const k of STAT_KEYS) {
    const v = base[k] + floor((Math.max(0, growth[k]) * levels) / 100)
    out[k] = maxPersonal ? Math.min(v, maxPersonal[k]) : v
  }
  return out
}
