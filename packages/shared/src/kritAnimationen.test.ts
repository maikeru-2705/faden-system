import { describe, expect, it } from 'vitest'
import { validateCritAnimations } from './kritAnimationen.ts'

describe('validates crit presets', () => {
  it('takes over the position of the weapon image and clamps it', () => {
    const p = validateCritAnimations({
      types: { sword: { style: 'slash', imageId: 'waffe-1', imagePlacement: { rotation: 400, x: 12.4, y: -5, size: 10 } } },
      weapons: {},
    })
    expect('animations' in p && p.animations.types.sword).toEqual({
      style: 'slash',
      imageId: 'waffe-1',
      imagePlacement: { rotation: 180, x: 12, y: -5, size: 30 },
    })
  })
  it('fills in missing values and rejects nonsense', () => {
    const p = validateCritAnimations({ types: {}, weapons: { bronzeschwert: { style: 'thrust', imagePlacement: { rotation: 90 } } } })
    expect('animations' in p && p.animations.weapons.bronzeschwert?.imagePlacement).toEqual({ rotation: 90, x: 0, y: 0, size: 100 })
    expect(validateCritAnimations({ types: { axe: { style: 'slash', imagePlacement: { x: 'weit' } } }, weapons: {} })).toHaveProperty('error')
  })
})
