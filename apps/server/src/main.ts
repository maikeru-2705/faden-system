/**
 * Startet den Server.
 *   FADEN_PORT        Port (Standard 8080)
 *   FADEN_HOST        Adresse (Standard 127.0.0.1 – nur lokal; Tailscale Funnel leitet dorthin weiter)
 *   FADEN_DATEN       Pfad der Datenbank (Standard ./daten/faden.db)
 *   FADEN_SECURE=1    Cookies immer mit „Secure“ (hinter HTTPS)
 *   FADEN_URSPRUNG    öffentliche Adresse(n), kommagetrennt, z. B. https://pc.tailnet.ts.net
 *   FADEN_INHALTE     Ordner für Karten und Begegnungen (Standard ./inhalte)
 */
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { INHALTE_ORDNER, loadCoreContent } from '@faden/content/dateien'
import { baueApp } from './app.ts'
import { Datenbank } from './db.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.FADEN_PORT ?? 8080)
const host = process.env.FADEN_HOST ?? '127.0.0.1'
const inhalte = process.env.FADEN_INHALTE ? resolve(process.env.FADEN_INHALTE) : INHALTE_ORDNER
const dbPfad = process.env.FADEN_DATEN ?? resolve(root, 'daten/faden.db')
const db = new Datenbank(dbPfad)

const app = await baueApp({
  db,
  content: loadCoreContent(inhalte),
  inhalteOrdner: inhalte,
  // Musik liegt neben der Datenbank (E-75), nicht im Repo
  musikOrdner: resolve(dirname(dbPfad), 'musik'),
  bilderOrdner: resolve(dirname(dbPfad), 'bilder'),
  klaengeOrdner: resolve(dirname(dbPfad), 'klaenge'),
  kritAnimationenOrdner: resolve(dirname(dbPfad), 'krit-animationen'),
  webRoot: resolve(root, 'apps/web/dist'),
  secureCookies: process.env.FADEN_SECURE === '1',
  urspruenge: (process.env.FADEN_URSPRUNG ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  logger: true,
})

if (db.konfig('sl_passwort') === undefined) {
  app.log.warn('Noch kein SL-Passwort eingerichtet: npm run sl-passwort -- "<mindestens 10 Zeichen>"')
}
await app.listen({ port, host })
