/**
 * Inhalte für die Skripte (E-141): aus der Datenbank (`daten/faden.db` bzw. FADEN_DATEN), wie der Server sie sieht.
 * Ist dort nichts (frischer Klon), rechnen die Skripte mit den Testdaten – mit Hinweis.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { kernDaten, loadContent, mitEigenenInhalten, type Content } from '@faden/content'
import { ladeInhalte, type Inhalte } from '@faden/content/dateien'
import { Datenbank } from '../apps/server/src/db.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function skriptInhalte(): Inhalte {
  const pfad = process.env.FADEN_DATEN ?? resolve(root, 'daten/faden.db')
  if (existsSync(pfad)) {
    const db = new Datenbank(pfad)
    try {
      if (db.inhalteAnzahl() > 0) return db.inhalteLaden()
    } finally {
      db.db.close()
    }
  }
  console.warn(`Keine Inhalte in ${pfad} – es wird mit den Testdaten gerechnet (packages/content/testdaten).`)
  return ladeInhalte()
}

export const skriptContent = (): Content => loadContent(mitEigenenInhalten(kernDaten(), skriptInhalte()))
