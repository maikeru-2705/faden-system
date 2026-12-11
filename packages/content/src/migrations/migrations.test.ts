import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FIXTURES_DIR, LEGACY_KIND_DIRS, loadContentFiles, type ContentKind } from '../contentFiles.ts'
import { upcastContent, upcastContentKind, upcastJson } from './index.ts'

/** Content in the German data model (version 1), copied from the fixtures before the English rename. */
const V1_DIR = join(dirname(fileURLToPath(import.meta.url)), 'v1')
const KIND_OF_DIR = Object.fromEntries(Object.entries(LEGACY_KIND_DIRS).map(([kind, dir]) => [dir, kind as ContentKind]))
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as unknown

describe('upcasting the German data model (version 1)', () => {
  const files = readdirSync(V1_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(V1_DIR, d.name)).map((f) => [d.name, f] as const))

  it('has German samples of every stored kind that the fixtures use', () => {
    expect(new Set(files.map(([dir]) => dir))).toEqual(new Set(['karten', 'begegnungen', 'figuren', 'gegner', 'kategorien']))
  })

  it.each(files)('%s/%s becomes the English fixture', (dir, file) => {
    const kind = KIND_OF_DIR[dir]!
    expect(upcastContentKind(dir)).toBe(kind)
    expect(upcastContent(read(join(V1_DIR, dir, file)))).toEqual(read(join(FIXTURES_DIR, kind, file)))
  })

  it('a folder with the old German folder names is read and upcast', () => {
    const legacy = loadContentFiles(V1_DIR)
    const current = loadContentFiles()
    for (const kind of Object.keys(LEGACY_KIND_DIRS) as ContentKind[]) {
      const ids = new Set(legacy[kind].map((x) => (x as { id: string }).id))
      expect(legacy[kind]).toEqual(current[kind].filter((x) => ids.has((x as { id: string }).id)))
    }
  })

  it('values keep their meaning by field: IDs stay, enum values and keys are renamed', () => {
    expect(
      upcastJson({
        typ: 'heilung',
        figur: 'heilung',
        einheiten: [{ seite: 'gegner', zustand: 'kampfbereit' }],
        haltbarkeit: { heilung: 3 },
        anlagen: { wille: 4, wunsch: 5 },
        wiederholen: 'liste',
      }),
    ).toEqual({
      type: 'healing',
      character: 'heilung',
      units: [{ side: 'enemy', status: 'ready' }],
      durability: { heilung: 3 },
      aptitudes: { will: 4, wish: 5 },
      repeat: 'list',
    })
  })
})
