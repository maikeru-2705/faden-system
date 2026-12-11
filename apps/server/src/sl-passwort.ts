/**
 * Setzt das Passwort der Spielleitung: npm run sl-passwort -- "<passwort>"
 */
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Database } from './db.ts'
import { setGmPassword } from './app.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const password = process.argv[2]
if (!password) {
  console.error('Aufruf: npm run sl-passwort -- "<mindestens 10 Zeichen>"')
  process.exit(1)
}
const db = new Database(process.env.FADEN_DATEN ?? resolve(root, 'daten/faden.db'))
await setGmPassword(db, password)
console.log('SL-Passwort gesetzt.')
