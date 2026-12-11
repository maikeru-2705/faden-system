/**
 * Setzt das Passwort der Spielleitung: npm run gm-password -- "<passwort>" (früher: npm run sl-passwort)
 */
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Database } from './db.ts'
import { setGmPassword } from './app.ts'
import { resolveDataPaths } from './dataPaths.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const password = process.argv[2]
if (!password) {
  console.error('Aufruf: npm run gm-password -- "<mindestens 10 Zeichen>"')
  process.exit(1)
}
const db = new Database(resolveDataPaths(root).dbPath)
await setGmPassword(db, password)
console.log('SL-Passwort gesetzt.')
