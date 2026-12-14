/**
 * Experience – docs/specs/02-klassen-und-progression.md §7.
 *
 * Each level needs more EXP than the one before (`expToNext`; the GM tunes base and step per campaign), and what a
 * fight gives depends on the level gap like in Fire Emblem: stronger enemies give a lot, much weaker ones almost
 * nothing. A defeat adds a kill bonus that falls off steeply when the enemy is weaker.
 */

/** How much EXP a level needs: `base` at level 1, `step` more per level. */
export interface ExpCurve {
  base: number
  step: number
}

export const DEFAULT_EXP_CURVE: ExpCurve = { base: 100, step: 10 }

/** What leveling cost before the curve (stored level-ups without their cost). */
export const LEGACY_EXP_PER_LEVEL = 100

export type EnemyRole = 'footsoldier' | 'standard' | 'elite' | 'boss'

/** EXP needed to go from `level` to the next one. */
export function expToNext(level: number, curve: ExpCurve = DEFAULT_EXP_CURVE): number {
  return Math.max(1, Math.round(curve.base + curve.step * Math.max(0, level - 1)))
}

/** An exchange of blows in which the character dealt damage: 10 at the same level, ±1 per level of gap (1–30). */
export function expForExchange(ownLevel: number, enemyLevel: number): number {
  return Math.min(30, Math.max(1, 10 + (enemyLevel - ownLevel)))
}

/** Kill bonus by role: weak footsoldiers give less, elites and bosses more. */
const KILL_FACTOR: Record<EnemyRole, number> = { footsoldier: 0.75, standard: 1, elite: 1.5, boss: 2 }
const BOSS_BONUS = 20

/**
 * Defeating an enemy: the exchange plus a kill bonus of 20 + 3 per level of gap (0 from 7 levels below), times the
 * role factor; a boss gives 20 more. Same level: 30; 5 levels above: 50; 7 below: 3.
 */
export function expForDefeat(ownLevel: number, enemyLevel: number, role: EnemyRole = 'standard'): number {
  const gap = enemyLevel - ownLevel
  const kill = Math.max(0, 20 + 3 * gap) * KILL_FACTOR[role] + (role === 'boss' ? BOSS_BONUS : 0)
  return Math.round(expForExchange(ownLevel, enemyLevel) + kill)
}

export function expForSupport(healed: number): number {
  return 15 + (healed >= 10 ? 5 : 0)
}

/** Bring EP up to date: returns the new level, the remaining EP and what each level-up cost. */
export function applyExp(level: number, exp: number, gained: number, maxLevel = 99, curve: ExpCurve = DEFAULT_EXP_CURVE) {
  let total = exp + gained
  let lvl = level
  const costs: number[] = []
  while (lvl < maxLevel && total >= expToNext(lvl, curve)) {
    const cost = expToNext(lvl, curve)
    total -= cost
    costs.push(cost)
    lvl++
  }
  if (lvl >= maxLevel) total = 0
  return { level: lvl, exp: total, levelsGained: costs.length, costs }
}
