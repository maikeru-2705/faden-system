import { describe, expect, it } from 'vitest'
import { emptyCreation } from './figuren.ts'
import { parseCommand } from './commandSchema.ts'

describe('parseCommand', () => {
  it.each([
    { typ: 'bewegen', id: 'figur:bram', x: 4, y: 9 },
    { typ: 'phase_beenden' },
    { typ: 'begegnung_ausgang', art: null },
    { typ: 'zuteilen', figur: 'bram', spieler: null },
    { typ: 'sl_einheit', id: 'figur:bram', patch: { amBoden: null, hp: 1 } },
    { typ: 'sl_einheit', id: 'g1', patch: { amBoden: { kind: 'countdown', remaining: 2, carried: false } } },
    { typ: 'probe', wer: 'bram', wert: 'str', zahl: 40, schwierigkeit: 'schwer' },
    { typ: 'marke_setzen', vorlage: 'geschriebener_soldat', stufe: 3, x: 1, y: 2 },
    { typ: 'marke_setzen', figur: 'nima', x: 1, y: 2 },
    { typ: 'training', figur: 'bram', art: 'beritten', menge: 10 },
    { typ: 'figur_einreichen', erschaffung: emptyCreation() },
  ])('accepts $typ', (command) => {
    expect(parseCommand(command)).toEqual({ ok: true, befehl: command })
  })

  it.each([
    ['coordinates as text', { typ: 'bewegen', id: 'figur:bram', x: '4', y: 9 }],
    ['fractional coordinates', { typ: 'bewegen', id: 'figur:bram', x: 4.5, y: 9 }],
    ['a missing field', { typ: 'angreifen', id: 'figur:bram' }],
    ['an unknown difficulty', { typ: 'probe', wer: 'bram', wert: 'str', zahl: 40, schwierigkeit: 'unmoeglich' }],
    ['an unknown patch field', { typ: 'sl_einheit', id: 'g1', patch: { maxHp: 999 } }],
    ['an over-long chat', { typ: 'chat', text: 'x'.repeat(5000) }],
    ['a marker mixing both shapes badly', { typ: 'marke_setzen', x: 1, y: 2 }],
  ])('rejects %s', (_what, command) => {
    expect(parseCommand(command).ok).toBe(false)
  })

  it('rejects unknown and missing command types', () => {
    expect(parseCommand({ typ: 'alles_gewinnen' })).toEqual({ ok: false, fehler: 'Unbekannter Befehl.' })
    expect(parseCommand(null)).toEqual({ ok: false, fehler: 'Unbekannter Befehl.' })
    expect(parseCommand('bewegen')).toEqual({ ok: false, fehler: 'Unbekannter Befehl.' })
  })

  it('drops fields the command does not have', () => {
    expect(parseCommand({ typ: 'warten', id: 'g1', extra: 1 })).toEqual({ ok: true, befehl: { typ: 'warten', id: 'g1' } })
  })

  it('names the offending field', () => {
    expect(parseCommand({ typ: 'bewegen', id: 'figur:bram', x: '4', y: 9 })).toEqual({ ok: false, fehler: 'Ungültiger Befehl „bewegen“ (x).' })
  })
})
