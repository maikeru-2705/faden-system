/**
 * Passwörter, Einladungs-Token, Sitzungs-IDs – nur Bordmittel von Node (E-61).
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

/** Passwort-Hash im Format scrypt$salt$hash (base64url). */
export async function passwortHash(passwort: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scrypt(passwort, salt, 32, SCRYPT)
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

export async function passwortPruefen(passwort: string, gespeichert: string): Promise<boolean> {
  const [verfahren, salt, hash] = gespeichert.split('$')
  if (verfahren !== 'scrypt' || !salt || !hash) return false
  const soll = Buffer.from(hash, 'base64url')
  const ist = await scrypt(passwort, Buffer.from(salt, 'base64url'), soll.length, SCRYPT)
  return ist.length === soll.length && timingSafeEqual(ist, soll)
}

/** Zufälliges Geheimnis (Einladung, Sitzung): 32 Byte, URL-tauglich. */
export const geheimnis = (): string => randomBytes(32).toString('base64url')

/** Gespeichert wird nur der SHA-256-Hash eines Geheimnisses. */
export const geheimnisHash = (wert: string): string => createHash('sha256').update(wert).digest('base64url')

export const kurzeId = (): string => randomBytes(6).toString('base64url')
