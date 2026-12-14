/**
 * Content for the scripts (E-141): from the database (`data/faden.db` or FADEN_DB; older `daten/` folders still apply), as the server sees it.
 * If there is nothing (fresh clone), the scripts calculate with the test data – with a notice.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { coreData, loadContent, withOwnContent, type Content } from '@faden/content'
import { loadContentFiles, type ContentFiles } from '@faden/content/contentFiles'
import { Database } from '../apps/server/src/db/index.ts'
import { resolveDataPaths } from '../apps/server/src/dataPaths.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function scriptContentFiles(): ContentFiles {
  const path = resolveDataPaths(root).dbPath
  if (existsSync(path)) {
    const db = new Database(path)
    try {
      if (db.contentCount() > 0) return db.loadContentRows()
    } finally {
      db.db.close()
    }
  }
  console.warn(`Keine Inhalte in ${path} – es wird mit den Testdaten gerechnet (packages/content/fixtures).`)
  return loadContentFiles()
}

/** The scripts (rulebook, sheets, balance) are Faden's tools: they calculate with the Faden rule pack. */
export const scriptContent = (): Content => loadContent(withOwnContent(coreData(['faden']), scriptContentFiles()))
