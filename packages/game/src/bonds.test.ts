import { describe, expect, it } from 'vitest'
import { bondBonus, bondKey, bondRank, roundGrowth, BOND_BONUS, emptyState, apply, type GameState, type UnitState } from './index.ts'

const unit = (id: string, character: string, x: number, y: number, over: Partial<UnitState> = {}) =>
  ({ id, name: id, side: 'player', active: true, downed: null, x, y, source: { kind: 'character', id: character }, ...over }) as unknown as UnitState
const field = (units: UnitState[], bonds: Record<string, number> = {}): GameState => ({
  ...emptyState(),
  units: Object.fromEntries(units.map((u) => [u.id, u])),
  bonds,
})

describe('bond ranks', () => {
  it('start at 10, 25 and 45 points', () => {
    expect([0, 9, 10, 24, 25, 44, 45, 99].map(bondRank)).toEqual([null, null, 'C', 'C', 'B', 'B', 'A', 'A'])
  })
})

describe('adjacency bonus', () => {
  const bonds = { [bondKey('kael', 'mira')]: 25 }
  it('both neighbours get the bonus of the rank; farther away or without a bond nothing', () => {
    const s = field([unit('u1', 'kael', 3, 3), unit('u2', 'mira', 4, 4), unit('u3', 'otto', 3, 4)], bonds)
    expect(bondBonus(s, 'u1')).toEqual(BOND_BONUS.B)
    expect(bondBonus(s, 'u2')).toEqual(BOND_BONUS.B)
    expect(bondBonus(s, 'u3')).toEqual({})
    expect(bondBonus(field([unit('u1', 'kael', 3, 3), unit('u2', 'mira', 5, 3)], bonds), 'u1')).toEqual({})
  })
  it('the best neighbour counts, not the sum; a downed ally gives nothing', () => {
    const s = field([unit('u1', 'kael', 3, 3), unit('u2', 'mira', 4, 3), unit('u3', 'otto', 2, 3)], { ...bonds, [bondKey('kael', 'otto')]: 50 })
    expect(bondBonus(s, 'u1')).toEqual(BOND_BONUS.A)
    const down = field([unit('u1', 'kael', 3, 3), unit('u2', 'mira', 4, 3, { downed: { kind: 'death_checks' } as never })], bonds)
    expect(bondBonus(down, 'u1')).toEqual({})
  })
})

describe('growth', () => {
  it('each round: +1 for pairs within two tiles, and the rank is noted when it is reached', () => {
    const s = field([unit('u1', 'kael', 3, 3), unit('u2', 'mira', 5, 5), unit('u3', 'otto', 9, 9)], { [bondKey('kael', 'mira')]: 9 })
    const events = roundGrowth(s)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'bond/grown', points: 1, rank: 'C' })
    expect(apply(s, events[0]!).bonds![bondKey('kael', 'mira')]).toBe(10)
  })
})
