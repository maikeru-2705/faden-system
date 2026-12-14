import { describe, expect, it } from 'vitest'
import { scriptedRng } from '@faden/shared'
import { forecast, resolveCombat } from './combat.ts'
import { attackSpeed, avoid, build, critRate, hitRate } from './derive.ts'
import type { CombatUnit, Stats, Weapon } from './types.ts'

const stats = (s: Partial<Stats>): Stats => ({ hp: 30, str: 0, mag: 0, spd: 0, dex: 0, def: 0, res: 0, lck: 0, cha: 0, ...s })

const weapon = (w: Partial<Weapon> & Pick<Weapon, 'type' | 'mt' | 'hit' | 'wt'>): Weapon => ({
  id: w.type,
  name: w.type,
  crit: 0,
  range: [1, 1],
  damage: 'physical',
  effectiveAgainst: [],
  superEffectiveAgainst: [],
  ...w,
})

const eisenschwert = weapon({ type: 'sword', mt: 5, hit: 90, wt: 5 })
const eisenlanze = weapon({ type: 'lance', mt: 6, hit: 80, wt: 7, effectiveAgainst: ['cavalry'] })

// Worked example from docs/specs/01-kernregeln.md §2.3
const heroA: CombatUnit = {
  name: 'Held A',
  stats: stats({ hp: 30, str: 20, dex: 15, spd: 14, def: 7, lck: 10 }),
  weapon: eisenschwert,
  movement: 'infantry',
  tags: ['infantry'],
}
const soldierInForest: CombatUnit = {
  name: 'Soldat',
  stats: stats({ hp: 30, str: 12, dex: 8, spd: 9, def: 8, lck: 6 }),
  weapon: eisenlanze,
  movement: 'infantry',
  tags: ['infantry'],
  terrain: { avoid: 20, def: 0, res: 0 },
}

describe('Rechenbeispiel 01 §2.3', () => {
  it('derives the values of hero A', () => {
    expect(build(heroA)).toBe(4)
    expect(attackSpeed(heroA)).toBe(13)
    expect(hitRate(heroA)).toBe(105)
    expect(critRate(heroA)).toBe(12)
  })

  it('derives the values of the soldier', () => {
    expect(attackSpeed(soldierInForest)).toBe(4)
    expect(avoid(soldierInForest)).toBe(27) // AT 4 + ⌊Lck 6 / 2⌋ + forest 20
  })

  it('shows the forecast from the specification', () => {
    const fc = forecast(heroA, soldierInForest, 1)
    expect(fc.attacker).toEqual({ damage: 17, hit: 78, crit: 6, attacks: 2, strikes: 1, effectiveness: 1 })
    expect(fc.defender).toEqual({ damage: 11, hit: 70, crit: 0, attacks: 1, strikes: 1, effectiveness: 1 })
  })

  it('resolves attack → counterattack → follow-up in this order', () => {
    // A hits (roll 50, crit roll 90), soldier hits (40, 99), A follows up (10, 80)
    const r = resolveCombat(heroA, soldierInForest, 1, scriptedRng([50, 90, 40, 99, 10, 80]))
    expect(r.strikes.map((s) => [s.by, s.followUp, s.damage])).toEqual([
      ['attacker', false, 17],
      ['defender', false, 11],
      ['attacker', true, 20], // Sword: follow-up ×1.2
    ])
    expect(r.defenderHp).toBe(0)
    expect(r.attackerHp).toBe(19)
  })

  it('crit triples the damage', () => {
    const r = resolveCombat(heroA, soldierInForest, 1, scriptedRng([1, 1]))
    expect(r.strikes[0]).toMatchObject({ crit: true, damage: 51 })
    expect(r.strikes).toHaveLength(1) // soldier defeated, no counterattack
  })
})

describe('special cases', () => {
  it('fliers get no terrain bonuses', () => {
    const flier = { ...soldierInForest, movement: 'flier' as const }
    expect(avoid(flier)).toBe(7) // AT 4 + ⌊Lck 6 / 2⌋, no forest
  })

  it('effectiveness doubles Mt', () => {
    const tab = { ...heroA, tags: ['cavalry'], weapon: eisenschwert }
    const fc = forecast(soldierInForest, tab, 1)
    expect(fc.attacker.effectiveness).toBe(2)
    expect(fc.attacker.damage).toBe(12 + 12 - 7)
  })

  it('Axt macht mindestens 5 Schaden', () => {
    const axe = weapon({ type: 'axe', mt: 8, hit: 70, wt: 10 })
    const weak = { ...soldierInForest, weapon: axe, stats: stats({ str: 2 }) }
    const armor = { ...heroA, stats: stats({ def: 30 }) }
    expect(forecast(weak, armor, 1).attacker.damage).toBe(5)
  })

  it('no counterattack out of range', () => {
    const bow = weapon({ type: 'bow', mt: 6, hit: 85, wt: 5, range: [2, 2] })
    const archer = { ...heroA, weapon: bow }
    expect(forecast(archer, soldierInForest, 2).defender).toBeNull()
    expect(() => forecast(archer, soldierInForest, 1)).toThrow()
  })

  it('hit chance stays between 0 and 100', () => {
    const blind = { ...heroA, stats: stats({ dex: 0 }), weapon: weapon({ type: 'sword', mt: 1, hit: 0, wt: 0 }) }
    expect(forecast(blind, soldierInForest, 1).attacker.hit).toBe(0)
  })
})

describe('weapon attack value (E-60)', () => {
  it('str_dex takes the average of Str and Dex', () => {
    const blade = weapon({ type: 'sword', mt: 10, hit: 95, wt: 1, attackStat: 'str_dex' })
    const nima = { ...heroA, stats: stats({ hp: 50, str: 18, dex: 38, spd: 41, lck: 27 }), weapon: blade }
    const target = { ...soldierInForest, stats: stats({ hp: 50, def: 16 }) }
    expect(forecast(nima, target, 1).attacker.damage).toBe(28 + 10 - 16)
  })
})

describe('personal lines (E-123)', () => {
  const target = (effects: CombatUnit['effects']): CombatUnit => ({ ...heroA, name: 'Ziel', stats: stats({ hp: 40, spd: 0, def: 0, lck: 0 }), effects })
  it('Wächterpflicht: damage taken 90 %', () => {
    const normal = resolveCombat(heroA, target([]), 1, scriptedRng([1, 100, 100, 100, 100, 100]))
    const withValue = resolveCombat(heroA, target([{ type: 'rule', rule: 'damage_taken_percent', value: 90 }]), 1, scriptedRng([1, 100, 100, 100, 100, 100]))
    expect(withValue.strikes[0]!.damage).toBe(Math.floor((normal.strikes[0]!.damage * 90) / 100))
  })
  it('Knapp davongekommen: lethal hit → 1 HP if the roll succeeds', () => {
    const weak: CombatUnit = { ...target([{ type: 'trigger', chance: { fixed: 50 }, effect: 'survive' }]), stats: stats({ hp: 5 }) }
    // Hit 1, crit 100, survival 1
    const r = resolveCombat(heroA, weak, 1, scriptedRng([1, 100, 1, 100, 100, 100, 100]))
    expect(r.strikes[0]!.procs).toContain('survive')
    expect(r.strikes[0]!.targetHpAfter).toBe(1)
  })
})

describe('minimum damage against incorporeal targets (Phase 5 decision)', () => {
  // Axe with minimum damage 5 against a target whose defense swallows almost everything
  const axe: CombatUnit = {
    name: 'Axt',
    stats: stats({ str: 4, dex: 20 }),
    weapon: weapon({ type: 'axe', mt: 4, hit: 100, wt: 0, minDamage: 5 }),
    movement: 'infantry',
    tags: [],
  }
  const wall = { name: 'Geist', stats: stats({ def: 7 }), weapon: null, movement: 'infantry', tags: [] } as unknown as CombatUnit
  const ghost = { ...wall, effects: [{ type: 'rule', rule: 'incorporeal' }] } as unknown as CombatUnit

  it('the minimum holds after halving', () => {
    expect(forecast(axe, wall, 1).attacker.damage).toBe(5)
    expect(forecast(axe, ghost, 1).attacker.damage).toBe(5)
  })

  it('above the minimum, incorporeal still halves', () => {
    const strong = { ...axe, stats: stats({ str: 23, dex: 20 }) } // 27 − 7 = 20
    expect(forecast(strong, wall, 1).attacker.damage).toBe(20)
    expect(forecast(strong, ghost, 1).attacker.damage).toBe(10)
  })
})
