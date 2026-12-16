import { describe, expect, it } from 'vitest'
import { buildTree, foldersAbove } from './vaultTree.ts'
import { searchNotes } from './contentSearch.ts'
import type { VaultEntry } from './vaultFs.ts'

const note = (path: string): VaultEntry => ({ path, name: path.split('/').pop()!, kind: 'note' })

describe('buildTree', () => {
  it('nests folders, counts notes below, and sorts folders and notes naturally', () => {
    const tree = buildTree(['b.md', 'Orte/Stadt/Tor.md', 'Orte/Hafen.md', 'Figuren/Nima 10.md', 'Figuren/Nima 2.md', 'a.md'].map(note))
    expect(tree.count).toBe(6)
    expect(tree.folders.map((f) => [f.name, f.count])).toEqual([
      ['Figuren', 2],
      ['Orte', 2],
    ])
    expect(tree.notes.map((n) => n.name)).toEqual(['a.md', 'b.md'])
    expect(tree.folders[0]!.notes.map((n) => n.name)).toEqual(['Nima 2.md', 'Nima 10.md'])
    const orte = tree.folders[1]!
    expect(orte.folders[0]).toMatchObject({ name: 'Stadt', path: 'Orte/Stadt', count: 1 })
  })
  it('lists the folders above a note', () => {
    expect(foldersAbove('A/B/n.md')).toEqual(['A', 'A/B'])
    expect(foldersAbove('n.md')).toEqual([])
  })
})

describe('searchNotes', () => {
  const notes = ['Orte/Hafen.md', 'Figuren/Nima.md', 'Figuren/Ruk.md'].map(note)
  const texts = new Map([
    ['Orte/Hafen.md', 'Der Hafen liegt am Meer. Nima kauft hier Seile.'],
    ['Figuren/Nima.md', 'Eine Händlerin.'],
    ['Figuren/Ruk.md', 'Ruk hasst den Hafen.'],
  ])
  it('finds by name and by content, names first, with a snippet for content hits', () => {
    const hits = searchNotes(notes, 'nima', texts)
    expect(hits.map((h) => h.entry.path)).toEqual(['Figuren/Nima.md', 'Orte/Hafen.md'])
    expect(hits[0]!.snippet).toBeNull()
    expect(hits[1]!.snippet).toContain('Nima kauft')
  })
  it('needs every word, in the path or the text, ignoring case', () => {
    expect(searchNotes(notes, 'HAFEN seile', texts).map((h) => h.entry.path)).toEqual(['Orte/Hafen.md'])
    expect(searchNotes(notes, 'hafen figuren', texts).map((h) => h.entry.path)).toEqual(['Figuren/Ruk.md'])
    expect(searchNotes(notes, 'drache', texts)).toEqual([])
  })
  it('an empty query lists everything', () => {
    expect(searchNotes(notes, '  ', texts)).toHaveLength(3)
  })
})
