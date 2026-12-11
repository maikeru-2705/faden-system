import { loadContentFiles } from '@faden/content/dateien'
import { describe, expect, it } from 'vitest'
import { calculatorContent } from './content.ts'

describe('calculator content', () => {
  it('loads with the fixture content injected (as the build does)', () => {
    const c = calculatorContent(loadContentFiles())
    expect(c.klassen.size).toBeGreaterThan(0)
    expect(c.begegnungen.size).toBeGreaterThan(0)
  })

  it('keeps the built-in abilities when the injected content has none of its own', () => {
    const c = calculatorContent({ ...loadContentFiles(), faehigkeiten: [], kampfkuenste: [] })
    expect(c.faehigkeiten.size).toBeGreaterThan(0)
    expect(c.kampfkuenste.size).toBeGreaterThan(0)
  })
})
