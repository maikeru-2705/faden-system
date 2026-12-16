import { describe, expect, it } from 'vitest'
import type { UnitState } from '@faden/game'
import { turnHint, type TurnHintInput } from './turnHint.ts'

const unit = (id: string, over: Partial<UnitState> = {}) => ({ id, name: `${id} Test`, hasActed: false, hasMoved: false, ...over }) as UnitState
const base = (over: Partial<TurnHintInput> = {}): TurnHintInput => ({
  encounterRunning: true,
  decided: false,
  phase: 'player',
  mine: [unit('ana'), unit('ben')],
  canStillAct: () => true,
  selected: null,
  ...over,
})

describe('turnHint', () => {
  it('says nothing outside a running fight or without own units', () => {
    expect(turnHint(base({ encounterRunning: false }))).toBeNull()
    expect(turnHint(base({ decided: true }))).toBeNull()
    expect(turnHint(base({ mine: [] }))).toBeNull()
  })
  it('enemy phase: nothing to do', () => {
    expect(turnHint(base({ phase: 'enemy' }))).toMatchObject({ yourTurn: false, text: expect.stringContaining('Gegnerphase') })
  })
  it('player phase: pick a figure, then move, then act', () => {
    expect(turnHint(base())).toMatchObject({ yourTurn: true, text: expect.stringContaining('2 können') })
    const a = unit('ana')
    expect(turnHint(base({ selected: a }))!.text).toContain('ziehe ana')
    expect(turnHint(base({ selected: unit('ana', { hasMoved: true }) }))!.text).toContain('Aktion')
  })
  it('a finished or blocked figure does not count; when all are done the player waits', () => {
    expect(turnHint(base({ mine: [unit('ana', { hasActed: true }), unit('ben')] }))!.text).toContain('1 kann')
    expect(turnHint(base({ canStillAct: () => false }))).toMatchObject({ yourTurn: false })
    expect(turnHint(base({ selected: unit('ana', { hasActed: true }), mine: [unit('ana', { hasActed: true }), unit('ben')] }))!.text).toContain('wähle eine')
  })
})
