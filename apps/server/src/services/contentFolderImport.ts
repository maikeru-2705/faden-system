/**
 * One-time migration (E-141): content from folders in the old format (`<art>/<id>.json`, formerly `inhalte/` in the repo)
 * into the database. Runs only while the database has no content yet and no migration is recorded.
 * Multiple sources: later ones replace earlier ones with the same ID. If something does not fit, the database stays empty
 * and the folders untouched (the problems are in the log).
 */
import { existsSync } from 'node:fs'
import { ContentError, coreData, loadContent, withOwnContent } from '@faden/content'
import { hasContent, CONTENT_KINDS, loadContentFiles, emptyContent } from '@faden/content/contentFiles'
import { CONFIG, type Database } from '../db/index.ts'

export type MigrationResult =
  { kind: 'nobody' } | { kind: 'migrated'; count: number; sources: string[] } | { kind: 'error'; problems: string[]; sources: string[] }

export function migrateContentFiles(db: Database, candidates: Array<string | undefined>): MigrationResult {
  if (db.contentCount() > 0 || db.config(CONFIG.contentMigrated)) return { kind: 'nobody' }
  const sources = candidates.filter((q): q is string => !!q && existsSync(q) && hasContent(q))
  if (sources.length === 0) return { kind: 'nobody' }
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
  if (readErrors.length) return { kind: 'error', problems: readErrors, sources }
  try {
    // Content folders are from before the platform: Faden's content, which needs the Faden rule pack
    const c = loadContent(withOwnContent(coreData(['faden']), together))
    const changes = CONTENT_KINDS.flatMap((kind) =>
      (together[kind] as Array<{ id: string }>).map((x) => ({ kind, id: x.id, data: (c[kind] as ReadonlyMap<string, unknown>).get(x.id) ?? x })),
    )
    db.writeContent(changes)
    db.setConfig(CONFIG.contentMigrated, JSON.stringify({ time: new Date().toISOString(), sources }))
    db.setConfig(CONFIG.rulePacks, JSON.stringify(['faden']))
    return { kind: 'migrated', count: changes.length, sources }
  } catch (err) {
    if (err instanceof ContentError) return { kind: 'error', problems: err.problems, sources }
    throw err
  }
}
