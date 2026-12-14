/**
 * Sets a new password for an account, from the console – for when the admin forgot theirs (there is no e-mail):
 *   npm run reset-password -- "<Kontoname>" "<neues Passwort>"   (formerly: npm run gm-password / sl-passwort)
 * Ends every session of that account.
 * With only a password (npm run gm-password -- "<passwort>"): sets the old GM password of the game in data/faden.db,
 * as before the platform. It also unlocks the first setup in the browser.
 */
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { CONFIG, Database } from './db/index.ts'
import { PlatformDatabase } from './db/platform.ts'
import { resolveDataPaths } from './dataPaths.ts'
import { PASSWORD_MIN } from './routes/platform.ts'
import { passwordHash } from './security.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const args = process.argv.slice(2)
const paths = resolveDataPaths(root)

if (args.length === 1) {
  const password = args[0]!
  if (password.length < 10) {
    console.error('Das SL-Passwort braucht mindestens 10 Zeichen.')
    process.exit(1)
  }
  if (!existsSync(paths.dbPath)) {
    console.error(`Keine Datenbank unter ${paths.dbPath}.`)
    process.exit(1)
  }
  const db = new Database(paths.dbPath)
  db.setConfig(CONFIG.gmPassword, await passwordHash(password))
  db.close()
  console.log('SL-Passwort gesetzt.')
  process.exit(0)
}

const [name, password] = args
if (!name || !password) {
  console.error('Aufruf: npm run reset-password -- "<Kontoname>" "<neues Passwort>"')
  console.error('   oder: npm run gm-password -- "<neues SL-Passwort>"   (Spiel von vor den Konten)')
  process.exit(1)
}
if (password.length < PASSWORD_MIN) {
  console.error(`Das Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.`)
  process.exit(1)
}
const platform = new PlatformDatabase(paths.platformDbPath)
const account = platform.accountByName(name)
if (!account) {
  const names = platform.listAccounts().map((a) => a.name)
  console.error(names.length ? `Kein Konto „${name}“. Vorhanden: ${names.join(', ')}` : 'Es gibt noch kein Konto – die Einrichtung geschieht im Browser.')
  process.exit(1)
}
platform.setPassword(account.id, await passwordHash(password))
platform.deleteSessionsOf(account.id)
console.log(`Neues Passwort für „${account.name}“ gesetzt; alle Sitzungen dieses Kontos sind beendet.`)
