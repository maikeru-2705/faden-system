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

/**
 * Testdaten (E-141): die Inhalte des One-Shots, mit denen die Tests rechnen. Die Plattform lädt sie nicht;
 * sie startet leer bzw. mit dem, was in der Datenbank steht.
 */
export const FIXTURES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../testdaten')

export const CONTENT_KINDS = ['karten', 'begegnungen', 'szenen', 'faehigkeiten', 'kampfkuenste', 'figuren', 'gegner', 'kategorien'] as const
export type ContentKind = (typeof CONTENT_KINDS)[number]

/** Erlaubte IDs (a–z, 0–9, _), auch Teil von Bildschlüsseln. */
export const ID_PATTERN = /^[a-z0-9_]{1,60}$/

export interface ContentFiles {
  karten: unknown[]
  begegnungen: unknown[]
  szenen: unknown[]
  /** Eigene Fähigkeiten und Kampfkünste (E-114), zusätzlich zu den eingebauten. */
  faehigkeiten: unknown[]
  kampfkuenste: unknown[]
  /** Figuren und Gegnervorlagen (E-135). */
  figuren: unknown[]
  gegner: unknown[]
  /** Kategorien der SL (E-136). */
  kategorien: unknown[]
}

export const emptyContent = (): ContentFiles => ({
  karten: [],
  begegnungen: [],
  szenen: [],
  faehigkeiten: [],
  kampfkuenste: [],
  figuren: [],
  gegner: [],
  kategorien: [],
})

/** Liest einen Ordner im alten Format (`<art>/<id>.json`), nach ID sortiert. Die ID in der Datei muss zum Dateinamen passen. */
export function loadContentFiles(folder = FIXTURES_DIR): ContentFiles {
  const read = (kind: ContentKind) => {
    const dir = join(folder, kind)
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => {
        const data = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id?: unknown }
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
  return CONTENT_KINDS.some((kind) => existsSync(join(folder, kind)) && readdirSync(join(folder, kind)).some((f) => f.endsWith('.json')))
}

/**
 * Regeldaten plus Figuren, Gegnervorlagen und Kategorien der Testdaten (E-135), ohne Karten, Begegnungen und Szenen.
 * Für Tests, die eigene Karten mitbringen, aber die Erben und Gegner des One-Shots brauchen.
 */
export function coreWithCharacters(folder = FIXTURES_DIR): RawContent {
  const { figuren: characters, gegner: enemy, kategorien: categories } = loadContentFiles(folder)
  return { ...coreData(), figuren: characters, gegner: enemy, kategorien: categories }
}

/** Kerndaten + Inhalte eines Ordners (Standard: Testdaten), geprüft. */
export function loadCoreContent(folder = FIXTURES_DIR): Content {
  return loadContent(withOwnContent(coreData(), loadContentFiles(folder)))
}
