import { describe, expect, it } from 'vitest'
import { validateCritAnimations } from './kritAnimationen.ts'

describe('Krit-Presets prüfen', () => {
  it('übernimmt die Lage des Waffenbilds und begrenzt sie', () => {
    const p = validateCritAnimations({
      typen: { schwert: { stil: 'schlag', bildId: 'waffe-1', bildLage: { drehung: 400, x: 12.4, y: -5, groesse: 10 } } },
      waffen: {},
    })
    expect('animationen' in p && p.animationen.typen.schwert).toEqual({
      stil: 'schlag',
      bildId: 'waffe-1',
      bildLage: { drehung: 180, x: 12, y: -5, groesse: 30 },
    })
  })
  it('ergänzt fehlende Werte und lehnt Unsinn ab', () => {
    const p = validateCritAnimations({ typen: {}, waffen: { bronzeschwert: { stil: 'stoss', bildLage: { drehung: 90 } } } })
    expect('animationen' in p && p.animationen.waffen.bronzeschwert?.bildLage).toEqual({ drehung: 90, x: 0, y: 0, groesse: 100 })
    expect(validateCritAnimations({ typen: { axt: { stil: 'schlag', bildLage: { x: 'weit' } } }, waffen: {} })).toHaveProperty('fehler')
  })
})
