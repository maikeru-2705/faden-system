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
  damage: 'physisch',
  effectiveAgainst: [],
  superEffectiveAgainst: [],
  ...w,
})

const eisenschwert = weapon({ type: 'schwert', mt: 5, hit: 90, wt: 5 })
const eisenlanze = weapon({ type: 'lanze', mt: 6, hit: 80, wt: 7, effectiveAgainst: ['beritten'] })

// Rechenbeispiel aus docs/specs/01-kernregeln.md §2.3
const heroA: CombatUnit = {
  name: 'Held A',
  stats: stats({ hp: 30, str: 20, dex: 15, spd: 14, def: 7, lck: 10 }),
  weapon: eisenschwert,
  movement: 'infanterie',
  tags: ['infanterie'],
}
const soldierInForest: CombatUnit = {
  name: 'Soldat',
  stats: stats({ hp: 30, str: 12, dex: 8, spd: 9, def: 8, lck: 6 }),
  weapon: eisenlanze,
  movement: 'infanterie',
  tags: ['infanterie'],
  terrain: { avoid: 20, def: 0, res: 0 },
}

describe('Rechenbeispiel 01 §2.3', () => {
  it('leitet die Werte von Held A ab', () => {
    expect(build(heroA)).toBe(4)
    expect(attackSpeed(heroA)).toBe(13)
    expect(hitRate(heroA)).toBe(105)
    expect(critRate(heroA)).toBe(12)
  })

  it('leitet die Werte des Soldaten ab', () => {
    expect(attackSpeed(soldierInForest)).toBe(4)
    expect(avoid(soldierInForest)).toBe(27) // AT 4 + ⌊Lck 6 / 2⌋ + Wald 20
  })

  it('zeigt die Vorhersage aus der Spezifikation', () => {
    const fc = forecast(heroA, soldierInForest, 1)
    expect(fc.attacker).toEqual({ damage: 17, hit: 78, crit: 6, attacks: 2, strikes: 1, effectiveness: 1 })
    expect(fc.defender).toEqual({ damage: 11, hit: 70, crit: 0, attacks: 1, strikes: 1, effectiveness: 1 })
  })

  it('löst Angriff → Gegenangriff → Nachsetzen in dieser Reihenfolge auf', () => {
    // A trifft (Wurf 50, Krit-Wurf 90), Soldat trifft (40, 99), A setzt nach (10, 80)
    const r = resolveCombat(heroA, soldierInForest, 1, scriptedRng([50, 90, 40, 99, 10, 80]))
    expect(r.strikes.map((s) => [s.by, s.followUp, s.damage])).toEqual([
      ['attacker', false, 17],
      ['defender', false, 11],
      ['attacker', true, 20], // Schwert: Nachsetzen ×1,2
    ])
    expect(r.defenderHp).toBe(0)
    expect(r.attackerHp).toBe(19)
  })

  it('Krit verdreifacht den Schaden', () => {
    const r = resolveCombat(heroA, soldierInForest, 1, scriptedRng([1, 1]))
    expect(r.strikes[0]).toMatchObject({ crit: true, damage: 51 })
    expect(r.strikes).toHaveLength(1) // Soldat besiegt, kein Gegenangriff
  })
})

describe('Sonderfälle', () => {
  it('Flieger bekommen keine Geländeboni', () => {
    const flier = { ...soldierInForest, movement: 'flieger' as const }
    expect(avoid(flier)).toBe(7) // AT 4 + ⌊Lck 6 / 2⌋, kein Wald
  })

  it('Effektivität verdoppelt Mt', () => {
    const tab = { ...heroA, tags: ['beritten'], weapon: eisenschwert }
    const fc = forecast(soldierInForest, tab, 1)
    expect(fc.attacker.effectiveness).toBe(2)
    expect(fc.attacker.damage).toBe(12 + 12 - 7)
  })

  it('Axt macht mindestens 5 Schaden', () => {
    const axe = weapon({ type: 'axt', mt: 8, hit: 70, wt: 10 })
    const weak = { ...soldierInForest, weapon: axe, stats: stats({ str: 2 }) }
    const armor = { ...heroA, stats: stats({ def: 30 }) }
    expect(forecast(weak, armor, 1).attacker.damage).toBe(5)
  })

  it('kein Gegenangriff außerhalb der Reichweite', () => {
    const bow = weapon({ type: 'bogen', mt: 6, hit: 85, wt: 5, range: [2, 2] })
    const archer = { ...heroA, weapon: bow }
    expect(forecast(archer, soldierInForest, 2).defender).toBeNull()
    expect(() => forecast(archer, soldierInForest, 1)).toThrow()
  })

  it('Trefferchance bleibt zwischen 0 und 100', () => {
    const blind = { ...heroA, stats: stats({ dex: 0 }), weapon: weapon({ type: 'schwert', mt: 1, hit: 0, wt: 0 }) }
    expect(forecast(blind, soldierInForest, 1).attacker.hit).toBe(0)
  })
})

describe('Angriffswert der Waffe (E-60)', () => {
  it('str_dex nimmt den Schnitt aus Str und Dex', () => {
    const blade = weapon({ type: 'schwert', mt: 10, hit: 95, wt: 1, attackStat: 'str_dex' })
    const nima = { ...heroA, stats: stats({ hp: 50, str: 18, dex: 38, spd: 41, lck: 27 }), weapon: blade }
    const target = { ...soldierInForest, stats: stats({ hp: 50, def: 16 }) }
    expect(forecast(nima, target, 1).attacker.damage).toBe(28 + 10 - 16)
  })
})

describe('Persönliche Linien (E-123)', () => {
  const target = (effects: CombatUnit['effects']): CombatUnit => ({ ...heroA, name: 'Ziel', stats: stats({ hp: 40, spd: 0, def: 0, lck: 0 }), effects })
  it('Wächterpflicht: erlittener Schaden 90 %', () => {
    const normal = resolveCombat(heroA, target([]), 1, scriptedRng([1, 100, 100, 100, 100, 100]))
    const withValue = resolveCombat(
      heroA,
      target([{ typ: 'regel', regel: 'erlittener_schaden_prozent', wert: 90 }]),
      1,
      scriptedRng([1, 100, 100, 100, 100, 100]),
    )
    expect(withValue.strikes[0]!.damage).toBe(Math.floor((normal.strikes[0]!.damage * 90) / 100))
  })
  it('Knapp davongekommen: tödlicher Treffer → 1 HP, wenn der Wurf gelingt', () => {
    const weak: CombatUnit = { ...target([{ typ: 'ausloeser', chance: { fest: 50 }, wirkung: 'ueberleben' }]), stats: stats({ hp: 5 }) }
    // Treffer 1, Krit 100, Überleben 1
    const r = resolveCombat(heroA, weak, 1, scriptedRng([1, 100, 1, 100, 100, 100, 100]))
    expect(r.strikes[0]!.procs).toContain('ueberleben')
    expect(r.strikes[0]!.targetHpAfter).toBe(1)
  })
})
