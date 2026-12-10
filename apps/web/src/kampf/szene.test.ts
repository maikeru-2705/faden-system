import { describe, expect, it } from 'vitest'
import type { EinheitState, Spielstand } from '@faden/game'
import { szeneAus } from './Kampfszene.tsx'

const einheit = (id: string, seite: 'spieler' | 'gegner'): EinheitState =>
  ({
    id,
    name: id,
    kuerzel: id.slice(0, 2),
    seite,
    hp: 20,
    maxHp: 30,
    waffe: 'eisenschwert',
    quelle: seite === 'spieler' ? { kind: 'figur', id } : { kind: 'gegner', vorlage: id },
  }) as unknown as EinheitState

const stand = (phase: 'spieler' | 'gegner') =>
  ({ phase, einheiten: { held: einheit('held', 'spieler'), feind: einheit('feind', 'gegner') } }) as unknown as Spielstand
const kampf = (angreifer: string, verteidiger: string) =>
  ({
    typ: 'kampf',
    angreifer,
    verteidiger,
    waffe: 'eisenschwert',
    schlaege: [{ by: 'attacker', hit: true, crit: false, damage: 5, targetHpAfter: 20, followUp: false, procs: [] }],
  }) as never

describe('Kampfszene: Seiten (E-91)', () => {
  it('Spielerphase: Verbündete links, ihr Schlag geht von links aus', () => {
    const s = szeneAus(kampf('held', 'feind'), 1, stand('spieler'), {})!
    expect(s.links.seite).toBe('spieler')
    expect(s.rechts.seite).toBe('gegner')
    expect(s.schlaege[0]!.von).toBe('links')
  })
  it('Gegnerphase: Gegner links', () => {
    const s = szeneAus(kampf('feind', 'held'), 1, stand('gegner'), {})!
    expect(s.links.seite).toBe('gegner')
    expect(s.schlaege[0]!.von).toBe('links')
  })
})
