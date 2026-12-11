/**
 * Inhalte für die Skripte (E-141): aus der Datenbank (`daten/faden.db` bzw. FADEN_DATEN), wie der Server sie sieht.
 * Ist dort nichts (frischer Klon), rechnen die Skripte mit den Testdaten – mit Hinweis.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { coreData, loadContent, withOwnContent, type Content } from '@faden/content'
import { loadContentFiles, type ContentFiles } from '@faden/content/dateien'
import { Database } from '../apps/server/src/db.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function scriptContentFiles(): ContentFiles {
  const path = process.env.FADEN_DATEN ?? resolve(root, 'daten/faden.db')
  if (existsSync(path)) {
    const db = new Database(path)
    try {
      if (db.contentCount() > 0) return db.loadContentRows()
    } finally {
      db.db.close()
    }
  }
  console.warn(`Keine Inhalte in ${path} – es wird mit den Testdaten gerechnet (packages/content/testdaten).`)
  return loadContentFiles()
}

export const scriptContent = (): Content => loadContent(withOwnContent(coreData(), scriptContentFiles()))
