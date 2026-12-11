import { loadContentFiles } from '@faden/content/contentFiles'
import { describe, expect, it } from 'vitest'
import { calculatorContent } from './content.ts'

describe('calculator content', () => {
  it('loads with the fixture content injected (as the build does)', () => {
    const c = calculatorContent(loadContentFiles())
    expect(c.classes.size).toBeGreaterThan(0)
    expect(c.encounters.size).toBeGreaterThan(0)
  })

  it('keeps the built-in abilities when the injected content has none of its own', () => {
    const c = calculatorContent({ ...loadContentFiles(), abilities: [], combatArts: [] })
    expect(c.abilities.size).toBeGreaterThan(0)
    expect(c.combatArts.size).toBeGreaterThan(0)
  })
})
