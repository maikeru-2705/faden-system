import { describe, expect, it } from 'vitest'
import { ContentError, loadContent, withOwnContent } from './registry.ts'
import { coreWithCharacters } from './dateien.ts'

// Kategorien der SL (E-136)
const core = coreWithCharacters()
const soldier = (core.enemies as Array<{ id: string }>).find((g) => g.id === 'soldat')!
const bram = (core.characters as Array<{ id: string }>).find((f) => f.id === 'bram')!
const categories = [
  { id: 'erben', name: 'Erben', kind: 'character' },
  { id: 'menschen', name: 'Menschen', kind: 'template', color: '#a07040', order: 3 },
]
const load = (enemy: unknown[], characters: unknown[]) => loadContent(withOwnContent(core, { categories: categories, enemies: enemy, characters: characters }))
const problemList = (f: () => unknown) => {
  try {
    f()
    return []
  } catch (err) {
    if (err instanceof ContentError) return err.problems
    throw err
  }
}

describe('Kategorien (E-136)', () => {
  it('werden geladen, mit Standardfarbe und -reihenfolge', () => {
    const c = load([{ ...soldier, category: 'menschen' }], [{ ...bram, category: 'erben' }])
    expect(c.categories.get('erben')).toMatchObject({ name: 'Erben', kind: 'character', color: '#8a8f98', order: 0 })
    expect(c.enemies.get('soldat')!.category).toBe('menschen')
    expect(c.characters.get('bram')!.category).toBe('erben')
  })

  it('Kategorie muss es geben und zur Art passen', () => {
    expect(problemList(() => load([{ ...soldier, category: 'doesnotexist' }], []))).toContain('Gegner soldat: Kategorie doesnotexist gibt es nicht')
    expect(problemList(() => load([{ ...soldier, category: 'erben' }], []))).toContain('Gegner soldat: Kategorie Erben ist für Figuren')
    expect(problemList(() => load([], [{ ...bram, category: 'menschen' }]))).toContain('Figur bram: Kategorie Menschen ist für Gegnervorlagen')
  })

  it('Farbe muss #rrggbb sein', () => {
    expect(() => loadContent(withOwnContent(core, { categories: [{ id: 'x', name: 'X', kind: 'character', color: 'rot' }] }))).toThrow(ContentError)
  })
})

describe('Ohne Inhalte (E-135)', () => {
  it('lädt auch ohne Figuren, Gegner und Kategorien', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { loadCoreContent } = await import('./dateien.ts')
    const c = loadCoreContent(mkdtempSync(join(tmpdir(), 'faden-leer-')))
    expect(c.characters.size).toBe(0)
    expect(c.enemies.size).toBe(0)
    expect(c.categories.size).toBe(0)
    expect(c.classes.size).toBeGreaterThan(0)
  })
})
