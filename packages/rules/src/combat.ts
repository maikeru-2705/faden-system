/**
 * Vorhersage und Schlagabtausch – docs/specs/01-kernregeln.md §2.1, §2.2.
 */
import { clamp, floor, rollD100, type Rng } from '@faden/shared'
import {
  attackPower,
  attackSpeed,
  avoid,
  canAttackWith,
  critAvoid,
  critRate,
  effectiveness,
  followUpBonusOf,
  hitRate,
  minDamageOf,
  protection,
} from './derive.ts'
import type { CombatUnit } from './types.ts'

/** Nachsetzen ab diesem AT-Vorsprung (E-10, 01 §2.1). */
export const FOLLOW_UP_THRESHOLD = 4
/** Krit-Schaden = Schaden × 3 → Zuschlag +2 (Multiplikatoren werden addiert). */
export const CRIT_BONUS = 2

export interface SideForecast {
  /** Schaden eines normalen Treffers (ohne Krit, ohne Schwert-Nachsetzbonus). */
  damage: number
  hit: number
  crit: number
  attacks: 1 | 2
  effectiveness: 1 | 2 | 3
}

export interface Forecast {
  attacker: SideForecast
  /** null = kein Gegenangriff möglich (Reichweite, Stab, keine Waffe). */
  defender: SideForecast | null
}

export const inRange = (u: CombatUnit, distance: number): boolean =>
  canAttackWith(u.weapon) && distance >= u.weapon.range[0] && distance <= u.weapon.range[1]

function side(a: CombatUnit, d: CombatUnit): SideForecast {
  const w = a.weapon
  if (!canAttackWith(w)) throw new Error(`${a.name} kann nicht angreifen`)
  const raw = attackPower(a, d) - protection(d, w.damage)
  const damage = Math.max(minDamageOf(w), raw, 0)
  return {
    damage,
    hit: clamp(hitRate(a) - avoid(d), 0, 100),
    crit: clamp(critRate(a) - critAvoid(d), 0, 100),
    attacks: attackSpeed(a) - attackSpeed(d) >= FOLLOW_UP_THRESHOLD ? 2 : 1,
    effectiveness: effectiveness(w, d.tags),
  }
}

export function forecast(attacker: CombatUnit, defender: CombatUnit, distance: number): Forecast {
  if (!inRange(attacker, distance)) {
    throw new Error(`${attacker.name} erreicht ${defender.name} auf Entfernung ${distance} nicht`)
  }
  return {
    attacker: side(attacker, defender),
    defender: inRange(defender, distance) ? side(defender, attacker) : null,
  }
}

export interface Strike {
  by: 'attacker' | 'defender'
  followUp: boolean
  hitRoll: number
  hit: boolean
  critRoll: number | null
  crit: boolean
  damage: number
  targetHpAfter: number
}

export interface CombatResult {
  forecast: Forecast
  strikes: Strike[]
  attackerHp: number
  defenderHp: number
}

/**
 * Löst einen Schlagabtausch auf: Angriff → Gegenangriff → Nachsetzen (nach dem Gegenangriff).
 * Echter Treffer (E-04): Treffer, wenn W100 ≤ Trefferchance; danach eigener Krit-Wurf.
 */
export function resolveCombat(
  attacker: CombatUnit,
  defender: CombatUnit,
  distance: number,
  rng: Rng,
): CombatResult {
  const fc = forecast(attacker, defender, distance)
  const hp = { attacker: attacker.stats.hp, defender: defender.stats.hp }
  const strikes: Strike[] = []

  const order: Array<{ by: 'attacker' | 'defender'; followUp: boolean }> = [{ by: 'attacker', followUp: false }]
  if (fc.defender) order.push({ by: 'defender', followUp: false })
  if (fc.attacker.attacks === 2) order.push({ by: 'attacker', followUp: true })
  else if (fc.defender?.attacks === 2) order.push({ by: 'defender', followUp: true })

  for (const step of order) {
    if (hp.attacker <= 0 || hp.defender <= 0) break
    const s = step.by === 'attacker' ? fc.attacker : fc.defender
    const unit = step.by === 'attacker' ? attacker : defender
    if (!s || !unit.weapon) continue
    const target = step.by === 'attacker' ? 'defender' : 'attacker'

    const hitRoll = rollD100(rng)
    const hit = hitRoll <= s.hit
    let critRoll: number | null = null
    let crit = false
    let damage = 0
    if (hit) {
      critRoll = rollD100(rng)
      crit = critRoll <= s.crit
      const multiplier = 1 + (step.followUp ? followUpBonusOf(unit.weapon) : 0) + (crit ? CRIT_BONUS : 0)
      damage = floor(s.damage * multiplier)
      hp[target] = Math.max(0, hp[target] - damage)
    }
    strikes.push({ ...step, hitRoll, hit, critRoll, crit, damage, targetHpAfter: hp[target] })
  }

  return { forecast: fc, strikes, attackerHp: hp.attacker, defenderHp: hp.defender }
}
