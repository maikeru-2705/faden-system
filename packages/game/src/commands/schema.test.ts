import { describe, expect, it } from 'vitest'
import { coreData, loadContent, withOwnContent } from '@faden/content'
import { emptyCreation } from '../characters/rules.ts'

const core = loadContent(withOwnContent(coreData(), {}))
import { parseCommand } from './schema.ts'

describe('parseCommand', () => {
  it.each([
    { type: 'move', id: 'figur:bram', x: 4, y: 9 },
    { type: 'end_phase' },
    { type: 'encounter_outcome', kind: null },
    { type: 'assign', character: 'bram', player: null },
    { type: 'gm_unit', id: 'figur:bram', patch: { downed: null, hp: 1 } },
    { type: 'gm_unit', id: 'g1', patch: { downed: { kind: 'countdown', remaining: 2, carried: false } } },
    { type: 'check', who: 'bram', value: 'str', number: 40, difficulty: 'hard' },
    { type: 'place_marker', template: 'geschriebener_soldat', level: 3, x: 1, y: 2 },
    { type: 'place_marker', character: 'nima', x: 1, y: 2 },
    { type: 'training', character: 'bram', kind: 'cavalry', amount: 10 },
    { type: 'submit_character', creation: emptyCreation(core) },
  ])('accepts $typ', (command) => {
    expect(parseCommand(command)).toEqual({ ok: true, command })
  })

  it.each([
    ['coordinates as text', { type: 'move', id: 'figur:bram', x: '4', y: 9 }],
    ['fractional coordinates', { type: 'move', id: 'figur:bram', x: 4.5, y: 9 }],
    ['a missing field', { type: 'attack', id: 'figur:bram' }],
    ['an unknown difficulty', { type: 'check', who: 'bram', value: 'str', number: 40, difficulty: 'impossible' }],
    ['an unknown patch field', { type: 'gm_unit', id: 'g1', patch: { maxHp: 999 } }],
    ['an over-long chat', { type: 'chat', text: 'x'.repeat(5000) }],
    ['a marker mixing both shapes badly', { type: 'place_marker', x: 1, y: 2 }],
  ])('rejects %s', (_what, command) => {
    expect(parseCommand(command).ok).toBe(false)
  })

  it('rejects unknown and missing command types', () => {
    expect(parseCommand({ type: 'win_all' })).toEqual({ ok: false, error: 'Unbekannter Befehl.' })
    expect(parseCommand(null)).toEqual({ ok: false, error: 'Unbekannter Befehl.' })
    expect(parseCommand('move')).toEqual({ ok: false, error: 'Unbekannter Befehl.' })
  })

  it('drops fields the command does not have', () => {
    expect(parseCommand({ type: 'wait', id: 'g1', extra: 1 })).toEqual({ ok: true, command: { type: 'wait', id: 'g1' } })
  })

  it('names the offending field', () => {
    expect(parseCommand({ type: 'move', id: 'figur:bram', x: '4', y: 9 })).toEqual({ ok: false, error: 'Ungültiger Befehl „move“ (x).' })
  })
})
