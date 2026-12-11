/**
 * Starts the server.
 *   FADEN_PORT        Port (default 8080)
 *   FADEN_HOST        Address (default 127.0.0.1 – local only; Tailscale Funnel forwards there)
 *   FADEN_DB          Path of the database (default ./data/faden.db; formerly FADEN_DATEN)
 *   FADEN_SECURE=1    Always set cookies with "Secure" (behind HTTPS)
 *   FADEN_ORIGINS     public address(es), comma-separated, e.g. https://pc.tailnet.ts.net (formerly FADEN_URSPRUNG)
 *   FADEN_CONTENT_DIR old content folder (<art>/<id>.json), imported into the database once (E-141; formerly FADEN_INHALTE)
 *   FADEN_TRUST_PROXY proxies whose X-Forwarded-For is trusted (default loopback; "false" = none)
 *
 * All content (maps, encounters, characters, enemies …) lives in the database, with images and music next to it –
 * the `data/` folder is everything a game consists of. An older `daten/` folder is still used (dataPaths.ts).
 */
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app.ts'
import { CONFIG, Database } from './db/index.ts'
import { env, resolveDataPaths } from './dataPaths.ts'
import { migrateContentFiles } from './services/contentFolderImport.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.FADEN_PORT ?? 8080)
const host = process.env.FADEN_HOST ?? '127.0.0.1'
const paths = resolveDataPaths(root)
for (const dir of paths.legacyNames)
  console.log(
    `Ordner mit altem Namen in Gebrauch: ${relative(root, dir).startsWith('..') ? dir : relative(root, dir)} (darf umbenannt werden, siehe docs/glossar.md)`,
  )
const db = new Database(paths.dbPath)

// One-time migration (E-141): old content folders into the database
const migration = migrateContentFiles(db, paths.legacyContentDirs)
if (migration.kind === 'migrated') console.log(`Inhalte in die Datenbank übernommen: ${migration.count} Einträge aus ${migration.sources.join(', ')}`)
if (migration.kind === 'error') console.error(`Inhalte NICHT übernommen (${migration.sources.join(', ')}):\n  ${migration.problems.join('\n  ')}`)

const app = await buildApp({
  db,
  // Music lives next to the database (E-75), not in the repo
  musicDir: paths.musicDir,
  imageDir: paths.imageDir,
  soundsDir: paths.soundsDir,
  critAnimationsDir: paths.critAnimationsDir,
  webRoot: resolve(root, 'apps/web/dist'),
  secureCookies: process.env.FADEN_SECURE === '1',
  origins: (env(process.env, 'FADEN_ORIGINS', 'FADEN_URSPRUNG') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  // Tailscale Funnel forwards from the local machine: trust its X-Forwarded-For so rate limits apply per client
  trustProxy: process.env.FADEN_TRUST_PROXY === 'false' ? false : (process.env.FADEN_TRUST_PROXY ?? 'loopback'),
  logger: true,
})

// Last line of defense: log what slipped through instead of dying silently mid-session.
// An uncaught exception leaves the process in an unknown state, so it still exits (a supervisor can restart it).
process.on('unhandledRejection', (reason) => app.log.error({ err: reason }, 'unhandled promise rejection'))
process.on('uncaughtException', (err) => {
  app.log.fatal({ err }, 'uncaught exception; shutting down')
  void app.close().finally(() => process.exit(1))
})

if (db.config(CONFIG.gmPassword) === undefined) {
  app.log.warn('Noch kein SL-Passwort eingerichtet: npm run sl-passwort -- "<mindestens 10 Zeichen>"')
}
await app.listen({ port, host })
