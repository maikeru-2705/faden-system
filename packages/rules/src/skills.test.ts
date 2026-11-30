import { describe, expect, it } from 'vitest'
import { scriptedRng } from '@faden/shared'
import { forecast, resolveCombat } from './combat.ts'
import { passiveStats, probeBonus, type CombatArt, type SkillEffect } from './skills.ts'
import type { CombatUnit, Stats, Weapon } from './types.ts'

const stats = (s: Partial<Stats>): Stats => ({ hp: 40, str: 15, mag: 0, spd: 10, dex: 10, def: 5, res: 5, lck: 5, cha: 0, ...s })
const schwert: Weapon = {
  id: 'schwert', name: 'Schwert', type: 'schwert', mt: 5, hit: 90, crit: 0, wt: 0, range: [1, 1],
  damage: 'physisch', effectiveAgainst: [], superEffectiveAgainst: [],
}
const lanze: Weapon = { ...schwert, id: 'lanze', name: 'Lanze', type: 'lanze', effectiveAgainst: ['beritten'] }
const unit = (name: string, over: Partial<CombatUnit> = {}): CombatUnit => ({
  name, stats: stats({}), weapon: schwert, movement: 'infanterie', tags: ['infanterie'], ...over,
})
const withFx = (u: CombatUnit, ...effects: SkillEffect[]): CombatUnit => ({ ...u, effects })

describe('Kampfboni mit Bedingungen', () => {
  const a = unit('A')
  const d = unit('D')

  it('gilt nur beim Angreifen', () => {
    const fx: SkillEffect = { typ: 'kampf', bonus: { atk: 3 }, bedingung: { initiiert: true } }
    expect(forecast(withFx(a, fx), d, 1).attacker.damage).toBe(15 + 5 + 3 - 5)
    expect(forecast(d, withFx(a, fx), 1).defender!.damage).toBe(15)
  })

  it('HP-Schwelle', () => {
    const fx: SkillEffect = { typ: 'kampf', bonus: { crit: 20 }, bedingung: { hpUnterProzent: 50 } }
    const voll = withFx(a, fx)
    const verletzt = withFx({ ...a, stats: stats({ hp: 19 }), maxHp: 40 }, fx)
    expect(forecast(verletzt, d, 1).attacker.crit - forecast(voll, d, 1).attacker.crit).toBe(20)
  })

  it('„Das Drehbuch kennt dich“ nur gegen Vorhersehbare', () => {
    const fx: SkillEffect = { typ: 'kampf', bonus: { hit: 30, crit: 10 }, bedingung: { zielVorhersehbar: true } }
    const g = withFx({ ...a, stats: stats({ dex: 0 }) }, fx)
    const flink = unit('D', { stats: stats({ spd: 30 }) })
    const normal = forecast(g, flink, 1).attacker.hit
    expect(normal).toBe(58) // 90 − (AT 30 + ⌊Lck 5 / 2⌋)
    expect(forecast(g, { ...flink, predictable: true }, 1).attacker.hit).toBe(88)
  })
})

describe('Regeln', () => {
  it('Nachsetzen garantiert und gesenkte Schwelle', () => {
    const langsam = unit('L', { stats: stats({ spd: 5 }) })
    const d = unit('D')
    expect(forecast(langsam, d, 1).attacker.attacks).toBe(1)
    expect(forecast(withFx(langsam, { typ: 'regel', regel: 'nachsetzen_garantiert' }), d, 1).attacker.attacks).toBe(2)
    const etwas = unit('E', { stats: stats({ spd: 12 }) })
    expect(forecast(etwas, d, 1).attacker.attacks).toBe(1)
    expect(forecast(withFx(etwas, { typ: 'regel', regel: 'nachsetz_schwelle', wert: 2 }), d, 1).attacker.attacks).toBe(2)
  })

  it('kein Gegenangriff', () => {
    const a = withFx(unit('A'), { typ: 'regel', regel: 'kein_gegenangriff_gegner', bedingung: { initiiert: true } })
    expect(forecast(a, unit('D'), 1).defender).toBeNull()
  })

  it('gegen Abwehr statt Schutz', () => {
    const d = unit('D', { stats: stats({ def: 20, res: 2 }) })
    const a = withFx(unit('A'), { typ: 'regel', regel: 'gegen_abwehr' })
    expect(forecast(a, d, 1).attacker.damage).toBe(20 - 2)
  })

  it('Effektivitätsschutz', () => {
    const reiter = unit('R', { tags: ['beritten'], movement: 'beritten' })
    const speer = unit('S', { weapon: lanze })
    expect(forecast(speer, reiter, 1).attacker.effectiveness).toBe(2)
    const geschuetzt = withFx(reiter, { typ: 'regel', regel: 'effektivitaetsschutz', tags: ['beritten'] })
    expect(forecast(speer, geschuetzt, 1).attacker.effectiveness).toBe(1)
  })

  it('unverwüstlich: überlebt bei vollen HP mit 1 HP', () => {
    const d = withFx(unit('D', { stats: stats({ hp: 10 }) }), { typ: 'regel', regel: 'unverwuestlich' })
    // A trifft (1, Krit 99) → D bleibt bei 1 HP; Gegenangriff verfehlt (99); gleiches AT → kein Nachsetzen
    const r = resolveCombat(unit('A'), d, 1, scriptedRng([1, 99, 99]))
    expect(r.strikes[0]!.targetHpAfter).toBe(1)
    expect(r.defenderHp).toBe(1)
    // Nicht bei angeschlagenen HP
    const angeschlagen = { ...d, stats: stats({ hp: 9 }), maxHp: 10 }
    expect(resolveCombat(unit('A'), angeschlagen, 1, scriptedRng([1, 99])).defenderHp).toBe(0)
  })

  it('Reichweite +1', () => {
    const bogen: Weapon = { ...schwert, type: 'bogen', range: [2, 2] }
    const s = withFx(unit('S', { weapon: bogen }), { typ: 'reichweite', waffenart: ['bogen'], plus: 1 })
    expect(() => forecast(s, unit('D'), 3)).not.toThrow()
  })
})

describe('Auslöser', () => {
  const a = unit('A')
  const d = unit('D', { stats: stats({ hp: 60, spd: 10 }) })

  it('zweiter Schlag addiert halben Schaden', () => {
    const fx: SkillEffect = { typ: 'ausloeser', chance: { wert: 'dex', faktor: 1 }, wirkung: 'zweiter_schlag' }
    // Treffer 1, Auslöser 5 (≤ 10), Krit 99; Gegenangriff verfehlt (99)
    const r = resolveCombat(withFx(a, fx), d, 1, scriptedRng([1, 5, 99, 99]))
    expect(r.strikes[0]).toMatchObject({ procs: ['zweiter_schlag'], damage: 15 + 7 })
  })

  it('krit garantiert ersetzt den Krit-Wurf', () => {
    const fx: SkillEffect = { typ: 'ausloeser', chance: { wert: 'dex', faktor: 1 }, wirkung: 'krit_garantiert' }
    const r = resolveCombat(withFx(a, fx), d, 1, scriptedRng([1, 1, 99]))
    expect(r.strikes[0]).toMatchObject({ crit: true, critRoll: null, damage: 45 })
  })

  it('Schaden halbieren beim Verteidiger', () => {
    const fx: SkillEffect = { typ: 'ausloeser', chance: { wert: 'def', faktor: 2 }, wirkung: 'schaden_halbieren' }
    const r = resolveCombat(a, withFx(d, fx), 1, scriptedRng([1, 99, 1, 99]))
    expect(r.strikes[0]).toMatchObject({ procs: ['schaden_halbieren'], damage: 7 })
  })

  it('heilen um den Schaden', () => {
    const fx: SkillEffect = { typ: 'ausloeser', chance: { wert: 'mag', faktor: 1 }, wirkung: 'heilen_schaden' }
    const verletzt = withFx({ ...a, stats: stats({ hp: 20, mag: 50 }), maxHp: 40 }, fx)
    const r = resolveCombat(verletzt, d, 1, scriptedRng([1, 1, 99, 99]))
    expect(r.strikes[0]).toMatchObject({ healed: 15 })
    expect(r.attackerHp).toBe(35)
  })
})

describe('Kampfkünste', () => {
  const doppelhieb: CombatArt = { id: 'doppelhieb', name: 'Doppelhieb', weaponType: 'schwert', hb: 4, mt: -2, mutig: true }
  const schildbrecher: CombatArt = { id: 'schildbrecher', name: 'Schildbrecher', weaponType: 'lanze', hb: 3, mt: 2, keinGegenangriff: true }
  const schnell = unit('A', { stats: stats({ spd: 20 }) })
  const d = unit('D', { stats: stats({ hp: 60 }) })

  it('mutig: zwei Schläge, aber kein Nachsetzen', () => {
    const fc = forecast(schnell, d, 1, { art: doppelhieb })
    expect(fc.attacker).toMatchObject({ strikes: 2, attacks: 1, damage: 15 + 3 - 5 })
    expect(fc.art).toEqual({ id: 'doppelhieb', hb: 4 })
    const r = resolveCombat(schnell, d, 1, scriptedRng([1, 99, 1, 99, 99]), { art: doppelhieb })
    expect(r.strikes.map((s) => s.by)).toEqual(['attacker', 'attacker', 'defender'])
  })

  it('kein Gegenangriff', () => {
    expect(forecast(unit('A', { weapon: lanze }), d, 1, { art: schildbrecher }).defender).toBeNull()
  })

  it('falsche Waffenart wird abgelehnt', () => {
    expect(() => forecast(unit('A'), d, 1, { art: schildbrecher })).toThrow()
  })
})

describe('Passive Werte und Proben', () => {
  it('summiert Werte- und Probenboni', () => {
    const fx: SkillEffect[] = [
      { typ: 'werte', werte: { lck: 3 } },
      { typ: 'werte', werte: { lck: 2, hp: 5 } },
      { typ: 'probe', bonus: 20, gegen: 'erstarrung' },
    ]
    expect(passiveStats(fx)).toEqual({ lck: 5, hp: 5 })
    expect(probeBonus(fx, 'erstarrung')).toBe(20)
    expect(probeBonus(fx, 'omnis')).toBe(0)
  })
})
