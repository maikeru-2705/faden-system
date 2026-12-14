import { describe, expect, it } from 'vitest'
import { CharacterSchema, ClassSchema, WeaponSchema, type CharClass, type WeaponDef } from './schemas.ts'
import { classCap, defaultWeapon } from './units.ts'

const cls = (extra: object = {}): CharClass =>
  ClassSchema.parse({
    id: 'k',
    name: 'K',
    level: 'specialist',
    role: '',
    movementType: 'infantry',
    mov: 5,
    weapons: { main: ['white_magic', 'black_magic'] },
    description: '',
    ...extra,
  })

describe('class caps', () => {
  it('are the guide value of the tier plus the class deviation', () => {
    expect(classCap(cls(), 'str')).toBe(35)
    expect(classCap(cls(), 'hp')).toBe(70)
    expect(classCap(cls({ caps: { str: -5, hp: 4 } }), 'str')).toBe(30)
    expect(classCap(cls({ caps: { str: -5, hp: 4 } }), 'hp')).toBe(74)
  })
})

describe('default weapon', () => {
  const spell = (id: string, kind: string, mt: number, rank = 'E'): WeaponDef =>
    WeaponSchema.parse({ id, name: id, kind, mt, hit: 90, crit: 0, wt: 1, uses: 20, rank, range: [1, 2], damageType: 'magical', spell: true, description: '' })
  const c = {
    classes: new Map([['k', cls()]]),
    weapons: new Map(
      [spell('funke', 'white_magic', 3), spell('lichtstrahl', 'white_magic', 9, 'D'), spell('glut', 'black_magic', 12, 'D'), spell('heilung', 'staff', 10)].map(
        (w) => [w.id, w],
      ),
    ),
  }
  const caster = { ranks: { white_magic: 'D', black_magic: 'D' }, path: ['k'], inventory: [] as string[] } as unknown as Parameters<typeof defaultWeapon>[1]

  it('without a weapon in the inventory: the strongest attack spell, not the last magic type', () => {
    expect(defaultWeapon(c, caster)).toBe('glut')
  })

  it('a weapon in the inventory or a chosen weapon still comes first', () => {
    expect(defaultWeapon(c, { ...caster, inventory: ['funke'] })).toBe('funke')
    expect(defaultWeapon(c, { ...caster, weapon: 'lichtstrahl' })).toBe('lichtstrahl')
  })
})

describe('content IDs', () => {
  it('are at most 60 characters, like image keys', () => {
    const name = (id: string) => CharacterSchema.shape.id.safeParse(id).success
    expect(name('a'.repeat(60))).toBe(true)
    expect(name('a'.repeat(61))).toBe(false)
  })
})
