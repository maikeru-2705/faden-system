/**
 * Inhalte (Karten, Begegnungen, Szenen, eigene Fähigkeiten, Figuren, Gegner, Kategorien).
 * Seit E-141 liegen sie in der Datenbank (`daten/faden.db`), nicht mehr im Repo. Hier bleibt, was Node braucht:
 * einen Ordner im alten Format lesen (eine JSON-Datei je ID, für den einmaligen Umzug und die Testdaten)
 * und die Testdaten für Tests. Nur für Node – der Browser bekommt alles vom Server.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { coreData, loadContent, withOwnContent, type Content, type RawContent } from './registry.ts'
import { upcastContent } from './migrations/index.ts'

/**
 * Testdaten (E-141): die Inhalte des One-Shots, mit denen die Tests rechnen. Die Plattform lädt sie nicht;
 * sie startet leer bzw. mit dem, was in der Datenbank steht.
 */
export const FIXTURES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures')

export const CONTENT_KINDS = ['maps', 'encounters', 'scenes', 'abilities', 'combatArts', 'characters', 'enemies', 'categories'] as const
export type ContentKind = (typeof CONTENT_KINDS)[number]

/** Folder names before the English rename; such a folder holds content in the old (German) format. */
export const LEGACY_KIND_DIRS: Record<ContentKind, string> = {
  maps: 'karten',
  encounters: 'begegnungen',
  scenes: 'szenen',
  abilities: 'faehigkeiten',
  combatArts: 'kampfkuenste',
  characters: 'figuren',
  enemies: 'gegner',
  categories: 'kategorien',
}

/** Erlaubte IDs (a–z, 0–9, _), auch Teil von Bildschlüsseln. */
export const ID_PATTERN = /^[a-z0-9_]{1,60}$/

export interface ContentFiles {
  maps: unknown[]
  encounters: unknown[]
  scenes: unknown[]
  /** Eigene Fähigkeiten und Kampfkünste (E-114), zusätzlich zu den eingebauten. */
  abilities: unknown[]
  combatArts: unknown[]
  /** Figuren und Gegnervorlagen (E-135). */
  characters: unknown[]
  enemies: unknown[]
  /** Kategorien der SL (E-136). */
  categories: unknown[]
}

export const emptyContent = (): ContentFiles => ({
  maps: [],
  encounters: [],
  scenes: [],
  abilities: [],
  combatArts: [],
  characters: [],
  enemies: [],
  categories: [],
})

/**
 * Liest einen Ordner mit einer JSON-Datei je ID (`<art>/<id>.json`), nach ID sortiert. Die ID in der Datei muss zum
 * Dateinamen passen. Ordner mit den alten deutschen Namen (`karten/` …) enthalten das alte Format und werden hochgestuft.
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

/** Gibt es in diesem Ordner Inhalte im alten Format? */
export function hasContent(folder: string): boolean {
  return CONTENT_KINDS.some((kind) =>
    [kind, LEGACY_KIND_DIRS[kind]].some((name) => existsSync(join(folder, name)) && readdirSync(join(folder, name)).some((f) => f.endsWith('.json'))),
  )
}

/**
 * Regeldaten plus Figuren, Gegnervorlagen und Kategorien der Testdaten (E-135), ohne Karten, Begegnungen und Szenen.
 * Für Tests, die eigene Karten mitbringen, aber die Erben und Gegner des One-Shots brauchen.
 */
export function coreWithCharacters(folder = FIXTURES_DIR): RawContent {
  const { characters: characters, enemies: enemy, categories: categories } = loadContentFiles(folder)
  return { ...coreData(), characters: characters, enemies: enemy, categories: categories }
}

/** Kerndaten + Inhalte eines Ordners (Standard: Testdaten), geprüft. */
export function loadCoreContent(folder = FIXTURES_DIR): Content {
  return loadContent(withOwnContent(coreData(), loadContentFiles(folder)))
}
