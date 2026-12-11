/**
 * Startet den Server.
 *   FADEN_PORT        Port (Standard 8080)
 *   FADEN_HOST        Adresse (Standard 127.0.0.1 – nur lokal; Tailscale Funnel leitet dorthin weiter)
 *   FADEN_DB          Pfad der Datenbank (Standard ./data/faden.db; früher FADEN_DATEN)
 *   FADEN_SECURE=1    Cookies immer mit „Secure“ (hinter HTTPS)
 *   FADEN_ORIGINS     öffentliche Adresse(n), kommagetrennt, z. B. https://pc.tailnet.ts.net (früher FADEN_URSPRUNG)
 *   FADEN_CONTENT_DIR alter Inhalte-Ordner (<art>/<id>.json), einmalig in die Datenbank übernehmen (E-141; früher FADEN_INHALTE)
 *   FADEN_TRUST_PROXY Proxys, deren X-Forwarded-For gilt (Standard loopback; "false" = keiner)
 *
 * Alle Inhalte (Karten, Begegnungen, Figuren, Gegner …) liegen in der Datenbank, Bilder und Musik daneben –
 * der Ordner `data/` ist alles, was eine Runde ausmacht. Ein älterer Ordner `daten/` wird weiter benutzt (dataPaths.ts).
 */
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app.ts'
import { CONFIG, Database } from './db.ts'
import { env, resolveDataPaths } from './dataPaths.ts'
import { migrateContentFiles } from './umzug.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.FADEN_PORT ?? 8080)
const host = process.env.FADEN_HOST ?? '127.0.0.1'
const paths = resolveDataPaths(root)
for (const dir of paths.legacyNames)
  console.log(
    `Ordner mit altem Namen in Gebrauch: ${relative(root, dir).startsWith('..') ? dir : relative(root, dir)} (darf umbenannt werden, siehe docs/glossar.md)`,
  )
const db = new Database(paths.dbPath)

// Einmaliger Umzug (E-141): alte Inhalte-Ordner in die Datenbank
const migration = migrateContentFiles(db, paths.legacyContentDirs)
if (migration.kind === 'migrated') console.log(`Inhalte in die Datenbank übernommen: ${migration.count} Einträge aus ${migration.sources.join(', ')}`)
if (migration.kind === 'error') console.error(`Inhalte NICHT übernommen (${migration.sources.join(', ')}):\n  ${migration.problems.join('\n  ')}`)

const app = await buildApp({
  db,
  // Musik liegt neben der Datenbank (E-75), nicht im Repo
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
