/**
 * Content (maps, encounters, scenes, custom abilities, characters, enemies, categories).
 * Since E-141 they live in the database (`data/faden.db`), no longer in the repo. What remains here is what Node needs:
 * reading a folder in the old format (one JSON file per ID, for the one-time move and the test data)
 * and the test data for tests. Node only – the browser gets everything from the server.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { coreData, loadContent, withOwnContent, type Content, type RawContent } from './registry.ts'
import { upcastContent } from './migrations/index.ts'

/**
 * Test data (E-141): the content of the one-shot that the tests work with. The platform does not load it;
 * it starts empty or with whatever is in the database.
 */
export const FIXTURES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures')
/** Content of the fantasy starter a new campaign can begin with. */
export const STARTER_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../starters/fantasy')

/** Classes first: an own class may be needed by abilities' users (characters, enemies) further down. */
export const CONTENT_KINDS = [
  'classes',
  'maps',
  'encounters',
  'scenes',
  'abilities',
  'combatArts',
  'weapons',
  'items',
  'characters',
  'enemies',
  'categories',
] as const
export type ContentKind = (typeof CONTENT_KINDS)[number]

/** Folder names before the English rename; such a folder holds content in the old (German) format. */
export const LEGACY_KIND_DIRS: Record<ContentKind, string> = {
  classes: 'klassen',
  maps: 'karten',
  encounters: 'begegnungen',
  scenes: 'szenen',
  abilities: 'faehigkeiten',
  combatArts: 'kampfkuenste',
  weapons: 'waffen',
  items: 'gegenstaende',
  characters: 'figuren',
  enemies: 'gegner',
  categories: 'kategorien',
}

/** Allowed IDs (a–z, 0–9, _), also part of image keys. */
export const ID_PATTERN = /^[a-z0-9_]{1,60}$/

export interface ContentFiles {
  /** The GM's classes: a changed built-in class (same ID) or a new one (`eigen_…`). */
  classes: unknown[]
  maps: unknown[]
  encounters: unknown[]
  scenes: unknown[]
  /** Custom abilities and combat arts (E-114), in addition to the built-in ones. */
  abilities: unknown[]
  combatArts: unknown[]
  /** Custom weapons and items (`eigen_…`), in addition to the built-in ones. */
  weapons: unknown[]
  items: unknown[]
  /** Characters and enemy templates (E-135). */
  characters: unknown[]
  enemies: unknown[]
  /** GM categories (E-136). */
  categories: unknown[]
}

export const emptyContent = (): ContentFiles => ({
  classes: [],
  maps: [],
  encounters: [],
  scenes: [],
  abilities: [],
  combatArts: [],
  weapons: [],
  items: [],
  characters: [],
  enemies: [],
  categories: [],
})

/**
 * Reads a folder with one JSON file per ID (`<kind>/<id>.json`), sorted by ID. The ID in the file must match the
 * file name. Folders with the old German names (`karten/` …) hold the old format and are upgraded.
 */
export function loadContentFiles(folder = FIXTURES_DIR): ContentFiles {
  const read = (kind: ContentKind) => {
    const current = join(folder, kind)
    const legacy = join(folder, LEGACY_KIND_DIRS[kind])
    const dir = existsSync(current) ? current : legacy
    if (!existsSync(dir)) return []
    const upcast = dir === legacy ? upcastContent : <T>(x: T) => x
    return readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => {
        const data = upcast(JSON.parse(readFileSync(join(dir, f), 'utf8'))) as { id?: unknown }
        const expected = f.slice(0, -'.json'.length)
        if (data.id !== expected) throw new Error(`${kind}/${f}: id „${String(data.id)}“ passt nicht zum Dateinamen`)
        return data
      })
  }
  const out = emptyContent()
  for (const kind of CONTENT_KINDS) out[kind] = read(kind)
  return out
}

/** Does this folder contain content in the old format? */
export function hasContent(folder: string): boolean {
  return CONTENT_KINDS.some((kind) =>
    [kind, LEGACY_KIND_DIRS[kind]].some((name) => existsSync(join(folder, name)) && readdirSync(join(folder, name)).some((f) => f.endsWith('.json'))),
  )
}

/**
 * Rules data plus characters, enemy templates and categories of the test data (E-135), without maps, encounters and scenes.
 * For tests that bring their own maps but need the heirs and enemies of the one-shot.
 */
export function coreWithCharacters(folder = FIXTURES_DIR, packs = packsOf(folder)): RawContent {
  const { characters, enemies: enemy, categories } = loadContentFiles(folder)
  return { ...coreData(packs), characters, enemies: enemy, categories }
}

/** Core data + content of a folder (default: test data), validated. */
export function loadCoreContent(folder = FIXTURES_DIR, packs = packsOf(folder)): Content {
  return loadContent(withOwnContent(coreData(packs), loadContentFiles(folder)))
}

/** The test data is Faden's one-shot and needs the Faden rule pack; other folders (starters) use the core alone. */
export const packsOf = (folder: string): string[] => (folder === FIXTURES_DIR ? ['faden'] : [])
