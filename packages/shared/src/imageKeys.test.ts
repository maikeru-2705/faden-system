import { describe, expect, it } from 'vitest'
import { CAMPAIGN_COVER_KEY, UPLOAD_KEY, imageCharacter, isUnitImageKey, unitImageKey } from './imageKeys.ts'

describe('image keys', () => {
  it('portraits, close-ups and dialogue crops of a character name that character', () => {
    expect(['figur_ysolde', 'krit_figur_ysolde', 'gespraech_figur_ysolde'].map(imageCharacter)).toEqual(['ysolde', 'ysolde', 'ysolde'])
    expect(['gegner_soldat', 'karte_x', 'szene_x', 'figur_', 'figur_Ysolde', 'xfigur_a'].map(imageCharacter)).toEqual([null, null, null, null, null, null])
  })
  it('unit images are characters and enemy templates', () => {
    expect(isUnitImageKey('krit_gegner_soldat')).toBe(true)
    expect(isUnitImageKey('karte_hoehle')).toBe(false)
    expect(unitImageKey({ kind: 'enemy', template: 'soldat' })).toBe('gegner_soldat')
  })
  it('dialogue crops cannot be uploaded as files', () => {
    expect(UPLOAD_KEY.test('krit_figur_ysolde')).toBe(true)
    expect(UPLOAD_KEY.test('gespraech_figur_ysolde')).toBe(false)
  })
})

describe('campaign cover key', () => {
  it('can be uploaded, as exactly this key', () => {
    expect(UPLOAD_KEY.test(CAMPAIGN_COVER_KEY)).toBe(true)
    expect(UPLOAD_KEY.test(`${CAMPAIGN_COVER_KEY}_x`)).toBe(false)
  })
})
