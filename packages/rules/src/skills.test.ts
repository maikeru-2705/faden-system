import { describe, expect, it } from 'vitest'
import { scriptedRng } from '@faden/shared'
import { forecast, resolveCombat } from './combat.ts'
import { passiveStats, probeBonus, type CombatArt, type SkillEffect } from './skills.ts'
import type { CombatUnit, Stats, Weapon } from './types.ts'

const stats = (s: Partial<Stats>): Stats => ({ hp: 40, str: 15, mag: 0, spd: 10, dex: 10, def: 5, res: 5, lck: 5, cha: 0, ...s })
const sword: Weapon = {
  id: 'sword',
  name: 'Schwert',
  type: 'sword',
  mt: 5,
  hit: 90,
  crit: 0,
  wt: 0,
  range: [1, 1],
  damage: 'physical',
  effectiveAgainst: [],
  superEffectiveAgainst: [],
}
const lance: Weapon = { ...sword, id: 'lance', name: 'Lanze', type: 'lance', effectiveAgainst: ['cavalry'] }
const unit = (name: string, over: Partial<CombatUnit> = {}): CombatUnit => ({
  name,
  stats: stats({}),
  weapon: sword,
  movement: 'infantry',
  tags: ['infantry'],
  ...over,
})
const withFx = (u: CombatUnit, ...effects: SkillEffect[]): CombatUnit => ({ ...u, effects })

describe('combat bonuses with conditions', () => {
  const a = unit('A')
  const d = unit('D')

  it('applies only when attacking', () => {
    const fx: SkillEffect = { type: 'combat', bonus: { atk: 3 }, condition: { initiated: true } }
    expect(forecast(withFx(a, fx), d, 1).attacker.damage).toBe(15 + 5 + 3 - 5)
    expect(forecast(d, withFx(a, fx), 1).defender!.damage).toBe(15)
  })

  it('HP-Schwelle', () => {
    const fx: SkillEffect = { type: 'combat', bonus: { crit: 20 }, condition: { hpBelowPercent: 50 } }
    const full = withFx(a, fx)
    const injured = withFx({ ...a, stats: stats({ hp: 19 }), maxHp: 40 }, fx)
    expect(forecast(injured, d, 1).attacker.crit - forecast(full, d, 1).attacker.crit).toBe(20)
  })

  it('"Das Drehbuch kennt dich" only against the predictable', () => {
    const fx: SkillEffect = { type: 'combat', bonus: { hit: 30, crit: 10 }, condition: { targetPredictable: true } }
    const g = withFx({ ...a, stats: stats({ dex: 0 }) }, fx)
    const nimble = unit('D', { stats: stats({ spd: 30 }) })
    const normal = forecast(g, nimble, 1).attacker.hit
    expect(normal).toBe(58) // 90 − (AT 30 + ⌊Lck 5 / 2⌋)
    expect(forecast(g, { ...nimble, predictable: true }, 1).attacker.hit).toBe(88)
  })
})

describe('Regeln', () => {
  it('guaranteed follow-up and lowered threshold', () => {
    const slow = unit('L', { stats: stats({ spd: 5 }) })
    const d = unit('D')
    expect(forecast(slow, d, 1).attacker.attacks).toBe(1)
    expect(forecast(withFx(slow, { type: 'rule', rule: 'guaranteed_follow_up' }), d, 1).attacker.attacks).toBe(2)
    const somewhat = unit('E', { stats: stats({ spd: 12 }) })
    expect(forecast(somewhat, d, 1).attacker.attacks).toBe(1)
    expect(forecast(withFx(somewhat, { type: 'rule', rule: 'follow_up_threshold', value: 2 }), d, 1).attacker.attacks).toBe(2)
  })

  it('kein Gegenangriff', () => {
    const a = withFx(unit('A'), { type: 'rule', rule: 'no_enemy_counter', condition: { initiated: true } })
    expect(forecast(a, unit('D'), 1).defender).toBeNull()
  })

  it('gegen Abwehr statt Schutz', () => {
    const d = unit('D', { stats: stats({ def: 20, res: 2 }) })
    const a = withFx(unit('A'), { type: 'rule', rule: 'against_resistance' })
    expect(forecast(a, d, 1).attacker.damage).toBe(20 - 2)
  })

  it('effectiveness protection', () => {
    const tab = unit('R', { tags: ['cavalry'], movement: 'cavalry' })
    const spear = unit('S', { weapon: lance })
    expect(forecast(spear, tab, 1).attacker.effectiveness).toBe(2)
    const shielded = withFx(tab, { type: 'rule', rule: 'effectiveness_protection', tags: ['cavalry'] })
    expect(forecast(spear, shielded, 1).attacker.effectiveness).toBe(1)
  })

  it('sturdy: survives at full HP with 1 HP', () => {
    const d = withFx(unit('D', { stats: stats({ hp: 10 }) }), { type: 'rule', rule: 'sturdy' })
    // A hits (1, crit 99) → D stays at 1 HP; counterattack misses (99); same AT → no follow-up
    const r = resolveCombat(unit('A'), d, 1, scriptedRng([1, 99, 99]))
    expect(r.strikes[0]!.targetHpAfter).toBe(1)
    expect(r.defenderHp).toBe(1)
    // Not at reduced HP
    const battered = { ...d, stats: stats({ hp: 9 }), maxHp: 10 }
    expect(resolveCombat(unit('A'), battered, 1, scriptedRng([1, 99])).defenderHp).toBe(0)
  })

  it('Reichweite +1', () => {
    const bow: Weapon = { ...sword, type: 'bow', range: [2, 2] }
    const s = withFx(unit('S', { weapon: bow }), { type: 'range', weaponType: ['bow'], plus: 1 })
    expect(() => forecast(s, unit('D'), 3)).not.toThrow()
  })
})

describe('triggers', () => {
  const a = unit('A')
  const d = unit('D', { stats: stats({ hp: 60, spd: 10 }) })

  it('zweiter Schlag addiert halben Schaden', () => {
    const fx: SkillEffect = { type: 'trigger', chance: { value: 'dex', factor: 1 }, effect: 'second_strike' }
    // Hit 1, trigger 5 (≤ 10), crit 99; counterattack misses (99)
    const r = resolveCombat(withFx(a, fx), d, 1, scriptedRng([1, 5, 99, 99]))
    expect(r.strikes[0]).toMatchObject({ procs: ['second_strike'], damage: 15 + 7 })
  })

  it('guaranteed crit replaces the crit roll', () => {
    const fx: SkillEffect = { type: 'trigger', chance: { value: 'dex', factor: 1 }, effect: 'guaranteed_crit' }
    const r = resolveCombat(withFx(a, fx), d, 1, scriptedRng([1, 1, 99]))
    expect(r.strikes[0]).toMatchObject({ crit: true, critRoll: null, damage: 45 })
  })

  it('Schaden halbieren beim Verteidiger', () => {
    const fx: SkillEffect = { type: 'trigger', chance: { value: 'def', factor: 2 }, effect: 'halve_damage' }
    const r = resolveCombat(a, withFx(d, fx), 1, scriptedRng([1, 99, 1, 99]))
    expect(r.strikes[0]).toMatchObject({ procs: ['halve_damage'], damage: 7 })
  })

  it('heals by the damage', () => {
    const fx: SkillEffect = { type: 'trigger', chance: { value: 'mag', factor: 1 }, effect: 'heal_from_damage' }
    const injured = withFx({ ...a, stats: stats({ hp: 20, mag: 50 }), maxHp: 40 }, fx)
    const r = resolveCombat(injured, d, 1, scriptedRng([1, 1, 99, 99]))
    expect(r.strikes[0]).toMatchObject({ healed: 15 })
    expect(r.attackerHp).toBe(35)
  })
})

describe('combat arts', () => {
  const doubleStrike: CombatArt = { id: 'doppelhieb', name: 'Doppelhieb', weaponType: 'sword', uses: 4, mt: -2, brave: true }
  const shieldBreaker: CombatArt = { id: 'schildbrecher', name: 'Schildbrecher', weaponType: 'lance', uses: 3, mt: 2, noCounter: true }
  const fast = unit('A', { stats: stats({ spd: 20 }) })
  const d = unit('D', { stats: stats({ hp: 60 }) })

  it('mutig: two strikes, then follow-up without the technique', () => {
    const fc = forecast(fast, d, 1, { kind: doubleStrike })
    expect(fc.attacker).toMatchObject({ strikes: 2, attacks: 2, damage: 15 + 3 - 5, sequence: { damage: 15 + 5 - 5 } })
    expect(fc.kind).toEqual({ id: 'doppelhieb', uses: 4 })
    const r = resolveCombat(fast, d, 1, scriptedRng([1, 99, 1, 99, 99, 1, 99]), { kind: doubleStrike })
    expect(r.strikes.map((s) => [s.by, s.followUp])).toEqual([
      ['attacker', false],
      ['attacker', false],
      ['defender', false],
      ['attacker', true],
    ])
    // Follow-up with the sword: damage × 1.2, without technique Mt
    expect(r.strikes[3]!.damage).toBe(Math.floor(15 * 1.2))
  })

  it('multi-strikes with percent damage (Astra) and no follow-up', () => {
    const astra: CombatArt = { id: 'astra', name: 'Astra', weaponType: 'sword', uses: 5, strikes: { count: 5, percent: 50 }, noFollowUp: true }
    expect(forecast(fast, d, 1, { kind: astra }).attacker).toMatchObject({ strikes: 5, attacks: 1, damage: Math.floor((15 + 5 - 5) / 2) })
  })

  it('technique combat bonuses apply for the whole combat', () => {
    const fog: CombatArt = { id: 'nebel', name: 'Nebelschlitzer', weaponType: 'sword', uses: 2, mt: 3, bonus: { avoid: 10 } }
    const without = forecast(unit('A'), d, 1).defender!.hit
    expect(forecast(unit('A'), d, 1, { kind: fog }).defender!.hit).toBe(without - 10)
  })

  it('magische Technik: Mag gegen Res', () => {
    const hex: CombatArt = { id: 'hex', name: 'Hexklinge', weaponType: 'sword', uses: 5, mt: 7, magical: true }
    const a = unit('A', { stats: stats({ mag: 20 }) })
    const target = unit('D', { stats: stats({ hp: 60, def: 30, res: 5 }) })
    expect(forecast(a, target, 1, { kind: hex }).attacker.damage).toBe(20 + 5 + 7 - 5)
  })

  it('technique trigger: attack + n with chance value / divisor', () => {
    const flame: CombatArt = { id: 'flamme', name: 'Flammenhieb', weaponType: 'sword', uses: 5, mt: 7, proc: { value: 'str', divisor: 2, atk: 5 } }
    const fc = forecast(unit('A'), d, 1, { kind: flame })
    expect(fc.attacker.artProc).toEqual({ chance: 7, atk: 5 })
    const r = resolveCombat(unit('A'), d, 1, scriptedRng([1, 1, 99, 99]), { kind: flame })
    expect(r.strikes[0]).toMatchObject({ artProc: true, damage: 15 + 5 + 7 + 5 - 5 })
  })

  it('condition "with combat technique" and crit bonus damage', () => {
    const fx: SkillEffect[] = [
      { type: 'combat', bonus: { hit: 10 }, condition: { withArt: true } },
      { type: 'rule', rule: 'crit_damage_plus', value: 6 },
    ]
    const a = unit('A', { effects: fx })
    const base = forecast(a, d, 1).attacker.hit
    expect(forecast(a, d, 1, { kind: doubleStrike }).attacker.hit).toBe(base + 10)
    const r = resolveCombat(a, d, 1, scriptedRng([1, 1, 99]))
    expect(r.strikes[0]).toMatchObject({ crit: true, damage: (15 + 5 - 5) * 3 + 6 })
  })

  it('kein Gegenangriff', () => {
    expect(forecast(unit('A', { weapon: lance }), d, 1, { kind: shieldBreaker }).defender).toBeNull()
  })

  it('wrong weapon type is rejected', () => {
    expect(() => forecast(unit('A'), d, 1, { kind: shieldBreaker })).toThrow()
  })
})

describe('passive values and checks', () => {
  it('sums stat and check bonuses', () => {
    const fx: SkillEffect[] = [
      { type: 'stats', stats: { lck: 3 } },
      { type: 'stats', stats: { lck: 2, hp: 5 } },
      { type: 'check', bonus: 20, against: 'torpor' },
    ]
    expect(passiveStats(fx)).toEqual({ lck: 5, hp: 5 })
    expect(probeBonus(fx, 'torpor')).toBe(20)
    expect(probeBonus(fx, 'omnis')).toBe(0)
  })
})
