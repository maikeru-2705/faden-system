import { describe, expect, it } from 'vitest'
import type { UnitState, GameState } from '@faden/game'
import { sceneOff } from './Kampfszene.tsx'

const unit = (id: string, side: 'spieler' | 'gegner'): UnitState =>
  ({
    id,
    name: id,
    kuerzel: id.slice(0, 2),
    seite: side,
    hp: 20,
    maxHp: 30,
    waffe: 'eisenschwert',
    quelle: side === 'spieler' ? { kind: 'figur', id } : { kind: 'gegner', vorlage: id },
  }) as unknown as UnitState

const gameState = (phase: 'spieler' | 'gegner') =>
  ({ phase, einheiten: { held: unit('held', 'spieler'), feind: unit('feind', 'gegner') } }) as unknown as GameState
const combat = (attacker: string, defender: string) =>
  ({
    typ: 'kampf',
    angreifer: attacker,
    verteidiger: defender,
    waffe: 'eisenschwert',
    schlaege: [{ by: 'attacker', hit: true, crit: false, damage: 5, targetHpAfter: 20, followUp: false, procs: [] }],
  }) as never

describe('Kampfszene: Seiten (E-91)', () => {
  it('Spielerphase: Verbündete links, ihr Schlag geht von links aus', () => {
    const s = sceneOff(combat('held', 'feind'), 1, gameState('spieler'), {})!
    expect(s.links.seite).toBe('spieler')
    expect(s.rechts.seite).toBe('gegner')
    expect(s.schlaege[0]!.von).toBe('links')
  })
  it('Gegnerphase: Gegner links', () => {
    const s = sceneOff(combat('feind', 'held'), 1, gameState('gegner'), {})!
    expect(s.links.seite).toBe('gegner')
    expect(s.schlaege[0]!.von).toBe('links')
  })
})
