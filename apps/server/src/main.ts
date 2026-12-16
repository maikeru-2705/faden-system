/**
 * Starts the server.
 *   FADEN_PORT        Port (default 8080)
 *   FADEN_HOST        Address (default 127.0.0.1 – local only; Tailscale Funnel forwards there)
 *   FADEN_DB          Path of the first campaign's database from before the platform (default ./data/faden.db;
 *                     formerly FADEN_DATEN). Its folder is the data folder: platform.db and campaigns/ live there.
 *   FADEN_SECURE=1    Always set cookies with "Secure" (behind HTTPS)
 *   FADEN_ORIGINS     public address(es), comma-separated, e.g. https://pc.tailnet.ts.net (formerly FADEN_URSPRUNG)
 *   FADEN_CONTENT_DIR old content folder (<art>/<id>.json), imported into the first campaign once (formerly FADEN_INHALTE)
 *   FADEN_TRUST_PROXY proxies whose X-Forwarded-For is trusted (default loopback; "false" = none)
 *
 * data/platform.db holds accounts and campaigns; every campaign has its own folder with its game database,
 * music and images (data/campaigns/<id>/). An install from before the platform keeps its game in data/ itself.
 */
import { existsSync } from 'node:fs'
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STARTER_DIR, loadContentFiles, type ContentFiles } from '@faden/content/contentFiles'
import { ContentError, coreData, loadContent, withOwnContent } from '@faden/content'
import { buildApp } from './app.ts'
import { Database } from './db/index.ts'
import { PlatformDatabase } from './db/platform.ts'
import { env, resolveDataPaths } from './dataPaths.ts'
import { migrateContentFiles } from './services/contentFolderImport.ts'
import { adoptLegacyCampaign } from './services/legacyCampaign.ts'
import { secretValue } from './security.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.FADEN_PORT ?? 8080)
const host = process.env.FADEN_HOST ?? '127.0.0.1'
const paths = resolveDataPaths(root)
for (const dir of paths.legacyNames)
  console.log(
    `Ordner mit altem Namen in Gebrauch: ${relative(root, dir).startsWith('..') ? dir : relative(root, dir)} (darf umbenannt werden, siehe docs/glossar.md)`,
  )

// The game from before the platform: old content folders into its database once (E-141), then it becomes a campaign
if (existsSync(paths.dbPath)) {
  const legacy = new Database(paths.dbPath)
  const migration = migrateContentFiles(legacy, paths.legacyContentDirs)
  if (migration.kind === 'migrated') console.log(`Inhalte in die Datenbank übernommen: ${migration.count} Einträge aus ${migration.sources.join(', ')}`)
  if (migration.kind === 'error') console.error(`Inhalte NICHT übernommen (${migration.sources.join(', ')}):\n  ${migration.problems.join('\n  ')}`)
  legacy.close()
}
const platform = new PlatformDatabase(paths.platformDbPath)
const adoption = adoptLegacyCampaign(platform, paths.dbPath)
if (adoption.adopted) console.log('Die bisherige Runde ist jetzt die Kampagne „Erste Kampagne“.')
if (adoption.reason) console.error(adoption.reason)

/** The fantasy starter, checked like content from the workshop; without it the preset is simply not offered. */
function loadStarter(): ContentFiles | undefined {
  try {
    const files = loadContentFiles(STARTER_DIR)
    if (files.maps.length === 0) throw new Error(`kein Inhalt in ${STARTER_DIR}`)
    loadContent(withOwnContent(coreData(), files))
    return files
  } catch (err) {
    console.error(`Fantasy-Starter nicht geladen: ${err instanceof ContentError ? err.problems.join('; ') : String(err)}`)
    return undefined
  }
}

const setupCode = platform.accountCount() === 0 ? secretValue().slice(0, 12) : undefined

const app = await buildApp({
  platform,
  campaignsDir: resolve(paths.dataDir, 'campaigns'),
  dataDir: paths.dataDir,
  setupCode,
  starter: loadStarter(),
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

// Ctrl+C or a stop signal: close connections and databases in order instead of dropping them mid-write
let stopping = false
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    if (stopping) process.exit(1)
    stopping = true
    console.log('\nServer wird beendet …')
    void app
      .close()
      .then(() => platform.close())
      .finally(() => process.exit(0))
  })

await app.listen({ port, host })
if (setupCode) {
  console.log(`\nNoch kein Konto eingerichtet. Im Browser öffnen und mit diesem Einrichtungscode das erste Konto anlegen: ${setupCode}`)
  if (adoption.adopted) console.log('(Statt des Codes geht auch das bisherige SL-Passwort.)')
}
