/**
 * Einmaliger Umzug (E-141): Inhalte aus Ordnern im alten Format (`<art>/<id>.json`, früher `inhalte/` im Repo)
 * in die Datenbank. Läuft nur, solange die Datenbank noch keine Inhalte hat und noch kein Umzug vermerkt ist.
 * Mehrere Quellen: spätere ersetzen frühere mit derselben ID. Passt etwas nicht, bleibt die Datenbank leer
 * und die Ordner unangetastet (die Probleme stehen im Log).
 */
import { existsSync } from 'node:fs'
import { ContentError, coreData, loadContent, withOwnContent } from '@faden/content'
import { hasContent, CONTENT_KINDS, loadContentFiles, emptyContent } from '@faden/content/dateien'
import type { Database } from './db.ts'

export type MigrationResult =
  { art: 'keiner' } | { art: 'umgezogen'; anzahl: number; quellen: string[] } | { art: 'fehler'; probleme: string[]; quellen: string[] }

export function migrateContentFiles(db: Database, candidates: Array<string | undefined>): MigrationResult {
  if (db.contentCount() > 0 || db.config('inhalte_umgezogen')) return { art: 'keiner' }
  const sources = candidates.filter((q): q is string => !!q && existsSync(q) && hasContent(q))
  if (sources.length === 0) return { art: 'keiner' }
  const together = emptyContent()
  const readErrors: string[] = []
  for (const q of sources) {
    let contentData
    try {
      contentData = loadContentFiles(q)
    } catch (err) {
      // Broken JSON or a file name that does not match its id: report it, never crash the server start
      readErrors.push(`${q}: ${err instanceof Error ? err.message : String(err)}`)
      continue
    }
    for (const kind of CONTENT_KINDS) {
      const isNew = contentData[kind] as Array<{ id: string }>
      const ids = new Set(isNew.map((x) => x.id))
      together[kind] = [...(together[kind] as Array<{ id: string }>).filter((x) => !ids.has(x.id)), ...isNew]
    }
  }
  if (readErrors.length) return { art: 'fehler', probleme: readErrors, quellen: sources }
  try {
    const c = loadContent(withOwnContent(coreData(), together))
    const changes = CONTENT_KINDS.flatMap((kind) =>
      (together[kind] as Array<{ id: string }>).map((x) => ({ art: kind, id: x.id, daten: (c[kind] as ReadonlyMap<string, unknown>).get(x.id) ?? x })),
    )
    db.writeContent(changes)
    db.setConfig('inhalte_umgezogen', JSON.stringify({ zeit: new Date().toISOString(), quellen: sources }))
    return { art: 'umgezogen', anzahl: changes.length, quellen: sources }
  } catch (err) {
    if (err instanceof ContentError) return { art: 'fehler', probleme: err.problems, quellen: sources }
    throw err
  }
}
