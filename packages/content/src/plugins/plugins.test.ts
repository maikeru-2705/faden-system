import { describe, expect, it } from 'vitest'
import { coreData, loadContent, withOwnContent } from '../registry.ts'
import { knownPlugins } from './index.ts'
import { STARTER_DIR, loadContentFiles } from '../contentFiles.ts'
import { ContentError } from '../registry.ts'

const LORE_TAGS = ['written', 'hollow', 'broken', 'silence', 'torpid']

describe('Rule packs', () => {
  it('the core alone loads and carries none of Faden: no lore enemies, lore tags, torpor or lore terrain', () => {
    const c = loadContent(withOwnContent(coreData(), {}))
    expect(c.packs).toEqual([])
    const text = JSON.stringify([...c.classes.values(), ...c.weapons.values(), ...c.items.values(), ...c.terrain.values(), ...c.abilities.values()])
    for (const tag of LORE_TAGS) expect(text).not.toContain(`"${tag}"`)
    expect(text).not.toContain('torpor')
    const creation = JSON.stringify([...c.skills.values(), ...c.origins.values(), ...c.backgrounds.values()])
    for (const word of ['Elyndra', 'Durnmark', 'Saumbrück', 'Flamme']) expect(creation).not.toContain(word)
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
    expect(c.classes.get('erste_stimme')).toMatchObject({ name: 'Erste Stimme', abilities: ['lied_der_ersten'] })
    expect(c.weapons.get('ewige_flamme')).toMatchObject({ name: 'Ewige Flamme', effectiveAgainst: ['hollow'] })
    expect(c.abilities.get('drehbuch_kennt_dich')?.name).toBe('Das Drehbuch kennt dich')
  })

  it('character creation: generic origins in the core; the Faden pack replaces them with Elyndra and Durnmark', () => {
    const core = loadContent(withOwnContent(coreData(), {}))
    expect([...core.origins.keys()]).toEqual(['stadt', 'wildnis', 'grenzland', 'fahrend'])
    expect(core.skills.has('lore_wunsch')).toBe(false)
    const faden = loadContent(withOwnContent(coreData(['faden']), {}))
    expect([...faden.origins.keys()]).toEqual(['wunsch', 'wille'])
    expect(faden.skills.get('lore_wille')?.name).toBe('Lore (Wille)')
    expect(faden.backgrounds.get('flammenhueter')).toBeDefined()
    expect(faden.backgrounds.get('strassenkind')?.description).toContain('Saumbrück')
  })

  it('unknown and repeated pack ids are left out', () => {
    expect(knownPlugins(['faden', 'gibt_es_nicht', 'faden'])).toEqual(['faden'])
    expect(loadContent(withOwnContent(coreData(['gibt_es_nicht']), {})).packs).toEqual([])
  })

  it('enemy families: the core has neutral ones, Faden brings its own, the GM can add more', () => {
    const starter = loadContentFiles(STARTER_DIR)
    const withFamily = (family: string) => ({ ...starter, enemies: starter.enemies.map((g, i) => (i === 0 ? { ...(g as object), family } : g)) })
    const load = (family: string, packs: string[] = [], terms?: object) =>
      loadContent({ ...withOwnContent(coreData(packs), withFamily(family)), ...(terms ? { terms } : {}) })
    expect(load('beast').terms.families).toMatchObject({ human: 'Mensch', beast: 'Tier' })
    expect(() => load('written')).toThrow(ContentError)
    expect(load('written', ['faden']).terms.families.written).toBe('Geschriebene')
    expect(load('drache', [], { families: { drache: 'Drachen', 'Böse!': 'x' } }).terms.families).toMatchObject({ drache: 'Drachen' })
    expect(load('drache', [], { families: { drache: 'Drachen', 'Böse!': 'x' } }).terms.families).not.toHaveProperty('Böse!')
  })
})
