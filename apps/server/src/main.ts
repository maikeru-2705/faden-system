/**
 * Startet den Server.
 *   FADEN_PORT        Port (Standard 8080)
 *   FADEN_HOST        Adresse (Standard 127.0.0.1 – nur lokal; Tailscale Funnel leitet dorthin weiter)
 *   FADEN_DATEN       Pfad der Datenbank (Standard ./daten/faden.db)
 *   FADEN_SECURE=1    Cookies immer mit „Secure“ (hinter HTTPS)
 *   FADEN_URSPRUNG    öffentliche Adresse(n), kommagetrennt, z. B. https://pc.tailnet.ts.net
 */
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCoreContent } from '@faden/content'
import { baueApp } from './app.ts'
import { Datenbank } from './db.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const port = Number(process.env.FADEN_PORT ?? 8080)
const host = process.env.FADEN_HOST ?? '127.0.0.1'
const db = new Datenbank(process.env.FADEN_DATEN ?? resolve(root, 'daten/faden.db'))

const app = await baueApp({
  db,
  content: loadCoreContent(),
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
