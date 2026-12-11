import { describe, expect, it } from 'vitest'
import { ContentError, loadContent, withOwnContent } from './registry.ts'
import { coreWithCharacters } from './dateien.ts'

// Kategorien der SL (E-136)
const core = coreWithCharacters()
const soldier = (core.gegner as Array<{ id: string }>).find((g) => g.id === 'soldat')!
const bram = (core.figuren as Array<{ id: string }>).find((f) => f.id === 'bram')!
const categories = [
  { id: 'erben', name: 'Erben', art: 'figur' },
  { id: 'menschen', name: 'Menschen', art: 'vorlage', farbe: '#a07040', reihenfolge: 3 },
]
const load = (enemy: unknown[], characters: unknown[]) => loadContent(withOwnContent(core, { kategorien: categories, gegner: enemy, figuren: characters }))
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
    const c = load([{ ...soldier, kategorie: 'menschen' }], [{ ...bram, kategorie: 'erben' }])
    expect(c.kategorien.get('erben')).toMatchObject({ name: 'Erben', art: 'figur', farbe: '#8a8f98', reihenfolge: 0 })
    expect(c.gegner.get('soldat')!.kategorie).toBe('menschen')
    expect(c.figuren.get('bram')!.kategorie).toBe('erben')
  })

  it('Kategorie muss es geben und zur Art passen', () => {
    expect(problemList(() => load([{ ...soldier, kategorie: 'gibtsnicht' }], []))).toContain('Gegner soldat: Kategorie gibtsnicht gibt es nicht')
    expect(problemList(() => load([{ ...soldier, kategorie: 'erben' }], []))).toContain('Gegner soldat: Kategorie Erben ist für Figuren')
    expect(problemList(() => load([], [{ ...bram, kategorie: 'menschen' }]))).toContain('Figur bram: Kategorie Menschen ist für Gegnervorlagen')
  })

  it('Farbe muss #rrggbb sein', () => {
    expect(() => loadContent(withOwnContent(core, { kategorien: [{ id: 'x', name: 'X', art: 'figur', farbe: 'rot' }] }))).toThrow(ContentError)
  })
})

describe('Ohne Inhalte (E-135)', () => {
  it('lädt auch ohne Figuren, Gegner und Kategorien', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { loadCoreContent } = await import('./dateien.ts')
    const c = loadCoreContent(mkdtempSync(join(tmpdir(), 'faden-leer-')))
    expect(c.figuren.size).toBe(0)
    expect(c.gegner.size).toBe(0)
    expect(c.kategorien.size).toBe(0)
    expect(c.klassen.size).toBeGreaterThan(0)
  })
})
