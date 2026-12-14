import { describe, expect, it } from 'vitest'
import { scriptedRng } from '@faden/shared'
import { applyDeathCheck, downed, hitWhileDown, maxHpWithWounds, tickCountdown } from './downed.ts'
import { applyExp, expForDefeat, expForExchange, expToNext } from './exp.ts'
import { RANKS, RANK_THRESHOLDS, rankAtLeast, rankHitBonus } from './types.ts'
import { expectedStats, levelUp } from './growth.ts'
import { attackCells, reachableCells, type MovementGrid } from './movement.ts'
import { probeChance, rollProbe } from './checks.ts'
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
  it('hits the scale examples of the specification', () => {
    expect(probeChance({ value: 8, difficulty: 'normal' })).toBe(46)
    expect(probeChance({ value: 8, difficulty: 'easy' })).toBe(76)
    expect(probeChance({ value: 30, difficulty: 'normal' })).toBe(90)
    expect(probeChance({ value: 30, difficulty: 'heroic' })).toBe(30)
  })

  it('caps at 5–95 and help at +20', () => {
    expect(probeChance({ value: 50, difficulty: 'easy' })).toBe(95)
    expect(probeChance({ value: 0, difficulty: 'heroic' })).toBe(5)
    expect(probeChance({ value: 10, difficulty: 'normal', helpers: 5 })).toBe(70)
  })

  it('evaluates great success and fumble', () => {
    expect(rollProbe(60, scriptedRng([6]))).toMatchObject({ success: true, great: true })
    expect(rollProbe(95, scriptedRng([96]))).toMatchObject({ success: false, fumble: true })
    expect(rollProbe(60, scriptedRng([61]))).toMatchObject({ success: false, fumble: false })
  })
})

describe('Stufenaufstieg (02 §5)', () => {
  it('above 100 % is certain, the rest is rolled, the cap applies', () => {
    const r = levelUp(
      { growth: s(0, { hp: 150, str: 40 }), personal: s(10), maxPersonal: s(99, { str: 10 }) },
      // hp remainder 50: roll 30 → +1; str 40: roll 1 → +1, but cap.
      // Only 1 stat rises → minimum gain rerolls 3 times (4 attempts in total).
      scriptedRng([30, 1, 30, 1, 30, 1, 30, 1]),
    )
    expect(r.gains.hp).toBe(2)
    expect(r.gains.str).toBe(0)
    expect(r.attempts).toBe(4)
  })

  it('rerolls if fewer than 2 stats rise', () => {
    const growth = s(0, { str: 50, spd: 50 })
    // Attempt 1: str 99 (no), spd 99 (no) → attempt 2: str 10 (yes), spd 10 (yes)
    const r = levelUp({ growth, personal: s(5), maxPersonal: s(99) }, scriptedRng([99, 99, 10, 10]))
    expect(r.attempts).toBe(2)
    expect(r.gains.str + r.gains.spd).toBe(2)
  })

  it('expected value for balance', () => {
    expect(expectedStats(s(5), s(40), 10).str).toBe(9)
  })
})

describe('Erfahrung (02 §7)', () => {
  it('gains follow the level gap: stronger enemies give more, much weaker ones almost nothing', () => {
    expect(expForExchange(10, 10)).toBe(10)
    expect(expForExchange(10, 30)).toBe(30)
    expect(expForExchange(30, 10)).toBe(1)
    expect(expForDefeat(10, 10)).toBe(30)
    expect(expForDefeat(10, 15)).toBe(50)
    expect(expForDefeat(10, 3)).toBe(3)
    expect(expForDefeat(10, 10, 'boss')).toBe(70)
    expect(expForDefeat(10, 10, 'footsoldier')).toBe(25)
    expect(expForDefeat(30, 10)).toBe(1)
  })

  it('each level needs more EXP than the one before; the campaign tunes the curve', () => {
    expect([1, 2, 10, 40].map((l) => expToNext(l))).toEqual([100, 110, 190, 490])
    expect(expToNext(10, { base: 100, step: 0 })).toBe(100)
    expect(applyExp(1, 0, 250)).toEqual({ level: 3, exp: 40, levelsGained: 2, costs: [100, 110] })
    expect(applyExp(98, 0, 99999).level).toBe(99)
  })
})

describe('Ränge (02 §6)', () => {
  it('plus steps between the letters; each step needs more rank EP; letters stay where they were', () => {
    expect(RANKS).toEqual(['E', 'E+', 'D', 'D+', 'C', 'C+', 'B', 'B+', 'A', 'A+', 'S'])
    const steps = RANKS.slice(1).map((r, i) => RANK_THRESHOLDS[r] - RANK_THRESHOLDS[RANKS[i]!])
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1]!)
    expect([RANK_THRESHOLDS.D, RANK_THRESHOLDS.C, RANK_THRESHOLDS.B, RANK_THRESHOLDS.A, RANK_THRESHOLDS.S]).toEqual([20, 50, 100, 170, 260])
  })

  it('a plus step gives +1 hit per plus step reached; it counts as its letter for requirements', () => {
    expect([undefined, 'E', 'E+', 'D', 'C+', 'A+', 'S'].map((r) => rankHitBonus(r as never))).toEqual([0, 0, 1, 1, 3, 5, 5])
    expect(rankAtLeast('D+', 'D')).toBe(true)
    expect(rankAtLeast('D+', 'C')).toBe(false)
  })
})

describe('Bewegung (01 §4)', () => {
  // 5×1 strip: plain, forest, plain, plain, plain
  const grid: MovementGrid = {
    width: 5,
    height: 1,
    costAt: (x, _y, m: MovementType) => (x === 1 ? (({ infantry: 2, cavalry: 3, flier: 1 } as Record<string, number>)[m] ?? 2) : 1),
  }

  it('Wald kostet Reiter mehr als Infanterie, Flieger zahlen 1', () => {
    const start = { x: 0, y: 0 }
    expect(reachableCells(grid, start, 4, 'infantry').get('4,0')).toBe(undefined)
    expect(reachableCells(grid, start, 4, 'infantry').get('3,0')).toBe(4)
    expect(reachableCells(grid, start, 4, 'cavalry').get('3,0')).toBe(undefined)
    expect(reachableCells(grid, start, 4, 'flier').get('4,0')).toBe(4)
  })

  it('enemies block, allies are not a target', () => {
    const occ = { enemies: new Set(['2,0']), allies: new Set(['1,0']) }
    const r = reachableCells(grid, { x: 0, y: 0 }, 5, 'infantry', occ)
    expect([...r.keys()]).toEqual(['0,0'])
  })

  it('attack range from range', () => {
    const cells = attackCells({ width: 5, height: 5 }, ['2,2'], [2, 2])
    expect(cells.size).toBe(8)
    expect(cells.has('2,2')).toBe(false)
  })
})

describe('Am Boden (01 §5)', () => {
  it('countdown runs over 2 phases, carried does not', () => {
    const st = downed(false)
    if (st.kind !== 'countdown') throw new Error()
    const a = tickCountdown(st)
    expect(a.outcome).toBe('still_down')
    expect(tickCountdown(a.state).outcome).toBe('retreat')
    expect(tickCountdown({ ...st, carried: true }).outcome).toBe('still_down')
  })

  it('death checks: 3 failures = death, fumble counts double, hits count', () => {
    const st = downed(true)
    if (st.kind !== 'death_checks') throw new Error()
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
