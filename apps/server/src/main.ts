/**
 * Startet den Server.
 *   FADEN_PORT        Port (Standard 8080)
 *   FADEN_HOST        Adresse (Standard 127.0.0.1 – nur lokal; Tailscale Funnel leitet dorthin weiter)
 *   FADEN_DATEN       Pfad der Datenbank (Standard ./daten/faden.db)
 *   FADEN_SECURE=1    Cookies immer mit „Secure“ (hinter HTTPS)
 *   FADEN_URSPRUNG    öffentliche Adresse(n), kommagetrennt, z. B. https://pc.tailnet.ts.net
 *   FADEN_INHALTE     alter Inhalte-Ordner (<art>/<id>.json), einmalig in die Datenbank übernehmen (E-141)
 *   FADEN_TRUST_PROXY Proxys, deren X-Forwarded-For gilt (Standard loopback; "false" = keiner)
 *
 * Alle Inhalte (Karten, Begegnungen, Figuren, Gegner …) liegen in der Datenbank, Bilder und Musik daneben –
 * der Ordner `daten/` ist alles, was eine Runde ausmacht.
 */
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app.ts'
import { Database } from './db.ts'
import { migrateContentFiles } from './umzug.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.FADEN_PORT ?? 8080)
const host = process.env.FADEN_HOST ?? '127.0.0.1'
const dbPath = process.env.FADEN_DATEN ?? resolve(root, 'daten/faden.db')
const db = new Database(dbPath)

// Einmaliger Umzug (E-141): alte Inhalte-Ordner in die Datenbank
const migration = migrateContentFiles(db, [
  resolve(dirname(dbPath), 'inhalte-alt'),
  resolve(root, 'inhalte'),
  process.env.FADEN_INHALTE ? resolve(process.env.FADEN_INHALTE) : undefined,
])
if (migration.art === 'umgezogen') console.log(`Inhalte in die Datenbank übernommen: ${migration.anzahl} Einträge aus ${migration.quellen.join(', ')}`)
if (migration.art === 'fehler') console.error(`Inhalte NICHT übernommen (${migration.quellen.join(', ')}):\n  ${migration.probleme.join('\n  ')}`)

const app = await buildApp({
  db,
  // Musik liegt neben der Datenbank (E-75), nicht im Repo
  musikOrdner: resolve(dirname(dbPath), 'musik'),
  bilderOrdner: resolve(dirname(dbPath), 'bilder'),
  klaengeOrdner: resolve(dirname(dbPath), 'klaenge'),
  kritAnimationenOrdner: resolve(dirname(dbPath), 'krit-animationen'),
  webRoot: resolve(root, 'apps/web/dist'),
  secureCookies: process.env.FADEN_SECURE === '1',
  urspruenge: (process.env.FADEN_URSPRUNG ?? '')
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

if (db.config('sl_passwort') === undefined) {
  app.log.warn('Noch kein SL-Passwort eingerichtet: npm run sl-passwort -- "<mindestens 10 Zeichen>"')
}
await app.listen({ port, host })
