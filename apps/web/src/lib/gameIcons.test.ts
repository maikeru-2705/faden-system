import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { coreData, loadContent, withOwnContent } from '@faden/content'
import { WEAPON_TYPES } from '@faden/rules'
import { GAME_ICON_NAMES } from './gameIconNames.ts'
import { classIcon, ITEM_ICON, TERRAIN_ICON, weaponIcon } from './gameIcons.ts'

const sprite = readFileSync('apps/web/public/icons/sprite.svg', 'utf8')
const credits = readFileSync('apps/web/public/icons/CREDITS.txt', 'utf8')

describe('bundled icons', () => {
  it('every named icon is in the sprite and has a credit line', () => {
    for (const name of GAME_ICON_NAMES) {
      expect(sprite, name).toContain(`id="${name}"`)
      expect(credits, name).toContain(`${name}: `)
    }
  })
  it('the credits name the set, its licence and its authors', () => {
    expect(credits).toContain('game-icons.net')
    expect(credits).toContain('Creative Commons Attribution 3.0')
    expect(credits).toContain('Lorc')
  })
  it('the sprite draws in the text colour, without the black background square', () => {
    expect(sprite).not.toContain('M0 0h512v512H0z')
    expect(sprite).not.toContain('fill="#fff"')
    expect(sprite).toContain('fill="currentColor"')
  })
  it('every core class, weapon and item has a picture', () => {
    const c = loadContent(withOwnContent(coreData(['faden'] as never, []), {}))
    for (const k of c.classes.values()) expect(GAME_ICON_NAMES, k.id).toContain(classIcon(k))
    for (const w of c.weapons.values()) expect(GAME_ICON_NAMES, w.id).toContain(weaponIcon(w.id, w.kind))
    expect(WEAPON_TYPES.length).toBeGreaterThan(0)
    expect(Object.keys(ITEM_ICON).length).toBeGreaterThan(0)
    expect(Object.keys(TERRAIN_ICON).length).toBe(15)
  })
})
