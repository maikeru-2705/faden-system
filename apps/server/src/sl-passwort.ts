/**
 * Setzt das Passwort der Spielleitung: npm run sl-passwort -- "<passwort>"
 */
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Datenbank } from './db.ts'
import { slPasswortSetzen } from './app.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const passwort = process.argv[2]
if (!passwort) {
  console.error('Aufruf: npm run sl-passwort -- "<mindestens 10 Zeichen>"')
  process.exit(1)
}
const db = new Datenbank(process.env.FADEN_DATEN ?? resolve(root, 'daten/faden.db'))
await slPasswortSetzen(db, passwort)
console.log('SL-Passwort gesetzt.')
