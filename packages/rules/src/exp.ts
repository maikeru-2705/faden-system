/**
 * Erfahrung – docs/specs/02-klassen-und-progression.md §7 (Erstentwurf, E-35: Startwerte).
 */
export const EXP_PER_LEVEL = 100

export type EnemyRole = 'footsoldier' | 'standard' | 'elite' | 'boss'

export function expForExchange(ownLevel: number, enemyLevel: number): number {
  return Math.max(1, 10 + (enemyLevel - ownLevel))
}

export function expForDefeat(ownLevel: number, enemyLevel: number, role: EnemyRole = 'standard'): number {
  const base = Math.max(5, 30 + 3 * (enemyLevel - ownLevel))
  return role === 'boss' ? base * 2 : base
}

export function expForSupport(healed: number): number {
  return 15 + (healed >= 10 ? 5 : 0)
}

/** EP auf den Stand bringen: gibt neue Stufe und Rest-EP zurück. */
export function applyExp(level: number, exp: number, gained: number, maxLevel = 99) {
  let total = exp + gained
  let lvl = level
  let levelsGained = 0
  while (total >= EXP_PER_LEVEL && lvl < maxLevel) {
    total -= EXP_PER_LEVEL
    lvl++
    levelsGained++
  }
  if (lvl >= maxLevel) total = 0
  return { level: lvl, exp: total, levelsGained }
}
