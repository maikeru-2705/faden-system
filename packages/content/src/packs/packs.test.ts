import { describe, expect, it } from 'vitest'
import { coreData, loadContent, withOwnContent } from '../registry.ts'
import { knownPacks } from './index.ts'

const LORE_TAGS = ['written', 'hollow', 'broken', 'silence', 'torpid']

describe('Rule packs', () => {
  it('the core alone loads and carries none of Faden: no lore enemies, lore tags, torpor or lore terrain', () => {
    const c = loadContent(withOwnContent(coreData(), {}))
    expect(c.packs).toEqual([])
    const text = JSON.stringify([...c.classes.values(), ...c.weapons.values(), ...c.items.values(), ...c.terrain.values(), ...c.abilities.values()])
    for (const tag of LORE_TAGS) expect(text).not.toContain(`"${tag}"`)
    expect(text).not.toContain('torpor')
    expect([...c.abilities.values()].filter((a) => a.source === 'lore')).toEqual([])
    expect([...c.terrain.values()].filter((t) => t.category === 'lore')).toEqual([])
    expect(c.classes.get('wunschlehrling')?.name).toBe('Lichtlehrling')
  })

  it('the Faden pack adds its entries and gives core entries their Faden names and lore tags back', () => {
    const c = loadContent(withOwnContent(coreData(['faden']), {}))
    expect(c.packs).toEqual(['faden'])
    expect(c.classes.get('lore_herold')).toBeDefined()
    expect(c.terrain.get('stillstaub')).toBeDefined()
    expect(c.items.get('glutwasser')).toBeDefined()
    expect(c.classes.get('wunschlehrling')?.name).toBe('Wunschlehrling')
    expect(c.classes.get('erste_stimme')).toMatchObject({ name: 'Erste Stimme', ability: 'lied_der_ersten' })
    expect(c.weapons.get('ewige_flamme')).toMatchObject({ name: 'Ewige Flamme', effectiveAgainst: ['hollow'] })
    expect(c.abilities.get('drehbuch_kennt_dich')?.name).toBe('Das Drehbuch kennt dich')
  })

  it('unknown and repeated pack ids are left out', () => {
    expect(knownPacks(['faden', 'gibt_es_nicht', 'faden'])).toEqual(['faden'])
    expect(loadContent(withOwnContent(coreData(['gibt_es_nicht']), {})).packs).toEqual([])
  })
})
