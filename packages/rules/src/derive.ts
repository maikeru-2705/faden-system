/**
 * Derived combat values – docs/specs/01-kernregeln.md §1.2, §2.
 */
import { floor } from '@faden/shared'
import type { CombatBonus, CombatUnit, MentalStats, Stats, Weapon, WeaponType } from './types.ts'

/** Properties of the weapon types (03 §2). Individual weapons can override them. */
export const WEAPON_TYPE_TRAITS: Partial<Record<WeaponType, { minDamage?: number; followUpBonus?: number }>> = {
  sword: { followUpBonus: 0.2 },
  axe: { minDamage: 5 },
}

const bonus = (u: CombatUnit, key: keyof CombatBonus): number => u.bonus?.[key] ?? 0

/** Fliers get no terrain bonuses (01 §4.1). */
const terrainOf = (u: CombatUnit) => (u.movement === 'flier' || !u.terrain ? { avoid: 0, def: 0, res: 0 } : u.terrain)

export const isMagic = (w: Weapon | null): boolean => w?.damage === 'magical'
export const canAttackWith = (w: Weapon | null): w is Weapon => w !== null && w.type !== 'staff'

export const minDamageOf = (w: Weapon): number => w.minDamage ?? WEAPON_TYPE_TRAITS[w.type]?.minDamage ?? 0
export const followUpBonusOf = (w: Weapon): number => w.followUpBonus ?? WEAPON_TYPE_TRAITS[w.type]?.followUpBonus ?? 0

/** Bld = ⌊Str / 5⌋ + Bld bonuses, at least 0. */
export function build(u: CombatUnit): number {
  return Math.max(0, floor(u.stats.str / 5) + (u.bldBonus ?? 0))
}

export function excessWeight(u: CombatUnit): number {
  const total = (u.weapon?.wt ?? 0) + (u.equipmentWeight ?? 0)
  return Math.max(0, total - build(u))
}

/** AT = max(0, Spd − weight excess) + bonuses. */
export function attackSpeed(u: CombatUnit): number {
  return Math.max(0, u.stats.spd - excessWeight(u)) + bonus(u, 'as')
}

/** Effectiveness factor on Mt: 3 (super), 2 (effective) or 1. Does not stack. */
export function effectiveness(w: Weapon, defenderTags: readonly string[]): 1 | 2 | 3 {
  if (w.superEffectiveAgainst.some((t) => defenderTags.includes(t))) return 3
  if (w.effectiveAgainst.some((t) => defenderTags.includes(t))) return 2
  return 1
}

/** The value that carries a weapon's attack (Str, Mag or a weapon property). */
export function attackStatValue(u: CombatUnit, w: Weapon): number {
  switch (w.attackStat ?? (isMagic(w) ? 'mag' : 'str')) {
    case 'mag':
      return u.stats.mag
    case 'dex':
      return u.stats.dex
    case 'str_dex':
      return floor((u.stats.str + u.stats.dex) / 2)
    default:
      return u.stats.str
  }
}

/** Attack = attack value (usually Str or Mag) + Mt × effectiveness + bonuses. */
export function attackPower(u: CombatUnit, defender?: CombatUnit): number {
  const w = u.weapon
  if (!canAttackWith(w)) return 0
  const base = attackStatValue(u, w)
  const eff = defender ? effectiveness(w, defender.tags) : 1
  return base + w.mt * eff + bonus(u, 'atk')
}

/** Defense (against physical) or resistance (against magic), including terrain. */
export function protection(u: CombatUnit, against: 'physical' | 'magical'): number {
  const t = terrainOf(u)
  return against === 'physical' ? u.stats.def + t.def + bonus(u, 'prot') : u.stats.res + t.res + bonus(u, 'prot')
}

/** Hit: physical Hit + Dex, magic Hit + ⌊(Dex + Lck) / 2⌋. */
export function hitRate(u: CombatUnit): number {
  const w = u.weapon
  if (!canAttackWith(w)) return 0
  const skill = isMagic(w) ? floor((u.stats.dex + u.stats.lck) / 2) : u.stats.dex
  return w.hit + skill + bonus(u, 'hit') + (u.rankHit?.[w.type] ?? 0)
}

/** Avoid = AT + ⌊Lck / 2⌋ + terrain bonus + bonuses (against physical and magic; E-49). */
export function avoid(u: CombatUnit): number {
  return attackSpeed(u) + floor(u.stats.lck / 2) + terrainOf(u).avoid + bonus(u, 'avoid')
}

/** Crit = weapon crit + ⌊(Dex + Lck) / 2⌋ + bonuses. */
export function critRate(u: CombatUnit): number {
  const w = u.weapon
  if (!canAttackWith(w)) return 0
  return w.crit + floor((u.stats.dex + u.stats.lck) / 2) + bonus(u, 'crit')
}

/** Crit avoid = Lck + bonuses. */
export function critAvoid(u: CombatUnit): number {
  return u.stats.lck + bonus(u, 'critAvoid')
}

/** Healing = staff base + ⌊Mag / 3⌋. */
export function healAmount(u: CombatUnit, staff: Weapon): number {
  return staff.mt + floor(u.stats.mag / 3)
}

/** Mental values (01 §1.3). */
export function mentalStats(aptitude: MentalStats, classBonus: MentalStats, s: Stats): MentalStats {
  return {
    knowledge: aptitude.knowledge + classBonus.knowledge + floor((s.mag + s.dex) / 3),
    wisdom: aptitude.wisdom + classBonus.wisdom + floor((s.res + s.lck) / 3),
    will: aptitude.will + classBonus.will + floor((s.def + s.str) / 3),
    wish: aptitude.wish + classBonus.wish + floor((s.cha + s.lck) / 3),
  }
}
