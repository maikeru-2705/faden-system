import { describe, expect, it } from 'vitest'
import type { UnitState, GameState } from '@faden/game'
import { sceneOff } from './CombatScene.tsx'

const unit = (id: string, side: 'player' | 'enemy'): UnitState =>
  ({
    id,
    name: id,
    abbreviation: id.slice(0, 2),
    side: side,
    hp: 20,
    maxHp: 30,
    weapon: 'eisenschwert',
    source: side === 'player' ? { kind: 'character', id } : { kind: 'enemy', template: id },
  }) as unknown as UnitState

const gameState = (phase: 'player' | 'enemy') => ({ phase, units: { hero: unit('hero', 'player'), foe: unit('foe', 'enemy') } }) as unknown as GameState
const combat = (attacker: string, defender: string) =>
  ({
    type: 'combat',
    attacker: attacker,
    defender: defender,
    weapon: 'eisenschwert',
    strikes: [{ by: 'attacker', hit: true, crit: false, damage: 5, targetHpAfter: 20, followUp: false, procs: [] }],
  }) as never

describe('combat scene: sides (E-91)', () => {
  it('player phase: allies on the left, their strike comes from the left', () => {
    const s = sceneOff(combat('hero', 'foe'), 1, gameState('player'), {})!
    expect(s.left.side).toBe('player')
    expect(s.right.side).toBe('enemy')
    expect(s.strikes[0]!.from).toBe('left')
  })
  it('enemy phase: enemies on the left', () => {
    const s = sceneOff(combat('foe', 'hero'), 1, gameState('enemy'), {})!
    expect(s.left.side).toBe('enemy')
    expect(s.strikes[0]!.from).toBe('left')
  })
})
