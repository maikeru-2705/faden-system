import { describe, expect, it } from 'vitest'
import { scriptedRng } from '@faden/shared'
import { applyDeathCheck, downed, hitWhileDown, maxHpWithWounds, tickCountdown } from './downed.ts'
import { applyExp, expForDefeat, expForExchange } from './exp.ts'
import { expectedStats, levelUp } from './growth.ts'
import { attackCells, reachableCells, type MovementGrid } from './movement.ts'
import { probeChance, rollProbe } from './probe.ts'
import type { MovementType, Stats } from './types.ts'

const s = (v: number, over: Partial<Stats> = {}): Stats => ({
  hp: v,
  str: v,
  mag: v,
  spd: v,
  dex: v,
  def: v,
  res: v,
  lck: v,
  cha: v,
  ...over,
})

describe('Proben (01 §6)', () => {
  it('trifft die Skala-Beispiele der Spezifikation', () => {
    expect(probeChance({ value: 8, difficulty: 'normal' })).toBe(46)
    expect(probeChance({ value: 8, difficulty: 'leicht' })).toBe(76)
    expect(probeChance({ value: 30, difficulty: 'normal' })).toBe(90)
    expect(probeChance({ value: 30, difficulty: 'heroisch' })).toBe(30)
  })

  it('begrenzt auf 5–95 und Hilfe auf +20', () => {
    expect(probeChance({ value: 50, difficulty: 'leicht' })).toBe(95)
    expect(probeChance({ value: 0, difficulty: 'heroisch' })).toBe(5)
    expect(probeChance({ value: 10, difficulty: 'normal', helpers: 5 })).toBe(70)
  })

  it('wertet großen Erfolg und Patzer aus', () => {
    expect(rollProbe(60, scriptedRng([6]))).toMatchObject({ success: true, great: true })
    expect(rollProbe(95, scriptedRng([96]))).toMatchObject({ success: false, fumble: true })
    expect(rollProbe(60, scriptedRng([61]))).toMatchObject({ success: false, fumble: false })
  })
})

describe('Stufenaufstieg (02 §5)', () => {
  it('über 100 % ist sicher, Rest wird gewürfelt, Obergrenze gilt', () => {
    const r = levelUp(
      { growth: s(0, { hp: 150, str: 40 }), personal: s(10), maxPersonal: s(99, { str: 10 }) },
      // hp-Rest 50: Wurf 30 → +1; str 40: Wurf 1 → +1, aber Obergrenze.
      // Nur 1 Wert steigt → Mindestgewinn würfelt 3-mal neu (insgesamt 4 Versuche).
      scriptedRng([30, 1, 30, 1, 30, 1, 30, 1]),
    )
    expect(r.gains.hp).toBe(2)
    expect(r.gains.str).toBe(0)
    expect(r.attempts).toBe(4)
  })

  it('würfelt neu, wenn weniger als 2 Werte steigen', () => {
    const growth = s(0, { str: 50, spd: 50 })
    // Versuch 1: str 99 (nein), spd 99 (nein) → Versuch 2: str 10 (ja), spd 10 (ja)
    const r = levelUp({ growth, personal: s(5), maxPersonal: s(99) }, scriptedRng([99, 99, 10, 10]))
    expect(r.attempts).toBe(2)
    expect(r.gains.str + r.gains.spd).toBe(2)
  })

  it('Erwartungswert für Balance', () => {
    expect(expectedStats(s(5), s(40), 10).str).toBe(9)
  })
})

describe('Erfahrung (02 §7)', () => {
  it('rechnet die Formeln', () => {
    expect(expForExchange(10, 10)).toBe(10)
    expect(expForExchange(10, 30)).toBe(30)
    expect(expForExchange(30, 10)).toBe(1)
    expect(expForDefeat(10, 10)).toBe(30)
    expect(expForDefeat(10, 10, 'boss')).toBe(60)
    expect(expForDefeat(30, 10)).toBe(5)
  })

  it('steigt über mehrere Stufen auf', () => {
    expect(applyExp(4, 90, 130)).toEqual({ level: 6, exp: 20, levelsGained: 2 })
  })
})

describe('Bewegung (01 §4)', () => {
  // 5×1-Streifen: Ebene, Wald, Ebene, Ebene, Ebene
  const grid: MovementGrid = {
    width: 5,
    height: 1,
    costAt: (x, _y, m: MovementType) => (x === 1 ? (({ infanterie: 2, beritten: 3, flieger: 1 } as Record<string, number>)[m] ?? 2) : 1),
  }

  it('Wald kostet Reiter mehr als Infanterie, Flieger zahlen 1', () => {
    const start = { x: 0, y: 0 }
    expect(reachableCells(grid, start, 4, 'infanterie').get('4,0')).toBe(undefined)
    expect(reachableCells(grid, start, 4, 'infanterie').get('3,0')).toBe(4)
    expect(reachableCells(grid, start, 4, 'beritten').get('3,0')).toBe(undefined)
    expect(reachableCells(grid, start, 4, 'flieger').get('4,0')).toBe(4)
  })

  it('Gegner blockieren, Verbündete sind kein Ziel', () => {
    const occ = { enemies: new Set(['2,0']), allies: new Set(['1,0']) }
    const r = reachableCells(grid, { x: 0, y: 0 }, 5, 'infanterie', occ)
    expect([...r.keys()]).toEqual(['0,0'])
  })

  it('Angriffsbereich aus Reichweite', () => {
    const cells = attackCells({ width: 5, height: 5 }, ['2,2'], [2, 2])
    expect(cells.size).toBe(8)
    expect(cells.has('2,2')).toBe(false)
  })
})

describe('Am Boden (01 §5)', () => {
  it('Countdown läuft in 2 Phasen ab, getragen nicht', () => {
    const st = downed(false)
    if (st.kind !== 'countdown') throw new Error()
    const a = tickCountdown(st)
    expect(a.outcome).toBe('still_down')
    expect(tickCountdown(a.state).outcome).toBe('retreat')
    expect(tickCountdown({ ...st, carried: true }).outcome).toBe('still_down')
  })

  it('Todesproben: 3 Misserfolge = Tod, Patzer zählt doppelt, Treffer zählen', () => {
    const st = downed(true)
    if (st.kind !== 'todesproben') throw new Error()
    const a = applyDeathCheck(st, { success: false, great: false, fumble: true })
    expect(a.state.failures).toBe(2)
    expect(hitWhileDown(a.state, false).outcome).toBe('dies')
    expect(applyDeathCheck(st, { success: true, great: true, fumble: false }).outcome).toBe('stands_up')
  })

  it('Wunden senken max HP um 20 %', () => {
    expect(maxHpWithWounds(50, 1)).toBe(40)
    expect(maxHpWithWounds(50, 2)).toBe(30)
  })
})
